const questions = [
  "train1", "train1_start_station", "train1_start_date",
  "train2", "train2_start_station", "train2_start_date",
];
const stationPrompts = {
  "en-IN": [
    "Where do you get off?",
    "Where do you board?"
  ],
  "hi-IN": [
    "कहाँ उतरेंगे?",
    "कहाँ चढ़ेंगे?"
  ]
};

export function question(step, language) {
  const index = questions.indexOf(step.field);
  if (index < 0) throw new Error("Unexpected voice field");
  // The deployed Lambda parses both station slots as codes. For scoring we
  // need the rider's transfer points, so replace both the text and the audio.
  const station = index === 1 || index === 4;
  return {
    number: index + 1,
    text: station ? stationPrompts[language][index === 1 ? 0 : 1] : step.prompt,
    audio: station ? "/voice/" + language + (index === 1 ? "-drop.mp3" : "-pickup.mp3")
      : "data:audio/mpeg;base64," + step.promptBase64,
  };
}

export function partialValuesFromToken(token) {
  if (typeof token !== "string") return null;
  try {
    const payload = token.split(".")[0];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded));
    const answers = Array.isArray(decoded) ? decoded[2] : null;
    if (!Array.isArray(answers) || answers.length === 0) return null;
    const keys = ["train1", "train1_dest", "train1_start_date", "train2", "train2_start", "train2_start_date"];
    const out = {};
    answers.forEach((val, idx) => {
      if (idx < keys.length && typeof val === "string" && val.trim()) out[keys[idx]] = val;
    });
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

export function formValues(values) {
  if (!Array.isArray(values) || values.length !== 6 || values.some(v => typeof v !== "string" || !v.trim())) {
    throw new Error("Incomplete voice response");
  }
  const [train1, train1_dest, train1_start_date, train2, train2_start, train2_start_date] = values;
  return { train1, train1_dest, train1_start_date, train2, train2_start, train2_start_date };
}

async function post(route, body, signal) {
  const response = await fetch("/api/voice/" + route, {
    method: "POST", signal, body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", "X-SaveGap-Voice": "1" },
  });
  if (!response.ok) throw new Error("Voice service " + response.status);
  return response;
}

export async function collect(language, answer, signal) {
  let body = { language, ...answer };
  for (let n = 0; n < 95; n++) {
    const step = await (await post("collect", body, signal)).json();
    if (step.status === "done" || step.status === "ask") return step;
    if (step.status !== "processing" || !step.token) throw new Error("Unexpected voice response");
    body = { language, token: step.token };
    await new Promise(resolve => setTimeout(resolve, n < 10 ? 1000 : 2000));
    signal.throwIfAborted();
  }
  throw new Error("Transcription timed out");
}

export async function speak(language, result, signal) {
  const { verdict, catch_probability, margin_min, verdict_reason } = result;
  const payload = {
    language, verdict, catch_probability,
    margin_min: Number.isFinite(margin_min) ? Math.round(margin_min) : undefined,
  };
  if (verdict_reason) payload.verdict_reason = verdict_reason;
  return (await post("speak", payload, signal)).arrayBuffer();
}

// Preserve the original clip for browsers without an offline decoder and for batch fallback.
export async function makeAnswer(step, blob, format) {
  const answer = { token: step.token, format, audioBase64: await encodeClip(blob) };
  if (step.streaming && blob.size <= 1500000 && window.OfflineAudioContext) {
    try {
      const decoder = new OfflineAudioContext(1, 1, 16000);
      const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
      const samples = buffer.getChannelData(0);
      const pcm = new DataView(new ArrayBuffer(samples.length * 2));
      samples.forEach((s, i) => pcm.setInt16(i * 2, Math.max(-32768, Math.min(32767, s * 32768)), true));
      answer.pcmBase64 = await encodeClip(new Blob([pcm]));
    } catch {
      // The original MediaRecorder format can still be processed by batch Transcribe.
    }
  }
  return answer;
}

export function encodeClip(blob) {
  if (!blob.size || blob.size > 2 * 1024 * 1024) throw new Error("Invalid recording size");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.readAsDataURL(blob);
  });
}
