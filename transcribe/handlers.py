"""API Gateway HTTP API v2 Lambda handlers. Each invocation handles one turn."""
import base64
import hmac
import json
import logging
import os
import re
import time
from functools import lru_cache
from contextlib import closing
from uuid import uuid4

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from pydantic import BaseModel, ConfigDict, Field

if __package__:
    from . import voice, stations
else:
    import voice, stations


QUESTIONS = [
    ("train1", "Say the first train number, one digit at a time.",
     "पहली ट्रेन का नंबर एक एक अंक करके बोलिए।"),
    ("train1_start_station", "Say the first train's starting station name or spell the code.",
     "पहली ट्रेन के शुरुआती स्टेशन का नाम या कोड बोलिए।"),
    ("train1_start_date", "When does the first train start? Say the day, month and year.",
     "पहली ट्रेन किस तारीख को चलती है? दिन, महीना और साल बोलिए।"),
    ("train2", "Say the second train number, one digit at a time.",
     "दूसरी ट्रेन का नंबर एक एक अंक करके बोलिए।"),
    ("train2_start_station", "Say the second train's starting station name or spell the code.",
     "दूसरी ट्रेन के शुरुआती स्टेशन का नाम या कोड बोलिए।"),
    ("train2_start_date", "When does the second train start? Say the day, month and year.",
     "दूसरी ट्रेन किस तारीख को चलती है? दिन, महीना और साल बोलिए।"),
]


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: voice.Language
    token: str | None = Field(default=None, max_length=2048)
    transcript: str | None = Field(default=None, max_length=512)
    audioBase64: str | None = Field(default=None, max_length=2800000)
    format: str | None = Field(default=None, pattern="^(webm|wav|mp3|mp4|m4a|ogg|flac|amr)$")


def sign(payload):
    secret = os.environ["VOICE_TOKEN_SECRET"].encode()
    if len(secret) < 32:
        raise RuntimeError("Set a random signing secret of at least 32 bytes")
    return hmac.digest(secret, payload.encode(), "sha256").hex()


def pack(language, answers, job=None, source=None, partial=None):
    data = [2, language, answers, job, source, partial, int(time.time()) + 900]
    payload = base64.urlsafe_b64encode(json.dumps(data).encode()).decode()
    return payload + "." + sign(payload)


def unpack(token, language):
    payload, _, signature = token.partition(".")
    if not signature.isascii() or not hmac.compare_digest(sign(payload), signature):
        raise ValueError("Invalid token")
    version, lang, answers, job, source, partial, expires = json.loads(base64.urlsafe_b64decode(payload))
    if version != 2 or lang != language or time.time() >= expires:
        raise ValueError("Restart this conversation")
    return answers, job, source, partial


@lru_cache(maxsize=40)
def prompt_audio(message, language):
    return base64.b64encode(voice.synthesize(message, language)).decode()


def prompt(language, answers, retry=False, partial=None):
    i = len(answers)
    field, english, hindi = QUESTIONS[i]
    message = hindi if language == "hi-IN" else english
    if partial:
        message = ("उस महीने की कौन सी तारीख? केवल दिन बोलिए।" if language == "hi-IN"
                   else "Which day of that month? Say just the day.")
    elif retry:
        message = ("कृपया फिर से बोलिए। " if language == "hi-IN" else "Please try again. ") + message
    return {"status": "ask", "streaming": True, "field": field, "prompt": message, "retry": retry,
            "promptBase64": prompt_audio(message, language), "token": pack(language, answers, partial=partial)}


def parse_answer(text, language, answers, partial=None):
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Missing answer")
    field = QUESTIONS[len(answers)][0]
    text = re.sub(r"[,.:;!?।]+", " ", text.lower()).strip()
    if field.endswith("_start_station"):
        text = re.sub(r"^(?:station(?: code)?|स्टेशन(?: का कोड)?)\s+(?:is\s+)?", "", text)
    elif field.endswith("_start_date"):
        text = re.sub(r"^(?:date|तारीख़?|दिनांक)\s+(?:is\s+)?", "", text)
    else:
        text = re.sub(r"^(?:train(?: number)?|ट्रेन(?: नंबर)?)\s+(?:is\s+)?", "", text)
    original = text
    if language == "hi-IN":
        text = voice.normalize_hindi(text.replace("हज़ार", "हजार"))
    if field.endswith("_start_date"):
        return voice.parse_date(text, partial).isoformat()
    if field.endswith("_start_station"):
        return stations.resolve(original, text)
    digits = "".join(voice.DIGITS.get(w, w) for w in text.replace("-", " ").split())
    if not re.fullmatch("[0-9]{5}", digits) or (answers and digits == answers[0]):
        raise ValueError("Invalid or duplicate train")
    return digits


def cleanup(s3, bucket, keys, aws, job):
    actions = [(s3.delete_object, dict(Bucket=bucket, Key=k)) for k in keys]
    if job:
        actions.append((aws.delete_transcription_job, dict(TranscriptionJobName=job)))
    for action, args in actions:
        try:
            action(**args)
        except (ClientError, BotoCoreError):
            logging.warning("Voice cleanup failed for %s", job)


def finish_answer(text, lang, answers, partial):
    try:
        answer = parse_answer(text, lang, answers, partial)
    except voice.MissingDay as exc:
        result = prompt(lang, answers, retry=True, partial=exc.partial)
    except ValueError:
        result = prompt(lang, answers, retry=True, partial=partial)
    else:
        answers.append(answer)
        result = (prompt(lang, answers) if len(answers) < len(QUESTIONS) else
                  {"status": "done", "values": voice.voice_input(*answers)})
    return result


def advance(turn):
    lang = turn.language
    if turn.token is None:
        if turn.audioBase64 is not None or turn.format is not None or turn.transcript is not None:
            raise ValueError("Start with language alone")
        return prompt(lang, [])
    answers, job, source, partial = unpack(turn.token, lang)
    if turn.transcript is not None:
        if job or turn.audioBase64 is not None or turn.format is not None:
            raise ValueError("Transcript requires a question token only")
        return finish_answer(turn.transcript, lang, answers, partial)
    if not job and not turn.audioBase64:
        return prompt(lang, answers, retry=True, partial=partial)
    bucket = os.environ["SAVEGAP_BUCKET"]
    if not job:
        if not turn.format:
            raise ValueError("Audio required")
        data = base64.b64decode(turn.audioBase64, validate=True)
        if not 0 < len(data) <= 2 * 1024 * 1024:
            raise ValueError("Invalid recording size")
    elif turn.audioBase64 is not None or turn.format is not None:
        raise ValueError("Poll without audio")
    session = boto3.Session()
    s3, aws = session.client("s3"), session.client("transcribe")
    if not job:
        job = "savegap-" + uuid4().hex
        source = f"voice/{job}.{turn.format}"
        s3.put_object(Bucket=bucket, Key=source, Body=data)
        try:
            aws.start_transcription_job(
                TranscriptionJobName=job, LanguageCode=lang, MediaFormat=turn.format,
                Media={"MediaFileUri": f"s3://{bucket}/{source}"},
                OutputBucketName=bucket, OutputKey=f"voice/{job}.json")
        except (ClientError, BotoCoreError):
            cleanup(s3, bucket, [source], aws, None)
            raise
        return {"status": "processing", "token": pack(lang, answers, job, source, partial)}

    info = aws.get_transcription_job(TranscriptionJobName=job)["TranscriptionJob"]
    status = info["TranscriptionJobStatus"]
    if status in ("QUEUED", "IN_PROGRESS"):
        return {"status": "processing", "token": turn.token}
    output = f"voice/{job}.json"
    if status == "COMPLETED":
        with closing(s3.get_object(Bucket=bucket, Key=output)["Body"]) as stream:
            records = json.load(stream)["results"]["transcripts"]
        result = finish_answer(records[0].get("transcript") if records else "", lang, answers, partial)
    else:
        result = prompt(lang, answers, retry=True, partial=partial)
    cleanup(s3, bucket, [source, output], aws, job)
    return result


def proxy(event, output=False):
    headers = {"content-type": "application/json", "cache-control": "no-store"}
    try:
        raw = event.get("body") or "{}"
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw, validate=True)
        body = json.loads(raw)
        if output:
            lang = (event.get("queryStringParameters") or {}).get("language")
            audio = voice.voice_output(body, lang)
            headers["content-type"] = "audio/mpeg"
            return {"statusCode": 200, "headers": headers, "isBase64Encoded": True,
                    "body": base64.b64encode(audio).decode()}
        result = advance(Turn.model_validate(body))
        code = 202 if result["status"] == "processing" else 200
    except ValueError:
        code, result = 422, {"detail": "Check language, token and request fields."}
    except (ClientError, BotoCoreError, KeyError, RuntimeError):
        code, result = 502, {"detail": "Voice service unavailable. Check AWS configuration."}
    return {"statusCode": code, "headers": headers, "body": json.dumps(result)}


def collect(event, context):
    return proxy(event)


def speak(event, context):
    return proxy(event, output=True)
