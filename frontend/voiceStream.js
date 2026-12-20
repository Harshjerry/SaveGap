import { StartStreamTranscriptionCommand, TranscribeStreamingClient } from "@aws-sdk/client-transcribe-streaming";

const client = new TranscribeStreamingClient({ region: "ap-south-1", maxAttempts: 1 });

export async function transcribe(pcm, language, signal) {
  // 100 ms of mono signed 16-bit audio at 16 kHz per event.
  async function* events() {
    for (let offset = 0; offset < pcm.length; offset += 3200) {
      signal.throwIfAborted();
      yield { AudioEvent: { AudioChunk: pcm.subarray(offset, offset + 3200) } };
    }
  }
  const response = await client.send(new StartStreamTranscriptionCommand({
    LanguageCode: language, MediaEncoding: "pcm", MediaSampleRateHertz: 16000,
    AudioStream: events(),
  }), { abortSignal: signal });
  const parts = [];
  for await (const event of response.TranscriptResultStream) {
    for (const result of event.TranscriptEvent?.Transcript?.Results || []) {
      if (!result.IsPartial) parts.push(result.Alternatives?.[0]?.Transcript);
    }
  }
  return parts.join(" ").trim();
}
