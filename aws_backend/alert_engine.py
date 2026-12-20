"""Lightweight serverless alert engine for SaveGap.

Uses:
  - DynamoDB table (`WATCH_TABLE`, PK=`pk`, SK=`sk`, GSI=`due-watches-index`)
  - SNS topic (`ALERTS_TOPIC_ARN`) with email FilterPolicy on `sub_key`
  - EventBridge rule (`rate(5 minutes)`) for due watch polling
  - HTTP API routes (`POST /watch`, `DELETE /watch`, `POST /watch/refresh`)

Does NOT modify `POST /score`.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from datetime import datetime, timezone
from decimal import Decimal

import handler as score_handler
import live_score as ls

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
}

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DEFAULT_TTL_BUFFER_SEC = 24 * 3600
MAX_DUE_BATCH = 50


def _now_epoch() -> int:
    return int(time.time())


def _iso_utc(ts: float | int | None = None) -> str:
    dt = datetime.fromtimestamp(time.time() if ts is None else ts, tz=timezone.utc)
    return dt.isoformat()


def _response(status: int, payload: dict) -> dict:
    return {
        "statusCode": status,
        "headers": CORS_HEADERS,
        "body": json.dumps(payload, default=str),
    }


def _to_json_safe(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, dict):
        return {k: _to_json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_json_safe(v) for v in obj]
    return obj


def normalize_email(email: str | None) -> str:
    cleaned = (email or "").strip().lower()
    if not cleaned or len(cleaned) > 254 or not EMAIL_RE.match(cleaned):
        raise ValueError("Please enter a valid email address.")
    return cleaned


def sub_key_for_email(email: str) -> str:
    norm = normalize_email(email)
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()[:12]


def conn_key_from_manual(manual: dict) -> str:
    parts = (
        str(manual["leg1"]).strip(),
        str(manual["leg2"]).strip(),
        str(manual["arr_station"]).strip().upper(),
        str(manual["dep_station"]).strip().upper(),
        str(manual["leg1_date"]).strip(),
        str(manual["leg2_date"]).strip(),
    )
    return "|".join(parts)


def watch_keys(conn_key: str, sub_key: str) -> dict[str, str]:
    return {"pk": f"WATCH#{conn_key}", "sk": f"STATE#{sub_key}"}


def next_interval_sec(minutes_to_transfer: float | None, fog_active: bool = False) -> int:
    """Simple proximity-bucket polling cadence (seconds)."""
    if minutes_to_transfer is None:
        return 600
    m = float(minutes_to_transfer)
    if m > 180.0:
        return 1200  # > 3 hrs: every 20 min
    if m >= 60.0:
        return 300 if fog_active else 600  # 1-3 hrs: 5 min if fog, else 10 min
    if m >= 20.0:
        return 300  # 20 min - 1 hr: every 5 min
    return 120  # < 20 min: every 2 min


def _minutes_to_transfer(result: dict, now_dt: datetime) -> float | None:
    eta_iso = (result.get("leg1") or {}).get("eta_p50") or (result.get("leg1") or {}).get("scheduled_arrival")
    if not eta_iso:
        return None
    try:
        eta_dt = datetime.fromisoformat(str(eta_iso).replace("Z", "+00:00"))
        if eta_dt.tzinfo is None:
            eta_dt = eta_dt.replace(tzinfo=timezone.utc)
        return (eta_dt - now_dt).total_seconds() / 60.0
    except ValueError:
        return None


def _is_fog_active(result: dict) -> bool:
    bd = result.get("breakdown") or {}
    fog_pen = float(bd.get("fog_penalty_min") or 0.0)
    vis = bd.get("visibility_m")
    if fog_pen > 0:
        return True
    if vis is not None:
        try:
            return float(vis) < 1000.0
        except (TypeError, ValueError):
            return False
    return False


def _ttl_from_result(result: dict, now_epoch: int) -> int:
    dep_iso = (result.get("leg2") or {}).get("scheduled_departure")
    if dep_iso:
        try:
            dep_dt = datetime.fromisoformat(str(dep_iso).replace("Z", "+00:00"))
            if dep_dt.tzinfo is None:
                dep_dt = dep_dt.replace(tzinfo=timezone.utc)
            return int(dep_dt.timestamp()) + DEFAULT_TTL_BUFFER_SEC
        except ValueError:
            pass
    return now_epoch + 48 * 3600


def _score_trip(watch_item: dict) -> dict:
    secrets = score_handler._load_secrets()
    traffic_kw = score_handler._traffic_kwargs(secrets["TRAFFIC_API_KEY"])
    trip = watch_item["trip"]
    res = ls.live_connection_score(
        trip["train1"],
        trip["train2"],
        arr_station=trip["train1_dest"],
        dep_station=trip["train2_start"],
        leg1_date=trip["train1_start_date"],
        leg2_date=trip["train2_start_date"],
        api_key=secrets["RAIL_RADAR_API_KEY"],
        transfer_mode=trip.get("transfer_mode") or "auto",
        sample_days=0,
        **traffic_kw,
    )
    res.pop("engine_inputs", None)
    return res


def _format_alert_message(watch_item: dict, result: dict) -> tuple[str, str]:
    trip = watch_item["trip"]
    verdict = result.get("verdict", "ALERT")
    score = result.get("score", 0)
    margin = result.get("margin_min")
    reason = (result.get("verdict_reason") or {}).get("summary") or ""
    loc = (
        trip["train1_dest"]
        if trip["train1_dest"] == trip["train2_start"]
        else f"{trip['train1_dest']} -> {trip['train2_start']}"
    )
    subject = f"[SaveGap] {verdict}: {trip['train1']} -> {trip['train2']} ({loc})"[:100]
    lines = [
        f"SaveGap Alert — {verdict}",
        f"Connection: Train {trip['train1']} -> Train {trip['train2']} ({loc})",
        f"Catch chance: {score}%",
    ]
    if margin is not None:
        lines.append(f"Spare time: {margin} min")
    if reason:
        lines.append(f"Reason: {reason}")
    leg1_eta = (result.get("leg1") or {}).get("eta_p50")
    if leg1_eta:
        lines.append(f"Expected Train 1 arrival (UTC): {leg1_eta}")
    fallbacks = result.get("fallbacks") or []
    if fallbacks:
        fb = fallbacks[0]
        lines.append(
            f"Best backup: {fb.get('train_no')} {fb.get('name') or ''} "
            f"(dep {fb.get('departure')}, ~{round((fb.get('probability') or 0) * 100)}%)"
        )
    else:
        lines.append("Backup trains: none currently found.")
    return subject, "\n".join(lines)


def _publish_alert(sns_client, topic_arn: str, watch_item: dict, result: dict) -> None:
    subject, message = _format_alert_message(watch_item, result)
    sns_client.publish(
        TopicArn=topic_arn,
        Subject=subject,
        Message=message,
        MessageAttributes={
            "sub_key": {"DataType": "String", "StringValue": str(watch_item["sub_key"])},
        },
    )


def _mark_alert_sent_conditional(table, pk: str, sk: str) -> bool:
    """Atomically set alert_sent=True only if currently False so retries cannot double-send."""
    try:
        table.update_item(
            Key={"pk": pk, "sk": sk},
            UpdateExpression="SET alert_sent = :t",
            ConditionExpression="attribute_not_exists(alert_sent) OR alert_sent = :f",
            ExpressionAttributeValues={":t": True, ":f": False},
        )
        return True
    except Exception as exc:
        code = getattr(exc, "response", {}).get("Error", {}).get("Code")
        if code == "ConditionalCheckFailedException":
            return False
        raise


def process_watch(
    watch_item: dict,
    *,
    table,
    sns_client=None,
    topic_arn: str = "",
    score_fn=None,
    now_epoch: int | None = None,
) -> dict:
    """Evaluate one watch item:
      - If MISSED: send ONE SNS alert (deduped via alert_sent), then delete from DynamoDB.
      - If AT_RISK and notify_on_risk=True and not alert_sent: send ONE SNS alert, keep watching.
      - If leg2 already departed: delete watch quietly.
      - Otherwise: update last_evaluated_at, last_verdict, poll_interval_sec, next_poll_at.
    """
    now_ep = _now_epoch() if now_epoch is None else int(now_epoch)
    now_dt = datetime.fromtimestamp(now_ep, tz=timezone.utc)
    pk, sk = watch_item["pk"], watch_item["sk"]

    result = (score_fn or _score_trip)(watch_item)
    verdict = str(result.get("verdict") or "WATCH")
    evaluated_at = result.get("evaluated_at") or _iso_utc(now_ep)
    mins_left = _minutes_to_transfer(result, now_dt)
    fog_active = _is_fog_active(result)
    interval_sec = next_interval_sec(mins_left, fog_active=fog_active)
    next_poll_at = now_ep + interval_sec
    leg2_departed = bool((result.get("leg2") or {}).get("departed"))

    if verdict == "MISSED":
        alerted = False
        if not watch_item.get("alert_sent") and sns_client and topic_arn:
            if _mark_alert_sent_conditional(table, pk, sk):
                _publish_alert(sns_client, topic_arn, watch_item, result)
                alerted = True
        table.delete_item(Key={"pk": pk, "sk": sk})
        return {
            "action": "deleted_missed",
            "alerted": alerted,
            "verdict": verdict,
            "evaluated_at": evaluated_at,
            "poll_interval_sec": 0,
            "next_poll_at": None,
            "result": result,
        }

    if leg2_departed:
        table.delete_item(Key={"pk": pk, "sk": sk})
        return {
            "action": "deleted_departed",
            "alerted": False,
            "verdict": verdict,
            "evaluated_at": evaluated_at,
            "poll_interval_sec": 0,
            "next_poll_at": None,
            "result": result,
        }

    alerted = False
    if (
        verdict == "AT_RISK"
        and bool(watch_item.get("notify_on_risk"))
        and not watch_item.get("alert_sent")
        and sns_client
        and topic_arn
    ):
        if _mark_alert_sent_conditional(table, pk, sk):
            _publish_alert(sns_client, topic_arn, watch_item, result)
            alerted = True

    table.update_item(
        Key={"pk": pk, "sk": sk},
        UpdateExpression=(
            "SET last_evaluated_at = :ev, last_verdict = :v, "
            "poll_interval_sec = :iv, next_poll_at = :np, #st = :st, #ttl = :ttl"
        ),
        ExpressionAttributeNames={"#st": "status", "#ttl": "ttl"},
        ExpressionAttributeValues={
            ":ev": evaluated_at,
            ":v": verdict,
            ":iv": interval_sec,
            ":np": next_poll_at,
            ":st": "ACTIVE",
            ":ttl": _ttl_from_result(result, now_ep),
        },
    )
    return {
        "action": "updated",
        "alerted": alerted,
        "verdict": verdict,
        "evaluated_at": evaluated_at,
        "poll_interval_sec": interval_sec,
        "next_poll_at": next_poll_at,
        "result": result,
    }


def delete_all_watches(table, *, confirm: bool = False) -> int:
    """Delete every item in the WATCH DynamoDB table (local/admin maintenance only)."""
    if not confirm or os.environ.get("ALLOW_WIPE") != "1":
        raise PermissionError("Refusing to wipe watches without confirm=True and ALLOW_WIPE=1.")
    keys = []
    last_key = None
    while True:
        kwargs = {"ProjectionExpression": "pk, sk"}
        if last_key:
            kwargs["ExclusiveStartKey"] = last_key
        resp = table.scan(**kwargs)
        keys.extend((item["pk"], item["sk"]) for item in resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
    with table.batch_writer() as batch:
        for pk, sk in keys:
            batch.delete_item(Key={"pk": pk, "sk": sk})
    return len(keys)


def _ensure_email_subscription(sns_client, topic_arn: str, email: str, sub_key: str) -> str:
    """Subscribe email to the SNS topic with a FilterPolicy scoped to its own sub_key."""
    resp = sns_client.subscribe(
        TopicArn=topic_arn,
        Protocol="email",
        Endpoint=email,
        Attributes={"FilterPolicy": json.dumps({"sub_key": [sub_key]})},
        ReturnSubscriptionArn=True,
    )
    return str(resp.get("SubscriptionArn") or "pending confirmation")


def _resources():
    import boto3

    table_name = os.environ["WATCH_TABLE"]
    topic_arn = os.environ["ALERTS_TOPIC_ARN"]
    table = boto3.resource("dynamodb").Table(table_name)
    sns_client = boto3.client("sns")
    return table, sns_client, topic_arn


def _handle_create_watch(body: dict) -> dict:
    manual = score_handler._parse_manual_payload(body)
    email = normalize_email(body.get("email"))
    sub_key = sub_key_for_email(email)
    conn_key = conn_key_from_manual(manual)
    notify_on_risk = bool(body.get("notify_on_risk", False))
    transfer_mode = body.get("transfer_mode") or "auto"
    if transfer_mode not in ("auto", "cab", "metro", "connecting_train", "walk"):
        transfer_mode = "auto"

    now_ep = _now_epoch()
    interval_sec = 600
    keys = watch_keys(conn_key, sub_key)
    item = {
        **keys,
        "conn_key": conn_key,
        "sub_key": sub_key,
        "email": email,
        "status": "ACTIVE",
        "notify_on_risk": notify_on_risk,
        "alert_sent": False,
        "poll_interval_sec": interval_sec,
        "next_poll_at": now_ep + interval_sec,
        "last_evaluated_at": _iso_utc(now_ep),
        "last_verdict": "WATCH",
        "ttl": now_ep + 48 * 3600,
        "trip": {
            "train1": manual["leg1"],
            "train2": manual["leg2"],
            "train1_dest": manual["arr_station"],
            "train2_start": manual["dep_station"],
            "train1_start_date": manual["leg1_date"],
            "train2_start_date": manual["leg2_date"],
            "transfer_mode": transfer_mode,
        },
    }

    table, sns_client, topic_arn = _resources()
    sub_arn = _ensure_email_subscription(sns_client, topic_arn, email, sub_key)
    table.put_item(Item=item)

    # Run one immediate check so the cadence & verdict are accurate right away.
    outcome = process_watch(item, table=table, sns_client=sns_client, topic_arn=topic_arn, now_epoch=now_ep)
    return _response(
        200,
        _to_json_safe(
            {
                "ok": True,
                "conn_key": conn_key,
                "email": email,
                "subscription_status": "pending_confirmation" if "pending" in sub_arn.lower() else "subscribed",
                "active": outcome["action"] == "updated",
                "action": outcome["action"],
                "alerted": outcome["alerted"],
                "verdict": outcome["verdict"],
                "evaluated_at": outcome["evaluated_at"],
                "poll_interval_sec": outcome["poll_interval_sec"],
                "next_poll_at": outcome["next_poll_at"],
            }
        ),
    )


def _handle_delete_watch(body: dict) -> dict:
    manual = score_handler._parse_manual_payload(body)
    email = normalize_email(body.get("email"))
    conn_key = conn_key_from_manual(manual)
    sub_key = sub_key_for_email(email)
    table, _, _ = _resources()
    table.delete_item(Key=watch_keys(conn_key, sub_key))
    return _response(200, {"ok": True, "deleted": True, "conn_key": conn_key})


def _handle_refresh_watch(body: dict) -> dict:
    manual = score_handler._parse_manual_payload(body)
    email = normalize_email(body.get("email"))
    conn_key = conn_key_from_manual(manual)
    sub_key = sub_key_for_email(email)
    table, sns_client, topic_arn = _resources()
    resp = table.get_item(Key=watch_keys(conn_key, sub_key))
    item = resp.get("Item")
    if not item:
        return _response(404, {"error": "No active watch found for this connection and email."})
    outcome = process_watch(item, table=table, sns_client=sns_client, topic_arn=topic_arn)
    return _response(
        200,
        _to_json_safe(
            {
                "ok": True,
                "conn_key": conn_key,
                "active": outcome["action"] == "updated",
                "action": outcome["action"],
                "alerted": outcome["alerted"],
                "verdict": outcome["verdict"],
                "evaluated_at": outcome["evaluated_at"],
                "poll_interval_sec": outcome["poll_interval_sec"],
                "next_poll_at": outcome["next_poll_at"],
            }
        ),
    )


def run_due_watches() -> dict:
    """EventBridge scheduled dispatcher/worker: query due ACTIVE watches and evaluate them."""
    from boto3.dynamodb.conditions import Key

    table, sns_client, topic_arn = _resources()
    now_ep = _now_epoch()
    resp = table.query(
        IndexName="due-watches-index",
        KeyConditionExpression=Key("status").eq("ACTIVE") & Key("next_poll_at").lte(now_ep),
        Limit=MAX_DUE_BATCH,
    )
    items = resp.get("Items", [])
    summary = {"checked": 0, "updated": 0, "deleted": 0, "alerted": 0, "errors": 0}
    for item in items:
        summary["checked"] += 1
        try:
            out = process_watch(item, table=table, sns_client=sns_client, topic_arn=topic_arn, now_epoch=now_ep)
            if out["action"] == "updated":
                summary["updated"] += 1
            else:
                summary["deleted"] += 1
            if out["alerted"]:
                summary["alerted"] += 1
        except Exception as exc:
            summary["errors"] += 1
            print(f"[alert_engine] error on {item.get('pk')}/{item.get('sk')}: {exc}")
    return summary


def lambda_handler(event, context):
    event = event or {}
    # EventBridge scheduled trigger
    if event.get("source") == "aws.events" or event.get("detail-type") == "Scheduled Event":
        return run_due_watches()

    http = (event.get("requestContext") or {}).get("http") or {}
    method = (http.get("method") or event.get("httpMethod") or "POST").upper()
    path = (http.get("path") or event.get("rawPath") or "").rstrip("/")

    if method == "OPTIONS":
        return _response(200, {"ok": True})

    try:
        body = score_handler._parse_body(event)
        if method == "POST" and path.endswith("/watch/refresh"):
            return _handle_refresh_watch(body)
        if method == "POST" and path.endswith("/watch"):
            return _handle_create_watch(body)
        if method == "DELETE" and path.endswith("/watch"):
            return _handle_delete_watch(body)
        return _response(404, {"error": f"unknown route: {method} {path}"})
    except ValueError as exc:
        return _response(400, {"error": str(exc)})
    except ls.ApiError as exc:
        return _response(400, {"error": str(exc)})
    except Exception as exc:
        return _response(500, {"error": str(exc)})
