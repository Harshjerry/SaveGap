import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { collect, formValues, partialValuesFromToken, question, speak } from "./src/api/voiceClient.js";

test("maps six strings to the existing connection form", () => {
  assert.deepEqual(formValues(["01234", "NZM", "2026-12-20", "12345", "NDLS", "2026-12-21"]), {
    train1: "01234", train1_dest: "NZM", train1_start_date: "2026-12-20",
    train2: "12345", train2_start: "NDLS", train2_start_date: "2026-12-21",
  });
  assert.throws(() => formValues(["12345"]));
});

test("decodes partial answers from voice token for live form updates", () => {
  const payload = Buffer.from(JSON.stringify([2, "en-IN", ["12413", "DLI"], null, null, null, 9999999999])).toString("base64url");
  assert.deepEqual(partialValuesFromToken(payload + ".fakesig"), {
    train1: "12413", train1_dest: "DLI",
  });
  assert.equal(partialValuesFromToken("invalid"), null);
});

test("station slots use local transfer questions in both languages", () => {
  for (const language of ["en-IN", "hi-IN"]) {
    for (const [field, slot] of [["train1_start_station", "drop"], ["train2_start_station", "pickup"]]) {
      const q = question({ field, prompt: "origin" }, language);
      assert.notEqual(q.text, "origin");
      assert.equal(q.audio, "/voice/" + language + "-" + slot + ".mp3");
      assert.ok(existsSync("public" + q.audio));
    }
  }
});

test("polls with only the latest token and language", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json(calls.length === 1 ? { status: "processing", token: "new" } : { status: "ask" });
  });
  await collect("hi-IN", { token: "old", format: "webm", audioBase64: "YQ==" }, new AbortController().signal);
  assert.deepEqual(calls[1], { token: "new", language: "hi-IN" });
});

test("speaks the verdict, chance and rounded margin without long lists", async t => {
  t.mock.method(globalThis, "fetch", async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      language: "hi-IN", verdict: "WATCH", catch_probability: .7, margin_min: -3,
    });
    return new Response("mp3");
  });
  await speak("hi-IN", { verdict: "WATCH", catch_probability: .7, margin_min: -3.1,
    fallbacks: [{ name: "Express" }], transfer: { options: [{}] } });
});

test("forwards verdict_reason to speak when present", async t => {
  const reason = { code: "no_live_data", summary: "Live status isn't ready yet." };
  t.mock.method(globalThis, "fetch", async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      language: "en-IN", verdict: "WATCH", catch_probability: .99, margin_min: 56,
      verdict_reason: reason,
    });
    return new Response("mp3");
  });
  await speak("en-IN", { verdict: "WATCH", catch_probability: .99, margin_min: 56.2,
    verdict_reason: reason });
});

test("streams short PCM chunks and keeps only final transcripts", async t => {
  const { TranscribeStreamingClient } = await import("@aws-sdk/client-transcribe-streaming");
  const { transcribe } = await import("./voiceStream.js");
  t.mock.method(TranscribeStreamingClient.prototype, "send", async command => {
    assert.equal(command.input.LanguageCode, "hi-IN");
    const lengths = [];
    for await (const event of command.input.AudioStream) lengths.push(event.AudioEvent.AudioChunk.length);
    assert.deepEqual(lengths, [3200, 3200, 2]);
    const results = [[true, "partial"], [false, "नई"], [false, "दिल्ली"]].map(
      ([IsPartial, Transcript]) => ({ IsPartial, Alternatives: [{ Transcript }] }));
    return { TranscriptResultStream: [{ TranscriptEvent: { Transcript: { Results: results } } }] };
  });
  assert.equal(await transcribe(Buffer.alloc(6402), "hi-IN", new AbortController().signal), "नई दिल्ली");
});
