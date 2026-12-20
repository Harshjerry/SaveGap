# SaveGap voice endpoints

Both operations accept JSON and require AWS SigV4 for service `execute-api` in `ap-south-1`. The caller needs `execute-api:Invoke` on the two resources below. Keep signing credentials server-side.

    arn:aws:execute-api:ap-south-1:689732334608:0e5mwye2ai/$default/POST/voice/collect
    arn:aws:execute-api:ap-south-1:689732334608:0e5mwye2ai/$default/POST/voice/speak

Select Indian English (`en-IN`) or Hindi (`hi-IN`) once and use the same language for all calls.

## Collect six spoken answers (v2)

    POST https://0e5mwye2ai.execute-api.ap-south-1.amazonaws.com/voice/collect

1. Start with `{"language":"en-IN"}`.
2. On HTTP 200 with `status: "ask"`, play the MP3 in `promptBase64`. Wait for playback to finish, then record one answer for `field`. If `retry` is true, repeat that field.
3. Submit the clip to the same URL with the latest token.

       {"language":"en-IN","token":"...","format":"webm","audioBase64":"..."}

4. On HTTP 202 with `status: "processing"`, wait two seconds and poll the same URL with `{"language":"en-IN","token":"..."}`. Always use the newest token. Send one poll at a time and omit audio.
5. Repeat until HTTP 200 with `status: "done"`. Read the six strings in question order.

       {"status":"done","values":["12002","NDLS","2026-12-21","12919","BPL","2026-12-22"]}

| Field | Say |
| --- | --- |
| train1 | First five-digit train number, one digit at a time |
| train1_start_station | First train's starting station name or spelled code |
| train1_start_date | Day, month and year at that origin |
| train2 | Second five-digit train number |
| train2_start_station | Second train's starting station code |
| train2_start_date | Day, month and year at that origin |

Missing or invalid speech repeats the current field. For “December twenty twenty six” or “दिसंबर दो हजार छब्बीस”, the next prompt asks only for the day. The result uses YYYY-MM-DD. The resolver uses a local name index and aliases. Give a specific station or spell its code if prompted again. Confirm the matched codes before scoring. The station directory is a community dataset, and some station names or codes may be missing or outdated.

This changes the five-value contract. Update callers before deploying and restart old sessions. Neither start station identifies where the passenger leaves the first train. Resolve that separately before scoring.

Use standard base64 without a data URL prefix. Each recording can be up to 2 MiB before encoding. Formats include webm, wav, mp3, mp4, m4a, ogg, flac and amr. Tokens expire after 15 minutes. Restart if the token expires. Avoid logging tokens or recordings.

## Speak a prediction

    POST https://0e5mwye2ai.execute-api.ap-south-1.amazonaws.com/voice/speak?language=en-IN
    POST https://0e5mwye2ai.execute-api.ap-south-1.amazonaws.com/voice/speak?language=hi-IN

Send the prediction as JSON. The response is binary `audio/mpeg`.

    {"verdict":"SAFE","catch_probability":0.95,"margin_min":25}

Use `verdict` or `state` with SAFE, WATCH, AT_RISK, MISSED or LOW_CONFIDENCE_STALE. Probability ranges from 0 to 1. Margin is optional. HTTP 403 indicates an authorization problem, 422 indicates invalid input or token, and 502 indicates a service failure.

## Lambda runtime

Package `handlers.py`, `voice.py`, `stations.py`, `stations.tsv`, `stations-license.txt` and `narration.py` at the ZIP root with the dependencies in `requirements.txt` for Python 3.12 on Linux x86_64. Entry points are `handlers.collect` and `handlers.speak`. Collection uses `SAVEGAP_BUCKET` and `VOICE_TOKEN_SECRET` (at least 32 random bytes). Run offline tests from the repository root with `python -m unittest transcribe.test_handlers`.

## Detailed results and station data

Pass detailed=true in the JSON prediction with the two leg objects, arr_station, dep_station, transfer, confidence, walk_min, fallbacks, arr_backups and warnings. Speech includes available times in IST, platforms, delays, recommended and alternative transfers, up to three backup trains with at least 40% catch probability and the page-only Alert Me behavior. Omit detailed for the short prediction.

Station names and codes were extracted from [Indian Railway Data](https://github.com/prasenjit-27/Indian-Railway-Data) under the included MIT license. The lookup also recognizes common Hindi names. In the Check Status integration the client overrides the two station questions for deboarding and pickup.

## Streaming input

An ask response with streaming=true lets the trusted server proxy send language, token and transcript (up to 512 characters) instead of audio. Only question tokens are valid for this path. It uses the same parsing and retry logic as batch input. The proxy rejects browser-supplied transcripts. Existing clients may continue uploading recordings and polling.
