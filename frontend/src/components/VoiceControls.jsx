import { useEffect, useRef, useState } from "react";
import { collect, makeAnswer, formValues, partialValuesFromToken, question, speak } from "../api/voiceClient";
import "./VoiceControls.css";

const copy = {
  en: {
    start: "Use voice", stop: "Stop", cancel: "Cancel",
    listen: "Listen to result", preparing: "Starting voice…", playing: "Playing…",
    recording: "Listening… pause when finished", waiting: "Transcribing…", retry: "Please try again.",
    checking: "All six answers received. Checking your connection…",
    error: "Voice is unavailable. Please try again.",
    quiet: "No clear answer detected. Try again or fill in the form.",
    mic: "Allow microphone access on HTTPS or localhost, then try again.",
    sent: "AWS transcribes six answers. Your connection is checked automatically.",
  },
  hi: {
    start: "बोलकर भरें", stop: "रोकें", cancel: "रद्द करें",
    listen: "परिणाम सुनें", preparing: "शुरू हो रहा है…", playing: "सुनिए…",
    recording: "बोलिए, फिर थोड़ा रुकें…", waiting: "उत्तर समझ रहे हैं…", retry: "कृपया फिर से बोलिए।",
    checking: "सभी छह जवाब मिल गए हैं। कनेक्शन जाँच रहे हैं…",
    error: "आवाज़ की सेवा उपलब्ध नहीं है। फिर कोशिश करें।",
    quiet: "उत्तर साफ़ सुनाई नहीं दिया। फिर कोशिश करें या विवरण लिखें।",
    mic: "HTTPS या localhost पर माइक्रोफ़ोन की अनुमति दें।",
    sent: "AWS आपके छह जवाब लिखेगा। फिर कनेक्शन अपने आप जाँचा जाएगा।",
  },
};

function release(session) {
  session.controller.abort();
  session.stream?.getTracks().forEach(track => track.stop());
  session.context?.close().catch(() => {});
}

async function play(context, bytes, signal) {
  const buffer = await context.decodeAudioData(bytes);
  signal.throwIfAborted();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  await new Promise((resolve, reject) => {
    const abort = () => {
      try { source.stop(); } catch {}
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    source.onended = () => {
      signal.removeEventListener("abort", abort);
      resolve();
    };
    // Short lead-in stops audio outputs/headsets from clipping the first words.
    source.start(context.currentTime + 0.2);
  });
}

function record(session) {
  const { stream, context, controller: { signal } } = session;
  const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"]
    .find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error("Unsupported recorder");
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];
  const input = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  input.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const stop = () => {
    if (recorder.state === "recording") recorder.stop();
  };
  let timer, silent = false;
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", stop, { once: true });
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onerror = reject;
    recorder.onstop = () => silent ? reject(new Error("quiet")) : resolve({
      blob: new Blob(chunks, { type: mimeType }),
      format: mimeType.split("/")[1].split(";")[0],
    });
    stream.getAudioTracks().forEach(track => { track.enabled = true; });
    recorder.start();
    const start = performance.now();
    let voiced = 0, last = start;
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      const now = performance.now();
      if (rms > 0.009) { voiced++; last = now; }
      if (now - start > 15000 && voiced === 0) silent = true;
      if ((voiced >= 2 && now - last > 950) || now - start > 15000) stop();
    }, 80);
  }).finally(() => {
    clearInterval(timer);
    input.disconnect();
    signal.removeEventListener("abort", stop);
    stream.getAudioTracks().forEach(track => { track.enabled = false; });
  });
}

export default function VoiceControls({ lang, result, disabled, onComplete, onPartial, onBusy, autoplay }) {
  const t = copy[lang];
  const language = lang === "hi" ? "hi-IN" : "en-IN";
  const active = useRef(null);
  const [phase, setPhase] = useState("");
  const [prompt, setPrompt] = useState(null);
  const [message, setMessage] = useState("");

  useEffect(() => () => {
    if (active.current) release(active.current);
  }, []);

  useEffect(() => {
    if (!result || !autoplay?.current) return;
    // Defer until React's strict mode mount check is finished.
    const id = setTimeout(() => {
      const context = autoplay.current;
      autoplay.current = null;
      if (context) start(context);
    }, 0);
    return () => clearTimeout(id);
  }, [result, autoplay]);

  function stop() {
    if (!active.current) return;
    release(active.current);
    active.current = null;
    setPhase("");
    setPrompt(null);
    onBusy(false);
  }

  async function start(unlocked) {
    if (active.current) return;
    const session = { controller: new AbortController() };
    active.current = session;
    const { signal } = session.controller;
    setMessage("");
    setPhase("preparing");
    onBusy(true);
    try {
      const context = unlocked || new AudioContext();
      session.context = context;
      if (context.state !== "running") {
        await Promise.race([context.resume(), new Promise((_, reject) =>
          setTimeout(() => reject(new Error("playback blocked")), 3000))]);
      }
      signal.throwIfAborted();
      if (result) {
        const bytes = await speak(language, result, signal);
        signal.throwIfAborted();
        setPhase("playing");
        await play(context, bytes, signal);
        const tip = await fetch("/voice/" + language + "-more.mp3", { signal });
        if (tip.ok) await play(context, await tip.arrayBuffer(), signal);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("mic");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
      if (signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      stream.getAudioTracks().forEach(track => { track.enabled = false; });
      let answer = {}, retries = 0, quiet = 0;
      while (!signal.aborted) {
        const step = await collect(language, answer, signal);
        signal.throwIfAborted();
        if (step.status === "done") {
          const values = formValues(step.values);
          stream.getTracks().forEach(track => track.stop());
          setPrompt(null);
          setPhase("checking");
          try {
            const audio = await fetch("/voice/" + language + "-check.mp3", { signal });
            if (audio.ok) await play(context, await audio.arrayBuffer(), signal);
          } catch {
            // A missing announcement should not prevent scoring.
          }
          signal.throwIfAborted();
          // Preserve the audio context unlocked by the initial microphone tap.
          session.context = null;
          onComplete(values, context);
          return;
        }
        retries = step.retry ? retries + 1 : 0;
        if (retries > 3) throw new Error("quiet");
        const partial = partialValuesFromToken(step.token);
        if (partial && onPartial) onPartial(partial);
        const q = question(step, language);
        setPrompt({ ...q, retry: step.retry });
        setPhase("playing");
        const bytes = await (await fetch(q.audio, { signal })).arrayBuffer();
        await play(context, bytes, signal);
        signal.throwIfAborted();
        setPhase("recording");
        let clip;
        while (!clip) {
          try {
            clip = await record(session);
          } catch (error) {
            if (signal.aborted || error.message !== "quiet" || ++quiet > 1) throw error;
            setPhase("playing");
            await play(context, (await (await fetch(q.audio, { signal })).arrayBuffer()), signal);
            signal.throwIfAborted();
            setPhase("recording");
          }
        }
        quiet = 0;
        const { blob, format } = clip;
        signal.throwIfAborted();
        setPhase("waiting");
        answer = await makeAnswer(step, blob, format);
      }
    } catch (error) {
      if (signal.aborted) return;
      console.warn("Voice error:", error);
      const micError = error.message === "mic" || ["NotAllowedError", "NotFoundError"].includes(error.name);
      setMessage(micError ? t.mic : error.message === "quiet" ? t.quiet : t.error);
    } finally {
      if (!signal.aborted) stop();
    }
  }

  return (
    <section className="sg-voice" aria-label={result ? t.listen : t.start}>
      <div className="sg-voice-row">
        {!phase ? (
          <button className="sg-voice-btn" type="button" onClick={() => start()} disabled={disabled}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {result ? <path d="M11 5 6 9H3v6h3l5 4z M15 9q3 3 0 6 M18 5q7 7 0 14"/> :
                <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></>}
            </svg>
            {result ? t.listen : t.start}
          </button>
        ) : (
          <>
            <strong role="status" className={"sg-voice-state " + phase}>
              {prompt && prompt.number + "/6 · "}{t[phase]}
            </strong>
            <button type="button" className="sg-voice-stop" onClick={stop}>{result ? t.stop : t.cancel}</button>
          </>
        )}
        {!result && !phase && !message && <small>{t.sent}</small>}
        {message && <span role="status">{message}</span>}
      </div>
      {prompt && <p aria-live="polite">{prompt.retry && t.retry + " "}{prompt.text}</p>}
    </section>
  );
}
