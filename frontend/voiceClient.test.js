import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { collect, formValues, question } from "./src/api/voiceClient.js";

test("maps six strings to the existing connection form", () => {
  assert.deepEqual(formValues(["01234", "NZM", "2026-12-20", "12345", "NDLS", "2026-12-21"]), {
    train1: "01234", train1_dest: "NZM", train1_start_date: "2026-12-20",
    train2: "12345", train2_start: "NDLS", train2_start_date: "2026-12-21",
  });
  assert.throws(() => formValues(["12345"]));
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
