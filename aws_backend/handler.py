"""AWS Lambda HTTP API v2 handler for SaveGap connection scoring (6-field manual mode)."""
from __future__ import annotations

import base64
import json
import os
import re
import threading
from datetime import datetime

import live_score as ls

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
}

_SECRETS_LOCK = threading.Lock()
_SECRETS_CACHE: dict[str, str] | None = None

_CLIENT_API_ERROR_HINTS = (
    "not a real connection",
    "not a sensible pair",
    "apart (threshold",
    "has no halt at",
    "only passes",
    "has no scheduled",
    "scheduled to leave before",
    "no run of train",
    "invalid station pair",
    "cannot verify distance",
    "invalid date_mode",
    "http 404",
    "http 422",
)


def _response(status: int, payload: dict) -> dict:
    return {
        "statusCode": status,
        "headers": CORS_HEADERS,
        "body": json.dumps(payload, default=str),
    }


def _load_secrets() -> dict[str, str]:
    """Load RAIL_RADAR_API_KEY and TRAFFIC_API_KEY from Secrets Manager (cached per container)."""
    global _SECRETS_CACHE
    if _SECRETS_CACHE is not None:
        return _SECRETS_CACHE

    with _SECRETS_LOCK:
        if _SECRETS_CACHE is not None:
            return _SECRETS_CACHE

        arn = os.environ.get("SECRETS_ARN", "").strip()
        if arn:
            try:
                import boto3
                from botocore.exceptions import BotoCoreError, ClientError
            except ImportError as e:
                raise RuntimeError(f"boto3 is required to read SECRETS_ARN: {e}") from e
            try:
                client = boto3.client("secretsmanager")
                resp = client.get_secret_value(SecretId=arn)
                raw = resp.get("SecretString") or "{}"
                data = json.loads(raw)
            except (ClientError, BotoCoreError, json.JSONDecodeError) as e:
                raise RuntimeError(f"Failed to load Secrets Manager secret: {e}") from e
            rr_key = str(data.get("RAIL_RADAR_API_KEY") or "").strip()
            tr_key = str(data.get("TRAFFIC_API_KEY") or "").strip()
        else:
            rr_key = os.environ.get("RAIL_RADAR_API_KEY", "").strip()
            tr_key = os.environ.get("TRAFFIC_API_KEY", "").strip()

        if not rr_key or rr_key.startswith("REPLACE_"):
            raise RuntimeError("RAIL_RADAR_API_KEY is missing or unconfigured in Secrets Manager")

        os.environ["RAIL_RADAR_API_KEY"] = rr_key
        if tr_key and not tr_key.startswith("REPLACE_"):
            os.environ["TRAFFIC_API_KEY"] = tr_key
            if tr_key.startswith("AIza"):
                os.environ["GOOGLE_MAPS_API_KEY"] = tr_key
                os.environ.pop("GEOAPIFY_API_KEY", None)
            else:
                os.environ["GEOAPIFY_API_KEY"] = tr_key
                os.environ.pop("GOOGLE_MAPS_API_KEY", None)
        else:
            tr_key = ""
            os.environ.pop("TRAFFIC_API_KEY", None)
            os.environ.pop("GOOGLE_MAPS_API_KEY", None)
            os.environ.pop("GEOAPIFY_API_KEY", None)

        _SECRETS_CACHE = {
            "RAIL_RADAR_API_KEY": rr_key,
            "TRAFFIC_API_KEY": tr_key,
        }
        return _SECRETS_CACHE


def _traffic_kwargs(traffic_key: str) -> dict[str, str]:
    if not traffic_key:
        return {"maps_key": "", "geoapify_key": ""}
    if traffic_key.startswith("AIza"):
        return {"maps_key": traffic_key, "geoapify_key": ""}
    return {"maps_key": "", "geoapify_key": traffic_key}


def _clean_str(val) -> str:
    return "" if val is None else str(val).strip()


def _extract_station_code(val) -> str:
    if isinstance(val, dict):
        val = ls.first(val, ["code", "stationCode", "station_code", "name"])
    return _clean_str(val).upper()


def _normalize_date(val, field_name: str = "date") -> str:
    s = _clean_str(val)
    if not s:
        raise ValueError(f"missing required date field: {field_name}")
    if len(s) >= 10 and re.match(r"^\d{4}-\d{2}-\d{2}", s):
        s10 = s[:10]
        datetime.strptime(s10, "%Y-%m-%d")
        return s10
    for fmt in ("%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s[:10], fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    raise ValueError(f"{field_name} must be YYYY-MM-DD (got {s!r})")


def _parse_body(event: dict) -> dict:
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if isinstance(raw, dict):
        return raw
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        parsed = json.loads(raw)
    except (TypeError, json.JSONDecodeError) as e:
        raise ValueError(f"request body must be valid JSON: {e}") from e
    if not isinstance(parsed, dict):
        raise ValueError("request body must be a JSON object")
    return parsed


def _optional_score_kwargs(body: dict) -> dict:
    kwargs: dict = {}
    if body.get("transfer_mode") in ("auto", "cab", "metro", "connecting_train", "walk"):
        kwargs["transfer_mode"] = body["transfer_mode"]
    if body.get("check_arr_backups") is not None:
        kwargs["check_arr_backups"] = bool(body["check_arr_backups"])
    if body.get("lenient") is not None:
        kwargs["strict"] = not bool(body["lenient"])
    if body.get("max_transfer_km") is not None:
        kwargs["max_transfer_km"] = float(body["max_transfer_km"])
    if body.get("max_gap_hr") is not None:
        kwargs["max_gap_hr"] = float(body["max_gap_hr"])
    if body.get("origin"):
        kwargs["origin"] = _clean_str(body["origin"]).upper()
    if body.get("dest"):
        kwargs["dest"] = _clean_str(body["dest"]).upper()
    if body.get("date_mode") in ("auto", "origin", "station"):
        kwargs["date_mode"] = body["date_mode"]
    return kwargs


def _parse_manual_payload(body: dict) -> dict:
    train1 = _clean_str(ls.first(body, ["train1", "leg1"]))
    train2 = _clean_str(ls.first(body, ["train2", "leg2"]))
    arr_st = _extract_station_code(ls.first(body, ["train1_dest", "arr_station"]))
    dep_st = _extract_station_code(ls.first(body, ["train2_start", "dep_station"]))
    if (not arr_st or not dep_st) and body.get("station"):
        parsed_arr, parsed_dep = ls.parse_station_pair(body["station"])
        arr_st = arr_st or parsed_arr
        dep_st = dep_st or parsed_dep
    raw_d1 = ls.first(body, ["train1_start_date", "leg1_date"])
    raw_d2 = ls.first(body, ["train2_start_date", "leg2_date"])

    missing = [
        name
        for name, val in (
            ("train1", train1),
            ("train2", train2),
            ("train1_dest", arr_st),
            ("train2_start", dep_st),
            ("train1_start_date", raw_d1),
            ("train2_start_date", raw_d2),
        )
        if not val
    ]
    if missing:
        raise ValueError(f"missing required fields: {', '.join(missing)}")

    return {
        "leg1": train1,
        "leg2": train2,
        "arr_station": arr_st,
        "dep_station": dep_st,
        "leg1_date": _normalize_date(raw_d1, "train1_start_date"),
        "leg2_date": _normalize_date(raw_d2, "train2_start_date"),
    }


def _score_request(body: dict) -> dict:
    mode_raw = _clean_str(body.get("mode")).lower()
    if mode_raw and mode_raw != "manual":
        raise ValueError(f"unsupported mode {mode_raw!r}: expected 'manual'")

    manual = _parse_manual_payload(body)
    secrets = _load_secrets()
    rr_key = secrets["RAIL_RADAR_API_KEY"]
    traffic_kw = _traffic_kwargs(secrets["TRAFFIC_API_KEY"])
    extra_kw = _optional_score_kwargs(body)

    result = ls.live_connection_score(
        manual["leg1"],
        manual["leg2"],
        arr_station=manual["arr_station"],
        dep_station=manual["dep_station"],
        leg1_date=manual["leg1_date"],
        leg2_date=manual["leg2_date"],
        api_key=rr_key,
        **traffic_kw,
        **extra_kw,
        sample_days=0,
    )
    result["input_mode"] = "manual"
    result.pop("engine_inputs", None)
    return result


def lambda_handler(event, context):
    event = event or {}
    method = (
        ((event.get("requestContext") or {}).get("http") or {}).get("method")
        or event.get("httpMethod")
        or "POST"
    ).upper()

    if method == "OPTIONS":
        return _response(200, {"ok": True})
    if method != "POST":
        return _response(405, {"error": f"method {method} not allowed; use POST /score"})

    try:
        body = _parse_body(event)
        result = _score_request(body)
        return _response(200, result)
    except ValueError as e:
        return _response(400, {"error": str(e)})
    except ls.ApiError as e:
        msg = str(e)
        low = msg.lower()
        status = 400 if any(h in low for h in _CLIENT_API_ERROR_HINTS) else 500
        return _response(status, {"error": msg})
    except Exception as e:
        return _response(500, {"error": str(e)})
