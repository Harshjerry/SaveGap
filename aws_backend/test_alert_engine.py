"""Unit tests for alert_engine.py. Run: python -m unittest aws_backend.test_alert_engine -v"""
from __future__ import annotations

import os
import sys
import unittest
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import alert_engine as ae


class FakeBatchWriter:
    def __init__(self, table):
        self.table = table

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def delete_item(self, Key):
        self.table.delete_item(Key=Key)


class FakeTable:
    def __init__(self, items=None):
        self.items = {(i["pk"], i["sk"]): dict(i) for i in (items or [])}
        self.deleted = []
        self.updates = []

    def get_item(self, Key):
        item = self.items.get((Key["pk"], Key["sk"]))
        return {"Item": dict(item)} if item else {}

    def put_item(self, Item):
        self.items[(Item["pk"], Item["sk"])] = dict(Item)

    def delete_item(self, Key):
        self.deleted.append(Key)
        self.items.pop((Key["pk"], Key["sk"]), None)

    def update_item(self, Key, UpdateExpression, ExpressionAttributeValues,
                    ConditionExpression=None, ExpressionAttributeNames=None):
        k = (Key["pk"], Key["sk"])
        item = self.items.get(k, {})
        if ConditionExpression and "alert_sent" in ConditionExpression:
            if item.get("alert_sent") is True:
                err = Exception("ConditionalCheckFailedException")
                err.response = {"Error": {"Code": "ConditionalCheckFailedException"}}
                raise err
        if "alert_sent = :t" in UpdateExpression:
            item["alert_sent"] = True
        else:
            item["last_evaluated_at"] = ExpressionAttributeValues[":ev"]
            item["last_verdict"] = ExpressionAttributeValues[":v"]
            item["poll_interval_sec"] = ExpressionAttributeValues[":iv"]
            item["next_poll_at"] = ExpressionAttributeValues[":np"]
            item["status"] = ExpressionAttributeValues[":st"]
            item["ttl"] = ExpressionAttributeValues[":ttl"]
        self.items[k] = item
        self.updates.append((Key, dict(item)))

    def scan(self, ProjectionExpression=None, ExclusiveStartKey=None):
        keys = sorted(self.items.keys())
        start = ExclusiveStartKey["idx"] if ExclusiveStartKey else 0
        chunk = keys[start:start + 2]
        out = {"Items": [{"pk": pk, "sk": sk} for pk, sk in chunk]}
        if start + 2 < len(keys):
            out["LastEvaluatedKey"] = {"idx": start + 2}
        return out

    def batch_writer(self):
        return FakeBatchWriter(self)


class FakeSNS:
    def __init__(self):
        self.published = []

    def publish(self, **kwargs):
        self.published.append(kwargs)
        return {"MessageId": "msg-1"}


def make_watch(notify_on_risk=False, alert_sent=False):
    return {
        "pk": "WATCH#12413|12430|DLI|NDLS|2026-12-20|2026-12-20",
        "sk": "STATE#abc123def456",
        "conn_key": "12413|12430|DLI|NDLS|2026-12-20|2026-12-20",
        "sub_key": "abc123def456",
        "email": "rider@example.com",
        "status": "ACTIVE",
        "notify_on_risk": notify_on_risk,
        "alert_sent": alert_sent,
        "trip": {
            "train1": "12413",
            "train2": "12430",
            "train1_dest": "DLI",
            "train2_start": "NDLS",
            "train1_start_date": "2026-12-20",
            "train2_start_date": "2026-12-20",
            "transfer_mode": "auto",
        },
    }


def make_result(verdict, minutes_ahead=120, fog_min=0.0, departed=False):
    now = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
    eta = now + timedelta(minutes=minutes_ahead)
    dep = eta + timedelta(minutes=60)
    return {
        "verdict": verdict,
        "score": 97 if verdict == "SAFE" else (45 if verdict == "AT_RISK" else 2),
        "margin_min": 44.0 if verdict == "SAFE" else -12.0,
        "evaluated_at": now.isoformat(),
        "verdict_reason": {"code": "test", "summary": f"Test {verdict}"},
        "leg1": {"eta_p50": eta.isoformat(), "scheduled_arrival": eta.isoformat()},
        "leg2": {"departed": departed, "scheduled_departure": dep.isoformat()},
        "breakdown": {"fog_penalty_min": fog_min, "visibility_m": 400 if fog_min > 0 else 4000},
        "fallbacks": [{"train_no": "12420", "name": "Gomti Exp", "departure": dep.isoformat(), "probability": 0.9}],
    }


class AlertEngineTests(unittest.TestCase):
    def test_next_interval_sec_buckets(self):
        self.assertEqual(ae.next_interval_sec(240, False), 1200)
        self.assertEqual(ae.next_interval_sec(181, True), 1200)
        self.assertEqual(ae.next_interval_sec(120, False), 600)
        self.assertEqual(ae.next_interval_sec(120, True), 300)
        self.assertEqual(ae.next_interval_sec(45, False), 300)
        self.assertEqual(ae.next_interval_sec(10, False), 120)
        self.assertEqual(ae.next_interval_sec(None, False), 600)

    def test_safe_updates_without_alert(self):
        w = make_watch()
        table, sns = FakeTable([w]), FakeSNS()
        now_ep = int(datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc).timestamp())
        out = ae.process_watch(
            w, table=table, sns_client=sns, topic_arn="arn:aws:sns:x:1:alerts",
            score_fn=lambda _: make_result("SAFE", minutes_ahead=120, fog_min=8.0),
            now_epoch=now_ep,
        )
        self.assertEqual(out["action"], "updated")
        self.assertFalse(out["alerted"])
        self.assertEqual(out["poll_interval_sec"], 300)  # fog active in 1-3h bucket
        self.assertEqual(len(sns.published), 0)
        saved = table.get_item({"pk": w["pk"], "sk": w["sk"]})["Item"]
        self.assertEqual(saved["last_verdict"], "SAFE")
        self.assertEqual(saved["next_poll_at"], now_ep + 300)

    def test_missed_alerts_once_and_deletes(self):
        w = make_watch()
        table, sns = FakeTable([w]), FakeSNS()
        out = ae.process_watch(
            w, table=table, sns_client=sns, topic_arn="arn:aws:sns:x:1:alerts",
            score_fn=lambda _: make_result("MISSED", minutes_ahead=15),
        )
        self.assertEqual(out["action"], "deleted_missed")
        self.assertTrue(out["alerted"])
        self.assertEqual(len(sns.published), 1)
        self.assertEqual(sns.published[0]["MessageAttributes"]["sub_key"]["StringValue"], w["sub_key"])
        self.assertEqual(table.get_item({"pk": w["pk"], "sk": w["sk"]}), {})

    def test_missed_with_alert_sent_does_not_spam(self):
        w = make_watch(alert_sent=True)
        table, sns = FakeTable([w]), FakeSNS()
        out = ae.process_watch(
            w, table=table, sns_client=sns, topic_arn="arn:aws:sns:x:1:alerts",
            score_fn=lambda _: make_result("MISSED", minutes_ahead=10),
        )
        self.assertEqual(out["action"], "deleted_missed")
        self.assertFalse(out["alerted"])
        self.assertEqual(len(sns.published), 0)
        self.assertEqual(table.get_item({"pk": w["pk"], "sk": w["sk"]}), {})

    def test_at_risk_optional_alert_keeps_watching(self):
        w = make_watch(notify_on_risk=True)
        table, sns = FakeTable([w]), FakeSNS()
        out = ae.process_watch(
            w, table=table, sns_client=sns, topic_arn="arn:aws:sns:x:1:alerts",
            score_fn=lambda _: make_result("AT_RISK", minutes_ahead=40),
        )
        self.assertEqual(out["action"], "updated")
        self.assertTrue(out["alerted"])
        self.assertEqual(len(sns.published), 1)
        saved = table.get_item({"pk": w["pk"], "sk": w["sk"]})["Item"]
        self.assertTrue(saved["alert_sent"])

    def test_delete_all_watches_guarded_and_paginated(self):
        items = [{"pk": f"WATCH#{i}", "sk": "STATE#x"} for i in range(5)]
        table = FakeTable(items)
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("ALLOW_WIPE", None)
            with self.assertRaises(PermissionError):
                ae.delete_all_watches(table, confirm=True)
        with patch.dict(os.environ, {"ALLOW_WIPE": "1"}):
            with self.assertRaises(PermissionError):
                ae.delete_all_watches(table, confirm=False)
            deleted = ae.delete_all_watches(table, confirm=True)
        self.assertEqual(deleted, 5)
        self.assertEqual(len(table.items), 0)


if __name__ == "__main__":
    unittest.main()
