# Voice on Check Status

Run `npm ci` and `npm run dev` from frontend with Node 22 and an AWS profile authorized for the two routes listed in ../transcribe/README.md. Keep VITE_SCORE_URL in frontend/.env. Do not put AWS credentials in Vite environment variables. Use localhost or HTTPS for microphone access.

Choose English or Hindi, click Use voice, wait for Listening, then answer. Silence after speech advances the conversation. Each answer is sent automatically to AWS after a pause. Recordings are limited to 15 seconds and 2 MiB. Cancel ends the session. After the sixth answer, a short announcement plays. Cancel during that announcement to stop submission. Otherwise, the app automatically checks the captured values. Use Edit Connection to correct them. Speech starts on the results page with the verdict, probability and time margin, followed by a pointer to alternate trains and alerts. Use Stop or Listen to result to control playback. Manual submissions only play on request. Alert Me marks the current page without sending notifications.

## Short recordings

The Collect Lambda advertises streaming support on each question. When available, the browser also supplies 16 kHz mono PCM. The Node proxy sends the finished clip to Amazon Transcribe Streaming in 100 ms chunks, then forwards the final transcript with the signed turn token to Collect. The server role needs transcribe:StartStreamTranscription in ap-south-1. Audio capture still ends before transcription begins. If streaming is unavailable, the original recording uses the batch endpoint. Older Collect deployments automatically use batch.

## Station mapping

The collector accepts a station name or spelled code for each station. Ambiguous names may require spelling the code. This client substitutes local English and Hindi Polly recordings for the two original station prompts. It asks for the first train's drop-off station and the second train's pickup station. Dates still refer to train origins. The returned values map to train1, train1_dest, train1_start_date, train2, train2_start, train2_start_date. Keep the existing manual score request and verify station codes before submitting.

## Hosting

Vite dev and preview install the local signer automatically. Static build files alone cannot sign AWS requests. For production, run `node voiceProxy.js` with server-side IAM credentials and forward only POST /api/voice/collect and POST /api/voice/speak through an authenticated, rate-limited reverse proxy to 127.0.0.1:8787. Preserve the original Host and Origin headers, allow 2.85 MB request bodies and use HTTPS. Do not expose the local signer directly. The browser sends language in the JSON body. The signer moves it to the query string for speech and signs both requests in ap-south-1.

Run `node --test voiceClient.test.js` to check the field mapping, localized station prompts and polling without AWS calls.
