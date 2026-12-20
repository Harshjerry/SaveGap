const questions = [
  "train1", "train1_start_station", "train1_start_date",
  "train2", "train2_start_station", "train2_start_date",
];
const stationPrompts = {
  "en-IN": [
    "Where will you get off the first train? Say the full station name or spell its code.",
    "Where will you board the second train? Say the full station name or spell its code."
  ],
  "hi-IN": [
    "आप पहली ट्रेन से कहाँ उतरेंगे? स्टेशन का पूरा नाम या कोड बोलिए।",
    "आप दूसरी ट्रेन में कहाँ चढ़ेंगे? स्टेशन का पूरा नाम या कोड बोलिए।"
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
  const { verdict, catch_probability, margin_min } = result;
  return (await post("speak", {
    language, verdict, catch_probability,
    margin_min: Number.isFinite(margin_min) ? Math.round(margin_min) : undefined,
  }, signal)).arrayBuffer();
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
