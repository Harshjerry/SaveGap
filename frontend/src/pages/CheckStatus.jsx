import VoiceControls from "../components/VoiceControls";
import { useEffect, useRef, useState } from "react";
import { scoreByManualSix } from "../api/savegapClient";

function todayIsoIST(offsetDays = 0) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const baseUtc = new Date(
    Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day) + offsetDays)
  );
  return baseUtc.toISOString().slice(0, 10);
}

function getDefaultSampleDateIST() {
  const hourIST = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(new Date())
  );
  return hourIST >= 15 ? todayIsoIST(1) : todayIsoIST(0);
}

const DEFAULT_SAMPLE_DATE = getDefaultSampleDateIST();

const INITIAL_FORM = {
  train1: "12192",
  train2: "22477",
  train1_dest: "NZM",
  train2_start: "NDLS",
  train1_start_date: DEFAULT_SAMPLE_DATE,
  train2_start_date: DEFAULT_SAMPLE_DATE,
  transfer_mode: "auto",
};

const COPY = {
  en: {
    backHome: "Back to Home",
    editConnection: "Edit Connection",
    pageTitle: "Will you make your connection?",
    pageSub: "Enter both trains, their start dates, and the stations where you drop off and board.",
    sample1: "Sample: 12192 → 22477 (NZM → NDLS)",
    sample2: "Sample: 12279 → 12430 (NZM → NDLS)",
    train1: "Train 1",
    train1No: "Train 1 number",
    train1NoPh: "e.g. 12192",
    train1Drop: "Train 1 drop station",
    train1DropPh: "e.g. NZM",
    train1Date: "Train 1 start date",
    train2: "Train 2",
    train2No: "Train 2 number",
    train2NoPh: "e.g. 22477",
    train2Pickup: "Train 2 pickup station",
    train2PickupPh: "e.g. NDLS",
    train2Date: "Train 2 start date",
    checking: "Checking live train status...",
    checkBtn: "Check connection",
    footnote:
      "Live RailRadar delays, weather fog & transfer routing. Sample dates roll to tomorrow after 15:00 IST.",
    messagePrefix: "Connection Message:",
  },
  hi: {
    backHome: "होम पर वापस जाएं",
    editConnection: "कनेक्शन बदलें",
    pageTitle: "क्या आप अगली ट्रेन पकड़ पाएंगे?",
    pageSub: "दोनों ट्रेन नंबर, उनकी शुरुआती तारीख और बदलने वाले स्टेशन दर्ज करें।",
    sample1: "सैंपल: 12192 → 22477 (NZM → NDLS)",
    sample2: "सैंपल: 12279 → 12430 (NZM → NDLS)",
    train1: "ट्रेन 1",
    train1No: "ट्रेन 1 नंबर",
    train1NoPh: "जैसे 12192",
    train1Drop: "ट्रेन 1 उतरने का स्टेशन",
    train1DropPh: "जैसे NZM",
    train1Date: "ट्रेन 1 शुरू होने की तारीख",
    train2: "ट्रेन 2",
    train2No: "ट्रेन 2 नंबर",
    train2NoPh: "जैसे 22477",
    train2Pickup: "ट्रेन 2 चढ़ने का स्टेशन",
    train2PickupPh: "जैसे NDLS",
    train2Date: "ट्रेन 2 शुरू होने की तारीख",
    checking: "लाइव ट्रेन स्थिति जांची जा रही है...",
    checkBtn: "कनेक्शन जांचें",
    footnote:
      "लाइव RailRadar देरी, कोहरा और ट्रांसफर रूटिंग। 15:00 IST के बाद सैंपल तारीख कल की हो जाती है।",
    messagePrefix: "कनेक्शन संदेश:",
  },
};

function fmtTimeIST(isoStr) {
  if (!isoStr) return "n/a";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function fmtDateIST(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(d);
}

function fmtDateTimeIST(isoStr) {
  if (!isoStr) return "n/a";
  return `${fmtDateIST(isoStr)} · ${fmtTimeIST(isoStr)} IST`;
}

function addMinutesIso(isoStr, mins) {
  if (!isoStr || mins == null) return null;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + Number(mins) * 60000).toISOString();
}

function getVerdictMeta(verdict, marginMin) {
  const m = marginMin == null ? 0 : Math.round(marginMin);
  switch (verdict) {
    case "SAFE":
      return {
        kind: "safe",
        gif: "/assets/safe_green_transparent.gif",
        cardClass: "sg-verdict-safe",
        pillClass: "sg-pill-safe",
        title: "Safe — plenty of time",
        banner: `Looking good. You have ~${Math.max(m, 0)} min to spare for your transfer.`,
      };
    case "MISSED":
      return {
        kind: "missed",
        gif: "/assets/missed_red_transparent.gif",
        cardClass: "sg-verdict-missed",
        pillClass: "sg-pill-missed",
        title: "Missed — take a backup",
        banner: "Connection is unlikely to hold. Check the backup trains below right away.",
      };
    case "AT_RISK":
      return {
        kind: "missed",
        gif: "/assets/missed_red_transparent.gif",
        cardClass: "sg-verdict-missed",
        pillClass: "sg-pill-missed",
        title: "At Risk — high miss chance",
        banner: "High risk of missing your second train. Keep a backup train ready.",
      };
    case "LOW_CONFIDENCE_STALE":
      return {
        kind: "doubt",
        gif: "/assets/rushing_pink_transparent.gif",
        cardClass: "sg-verdict-doubt",
        pillClass: "sg-pill-doubt",
        title: "Doubtful — stale live feed",
        banner: "Live telemetry is stale or incomplete. Re-check shortly before deciding.",
      };
    case "WATCH":
    default:
      return {
        kind: "doubt",
        gif: "/assets/rushing_pink_transparent.gif",
        cardClass: "sg-verdict-doubt",
        pillClass: "sg-pill-doubt",
        title: "Tight — keep moving",
        banner:
          m >= 0
            ? `Tight. Only ${m} min to spare at transfer. Be ready to move fast.`
            : "Tight / uncertain connection. Monitor live delay and backup options.",
      };
  }
}

function confidenceLabel(c) {
  const pct = Math.round((c || 0) * 100);
  if (pct >= 85) return `high confidence (${pct}%)`;
  if (pct >= 60) return `medium confidence (${pct}%)`;
  return `low confidence (${pct}%)`;
}

function modeDisplay(mode) {
  if (mode === "cab") return "Cab";
  if (mode === "metro") return "Metro / Transit";
  if (mode === "connecting_train") return "Connecting train";
  return "Platform Walk";
}

function VerdictAnimation({ kind }) {
  const color = kind === "safe" ? "#10b981" : kind === "missed" ? "#dc2626" : "#f43f5e";
  const fullCurve = "M 42 132 L 42 52 A 28 28 0 0 1 98 52 L 98 86";
  const doubtCurve = "M 42 132 L 42 52 A 28 28 0 0 1 98 52 L 98 68";
  const missedCurve = "M 42 132 L 42 58";
  const activePath = kind === "safe" ? fullCurve : kind === "doubt" ? doubtCurve : missedCurve;

  return (
    <svg
      viewBox="0 0 140 160"
      className="sg-verdict-svg"
      role="img"
      aria-label={`${kind} connection animation`}
    >
      {/* Left & right railway tracks */}
      <g stroke="#1e293b" strokeWidth="2.8" strokeLinecap="round">
        <line x1="38" y1="30" x2="38" y2="152" />
        <line x1="46" y1="30" x2="46" y2="152" />
        <line x1="94" y1="10" x2="94" y2="128" />
        <line x1="102" y1="10" x2="102" y2="128" />
      </g>

      {/* Subtle track guide */}
      <path d={fullCurve} fill="none" stroke="rgba(19,38,77,0.08)" strokeWidth="4.5" strokeLinecap="round" />

      {/* Animated connecting U-curve (completes 100% of path) */}
      <path
        d={activePath}
        pathLength="100"
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="100"
        strokeDashoffset="100"
      >
        <animate
          attributeName="stroke-dashoffset"
          values="100;0;0"
          keyTimes="0;0.78;1"
          dur="2.8s"
          repeatCount="indefinite"
        />
      </path>

      {/* Blocked bar for missed */}
      {kind === "missed" && (
        <line x1="32" y1="54" x2="52" y2="54" stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
      )}

      {/* Clock icon for doubt / missed */}
      {(kind === "doubt" || kind === "missed") && (
        <g transform="translate(70, 14)">
          <circle cx="0" cy="0" r="9" fill="#ffffff" stroke={color} strokeWidth="2" />
          <path d="M 0 -5 L 0 0 L 3.5 2" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}

      {/* Warning triangle for missed */}
      {kind === "missed" && (
        <g transform="translate(18, 118)">
          <path d="M 0 -8 L 8 7 L -8 7 Z" fill="#dc2626" />
          <text x="0" y="5" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="bold">
            !
          </text>
        </g>
      )}

      {/* Train 1 moving up left track */}
      <g>
        <rect x="-8" y="-11" width="16" height="20" rx="4" fill="#1d4ed8" />
        <rect x="-5" y="-7.5" width="10" height="7" rx="1.8" fill="#ffffff" />
        <circle cx="-4" cy="4.5" r="1.5" fill="#ffffff" />
        <circle cx="4" cy="4.5" r="1.5" fill="#ffffff" />
        <animateTransform
          attributeName="transform"
          type="translate"
          values={
            kind === "safe"
              ? "42 136; 42 58; 42 58"
              : kind === "doubt"
              ? "42 136; 42 78; 42 78"
              : "42 136; 42 104; 42 104"
          }
          keyTimes="0;0.78;1"
          dur="2.8s"
          repeatCount="indefinite"
        />
      </g>

      {/* Transfer pulse moving completely along the curve */}
      <circle r="4.5" fill={color} stroke="#ffffff" strokeWidth="1.5">
        <animateMotion dur="2.8s" repeatCount="indefinite" path={activePath} keyPoints="0;1;1" keyTimes="0;0.78;1" calcMode="linear" />
      </circle>

      {/* Train 2 on right track */}
      <g>
        <rect x="-8" y="-11" width="16" height="20" rx="4" fill="#1d4ed8" />
        <rect x="-5" y="-7.5" width="10" height="7" rx="1.8" fill="#ffffff" />
        <circle cx="-4" cy="4.5" r="1.5" fill="#ffffff" />
        <circle cx="4" cy="4.5" r="1.5" fill="#ffffff" />
        <animateTransform
          attributeName="transform"
          type="translate"
          values="98 92; 98 86; 98 86"
          keyTimes="0;0.78;1"
          dur="2.8s"
          repeatCount="indefinite"
        />
      </g>
    </svg>
  );
}

export default function CheckStatus({ onBackHome, lang = "en", onLangChange }) {
  const t = COPY[lang] || COPY.en;
  const [form, setForm] = useState(INITIAL_FORM);
  const autoplay = useRef(null);
  useEffect(() => () => {
    autoplay.current?.close().catch(() => {});
    autoplay.current = null;
  }, []);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState(null);
  const [alertSaved, setAlertSaved] = useState(false);

  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const runCheck = async (e, captured) => {
    e?.preventDefault();
    if (loading || (voiceBusy && !captured)) return;
    setLoading(true);
    setNotice("");
    setAlertSaved(false);
    try {
      const data = await scoreByManualSix(captured ?? form);
      setResult(data);
    } catch (err) {
      autoplay.current?.close().catch(() => {});
      autoplay.current = null;
      setResult(null);
      setNotice(err?.message || "Could not complete the connection check. Please verify your inputs.");
    } finally {
      setLoading(false);
    }
  };

  const loadPreset = (preset) => {
    const sampleDate = getDefaultSampleDateIST();
    setNotice("");
    setResult(null);
    if (preset === "nzm_ndls") {
      setForm({
        train1: "12192",
        train2: "22477",
        train1_dest: "NZM",
        train2_start: "NDLS",
        train1_start_date: sampleDate,
        train2_start_date: sampleDate,
        transfer_mode: "auto",
      });
    } else if (preset === "same_station") {
      setForm({
        train1: "12279",
        train2: "12430",
        train1_dest: "NZM",
        train2_start: "NDLS",
        train1_start_date: sampleDate,
        train2_start_date: sampleDate,
        transfer_mode: "auto",
      });
    }
  };

  const bd = result?.breakdown || {};
  const vmeta = result ? getVerdictMeta(result.verdict, result.margin_min) : null;
  const transfer = result?.transfer;
  const fallbacks = result?.fallbacks || [];
  const arrBackups = result?.arr_backups || [];
  const allBackups = [...fallbacks, ...arrBackups].filter((b) => (b.probability ?? 0) >= 0.4);

  const leg1Delay =
    result?.leg1?.live_delay_min != null
      ? Math.round(result.leg1.live_delay_min)
      : Math.round(result?.leg1?.typical_delay_min || 0);
  const leg2Delay =
    result?.leg2?.live_delay_min != null
      ? Math.round(result.leg2.live_delay_min)
      : Math.round(result?.leg2?.typical_delay_min || 0);

  const etaP50 = result?.leg1?.eta_p50;
  const predDep = result?.leg2?.predicted_departure || result?.leg2?.scheduled_departure;
  const transferLeftMin =
    etaP50 && predDep ? Math.round((new Date(predDep) - new Date(etaP50)) / 60000) : Math.round(result?.gap_min || 0);
  const neededMin = Math.round(bd.required_transfer_min || result?.walk_min || 0);
  const confPct = Math.round((result?.confidence || 0) * 100);
  const confWord = confPct >= 85 ? "High" : confPct >= 60 ? "Medium" : "Low";
  const marginRound = Math.round(result?.margin_min || 0);

  const userWarnings = (result?.warnings || []).filter(
    (w) => !w.startsWith("date_adjustment=")
  );
  const userNotes = result?.notes || [];

  return (
    <div className="sg-shell">
      <header className={`sg-nav${result ? " sg-nav-compact" : ""}`}>
        <button type="button" className="sg-brand-btn" onClick={onBackHome}>
          <img src="/assets/logo.png" alt="SaveGap logo" className="sg-logo" />
        </button>
        <div className="sg-nav-actions">
          {result && (
            <button type="button" className="sg-btn-outline" disabled={voiceBusy || loading} onClick={() => setResult(null)}>
              {t.editConnection}
            </button>
          )}
          <select
            className="sg-lang-select"
            aria-label="Language"
            disabled={voiceBusy || loading}
            value={lang}
            onChange={(e) => onLangChange?.(e.target.value)}
          >
            <option value="en">English</option>
            <option value="hi">हिंदी (Hindi)</option>
          </select>
        </div>
      </header>

      {!result ? (
        <main className="sg-form-wrap">
          <button type="button" className="sg-back-link" onClick={onBackHome}>
            <span className="sg-back-circle">‹</span> {t.backHome}
          </button>

          <h1 className="sg-page-title">{t.pageTitle}</h1>
          <p className="sg-page-sub">{t.pageSub}</p>

          <VoiceControls
            key={lang}
            lang={lang}
            disabled={loading}
            onBusy={setVoiceBusy}
            onComplete={(values, context) => {
              const captured = { ...form, ...values };
              setForm(captured);
              autoplay.current = context;
              runCheck(null, captured);
            }}
          />
          <fieldset className="sg-voice-fields" disabled={voiceBusy || loading}>
          <div className="sg-preset-bar">
            <button type="button" className="sg-preset-chip" onClick={() => loadPreset("nzm_ndls")}>
              {t.sample1}
            </button>
            <button type="button" className="sg-preset-chip" onClick={() => loadPreset("same_station")}>
              {t.sample2}
            </button>
          </div>

          <section className="sg-form-card">
            <form onSubmit={runCheck}>
              <div className="sg-two-col">
                <div className="sg-leg-input-box">
                  <div className="sg-leg-badge-row">
                    <span className="sg-step-dot sg-step-green">1</span>
                    <strong>{t.train1}</strong>
                  </div>
                  <label className="sg-label">
                    {t.train1No}
                    <input
                      className="sg-input"
                      name="train1"
                      value={form.train1}
                      onChange={onChange}
                      placeholder={t.train1NoPh}
                      required
                    />
                  </label>
                  <label className="sg-label">
                    {t.train1Drop}
                    <input
                      className="sg-input"
                      name="train1_dest"
                      value={form.train1_dest}
                      onChange={onChange}
                      placeholder={t.train1DropPh}
                      required
                    />
                  </label>
                  <label className="sg-label">
                    {t.train1Date}
                    <input
                      type="date"
                      className="sg-input"
                      name="train1_start_date"
                      value={form.train1_start_date}
                      onChange={onChange}
                      required
                    />
                  </label>
                </div>

                <div className="sg-leg-input-box">
                  <div className="sg-leg-badge-row">
                    <span className="sg-step-dot sg-step-green">2</span>
                    <strong>{t.train2}</strong>
                  </div>
                  <label className="sg-label">
                    {t.train2No}
                    <input
                      className="sg-input"
                      name="train2"
                      value={form.train2}
                      onChange={onChange}
                      placeholder={t.train2NoPh}
                      required
                    />
                  </label>
                  <label className="sg-label">
                    {t.train2Pickup}
                    <input
                      className="sg-input"
                      name="train2_start"
                      value={form.train2_start}
                      onChange={onChange}
                      placeholder={t.train2PickupPh}
                      required
                    />
                  </label>
                  <label className="sg-label">
                    {t.train2Date}
                    <input
                      type="date"
                      className="sg-input"
                      name="train2_start_date"
                      value={form.train2_start_date}
                      onChange={onChange}
                      required
                    />
                  </label>
                </div>
              </div>

              <button type="submit" className="sg-btn-navy sg-submit-btn" disabled={loading}>
                {loading ? t.checking : t.checkBtn}
              </button>
              <div className="sg-form-footnote">{t.footnote}</div>
            </form>

            {notice && (
              <div className="sg-notice-card" role="status">
                <strong>{t.messagePrefix}</strong> {notice}
              </div>
            )}
          </section>
          </fieldset>
        </main>
      ) : (
        <main className="sg-result-wrap">
          <VoiceControls key={lang} lang={lang} result={result} autoplay={autoplay} disabled={loading} onBusy={setVoiceBusy} />
          {/* Route Timeline Header */}
          <section className="sg-card sg-timeline-card">
            <div className="sg-timeline-top">
              <span className="sg-muted">
                {result.same_station
                  ? `Change at ${result.arr_station}`
                  : `Change at ${result.arr_station} → ${result.dep_station} (${result.inter_station_km} km)`}
              </span>
              <span className={`sg-status-pill ${vmeta.pillClass}`}>{result.verdict}</span>
            </div>

            <div className="sg-route-line">
              <div className="sg-route-node">
                <div className="sg-node-ring" />
                <strong>Train {result.leg1?.train_no}</strong>
                <span>Leg 1</span>
              </div>
              <div className="sg-route-arc">
                <span>{result.leg1?.train_no}</span>
              </div>
              <div className="sg-route-node">
                <div className="sg-node-ring" />
                <strong>
                  {result.same_station ? result.arr_station : `${result.arr_station} → ${result.dep_station}`}
                </strong>
                <span>
                  {fmtTimeIST(result.leg1?.eta_p50)} → {fmtTimeIST(result.leg2?.scheduled_departure)}
                </span>
              </div>
              <div className="sg-route-arc">
                <span>{result.leg2?.train_no}</span>
              </div>
              <div className="sg-route-node">
                <div className="sg-node-ring" />
                <strong>{result.fallback_meta?.dest || `Train ${result.leg2?.train_no}`}</strong>
                <span>Leg 2</span>
              </div>
            </div>
          </section>

          {/* Navy Alert Strip */}
          <div className="sg-alert-strip">▲ {vmeta.banner}</div>

          {notice && (
            <div className="sg-notice-card" role="status">
              {notice}
            </div>
          )}

          {/* Top 2-Column Grid: Compact Verdict GIF Card + Train Timing Card */}
          <div className="sg-dash-grid">
            <section className={`sg-card sg-verdict-card ${vmeta.cardClass}`}>
              <img src={vmeta.gif} alt={result.verdict} className="sg-verdict-gif" />
              <h2 className="sg-verdict-title">{vmeta.title}</h2>
            </section>

            <section className="sg-card sg-summary-card">
              <div className="sg-trains">
                <div className="sg-train">
                  <div className="sg-muted-sm">Train 1 · {result.leg1?.train_no}</div>
                  <div className="sg-train-name">{result.leg1?.name}</div>
                  <div className="sg-train-time">
                    <span className="sg-big-time">{fmtTimeIST(result.leg1?.eta_p50)}</span>
                    {leg1Delay > 0 && (
                      <span className="sg-strike-time">{fmtTimeIST(result.leg1?.scheduled_arrival)}</span>
                    )}
                  </div>
                  <div className="sg-train-meta">
                    Arrives {fmtDateIST(result.leg1?.eta_p50)}
                    {result.leg1?.platform ? ` · Platform ${result.leg1.platform}` : ""}
                  </div>
                  <div className={leg1Delay > 0 ? "sg-text-danger" : "sg-text-ok"}>
                    {leg1Delay > 0 ? `${leg1Delay} min late` : "On time"}
                    {result.leg1?.delay_source ? ` (${result.leg1.delay_source})` : ""}
                  </div>
                </div>

                <div className="sg-train">
                  <div className="sg-muted-sm">Train 2 · {result.leg2?.train_no}</div>
                  <div className="sg-train-name">{result.leg2?.name}</div>
                  <div className="sg-train-time">
                    <span className="sg-big-time">{fmtTimeIST(result.leg2?.scheduled_departure)}</span>
                  </div>
                  <div className="sg-train-meta">
                    Departs {fmtDateIST(result.leg2?.scheduled_departure)}
                    {result.leg2?.platform ? ` · Platform ${result.leg2.platform}` : ""}
                  </div>
                  <div className={leg2Delay > 0 ? "sg-text-danger" : "sg-text-ok"}>
                    {result.leg2?.departed
                      ? "Departed"
                      : leg2Delay > 0
                      ? `${leg2Delay} min late`
                      : "On time"}
                  </div>
                </div>
              </div>

              <div className="sg-stat-row">
                <div className="sg-stat">
                  <strong>{result.score}%</strong>
                  <span>Catch chance</span>
                </div>
                <div className="sg-stat">
                  <strong className={marginRound >= 0 ? "sg-text-ok" : "sg-text-danger"}>
                    {marginRound >= 0 ? `+${marginRound}` : marginRound} min
                  </strong>
                  <span>{marginRound >= 0 ? "Spare time" : "Short by"}</span>
                </div>
                <div className="sg-stat">
                  <strong>{confWord}</strong>
                  <span>Confidence {confPct}%</span>
                </div>
              </div>

              <div className="sg-gap-line">
                {transferLeftMin} min between trains · {neededMin} min needed
              </div>

              <div className="sg-chip-row">
                {result.leg1?.eta_p90 && (
                  <span className="sg-chip">
                    Arrival range{" "}
                    <b>
                      {fmtTimeIST(result.leg1?.eta_p50)} – {fmtTimeIST(result.leg1?.eta_p90)}
                    </b>
                  </span>
                )}
                {result.leg1?.trend_min_per_hr != null && (
                  <span className="sg-chip">
                    Delay trend <b>{result.leg1.trend_min_per_hr} min/hr</b>
                  </span>
                )}
                {bd.visibility_m != null && (
                  <span className="sg-chip">
                    Fog <b>{bd.visibility_m} m{bd.fog_penalty_min > 0 ? ` · +${bd.fog_penalty_min} min` : ""}</b>
                  </span>
                )}
              </div>

              {(userWarnings.length > 0 || userNotes.length > 0) && (
                <div className="sg-notes-list">
                  {userWarnings.map((w, i) => (
                    <div key={`w-${i}`}>• {w}</div>
                  ))}
                  {userNotes.map((n, i) => (
                    <div key={`n-${i}`}>• {n}</div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Bottom 2-Column Grid: Transfer Options + Factors & Backups */}
          <div className="sg-dash-grid">
            <section className="sg-card">
              <h3 className="sg-section-title">
                {result.same_station
                  ? `Transfer at ${result.arr_station}`
                  : `Getting from ${result.arr_station} to ${result.dep_station}`}
              </h3>

              <div className="sg-modes-stack">
                {(transfer?.options || []).map((opt) => {
                  const isRec = opt.mode === transfer?.recommended_mode;
                  const expMin = opt.expected_transfer_min != null ? Math.round(opt.expected_transfer_min) : null;
                  const deltaMin = expMin != null ? transferLeftMin - expMin : null;
                  return (
                    <div
                      key={opt.mode}
                      className={`sg-mode-row ${isRec ? "sg-mode-row-rec" : ""} ${
                        !opt.available ? "sg-mode-row-off" : ""
                      }`}
                    >
                      <div className="sg-mode-left">
                        <div className="sg-mode-title">
                          {modeDisplay(opt.mode)}
                          {isRec && <span className="sg-rec-dot"> · Recommended</span>}
                        </div>
                        {!opt.available ? (
                          <div className="sg-muted-sm">{opt.reason || "Not available"}</div>
                        ) : (
                          <div className="sg-muted-sm">
                            {opt.mode === "cab" &&
                              `${opt.source} (${opt.provider}) · ${opt.distance_km ?? "?"} km, drive ${opt.drive_min} min`}
                            {opt.mode === "metro" &&
                              `${opt.line || "Metro"} · ${opt.interchanges ?? 0} change(s) · ride ${opt.ride_min} min`}
                            {opt.mode === "connecting_train" &&
                              `Train ${opt.train_no} ${opt.train_name} · dep ${fmtTimeIST(opt.departure)}`}
                            {opt.mode === "walk" && `Platform transfer (${opt.source})`}
                          </div>
                        )}
                      </div>

                      {opt.available && (
                        <div className="sg-mode-right">
                          <strong>{expMin} min</strong>
                          <span className={`sg-delta-pill ${deltaMin >= 0 ? "sg-delta-ok" : "sg-delta-bad"}`}>
                            {deltaMin >= 0 ? `Makes it · +${deltaMin}m` : `Misses by ${Math.abs(deltaMin)}m`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="sg-right-stack">
              <section className="sg-card">
                <h3 className="sg-section-title">
                  Best trains after delay from {result.dep_station}
                  {result.fallback_meta?.dest && <span className="sg-title-sub"> to {result.fallback_meta.dest}</span>}
                </h3>
                {allBackups.length === 0 ? (
                  <div className="sg-no-backup-box">
                    <strong>No viable backup trains available</strong>
                    <p className="sg-muted-sm">
                      No catchable trains found from {result.dep_station}
                      {result.fallback_meta?.dest ? ` to ${result.fallback_meta.dest}` : ""} after your delayed
                      arrival. Look for a cab/bus or stay nearby for the next available morning train.
                    </p>
                  </div>
                ) : (
                  <div className="sg-backups-list">
                    {allBackups.map((b, idx) => (
                      <div
                        key={`${b.from}-${b.train_no}-${b.departure}`}
                        className={`sg-backup-card ${idx === 0 ? "sg-backup-best" : ""}`}
                      >
                        <div>
                          <div className="sg-backup-title">
                            <span className="sg-backup-no">{b.train_no}</span> {b.name}
                          </div>
                          <div className="sg-backup-time">
                            <strong>{fmtTimeIST(b.departure)}</strong>{" "}
                            <span>
                              {fmtDateIST(b.departure)}
                              {b.arrival ? ` · Arr ${fmtTimeIST(b.arrival)}` : ""}
                              {b.live_delay_min != null ? ` · Delay +${b.live_delay_min}m` : ""}
                            </span>
                          </div>
                        </div>
                        <div className="sg-backup-right">
                          <span className={`sg-feas-pill sg-feas-${b.feasibility}`}>
                            {idx === 0 ? "Best option" : b.feasibility}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="sg-bottom-actions">
            <button
              type="button"
              className="sg-btn-outline-lg"
              onClick={() => setAlertSaved(true)}
            >
              {alertSaved ? "Marked on this page ✓" : "Alert Me"}
            </button>
            <button
              type="button"
              className="sg-btn-outline-lg"
              onClick={() => runCheck()}
              disabled={loading || voiceBusy}
            >
              {loading ? "Re-checking..." : "Re-check"}
            </button>
          </div>
          {alertSaved && (
            <div className="sg-notice-card" style={{ marginTop: 12 }}>
              This mark stays on this page only. No notifications are sent. Snapshot taken at {fmtDateTimeIST(result.evaluated_at)}. Tap <strong>Re-check</strong>{" "}
              anytime for fresh RailRadar delays.
            </div>
          )}
        </main>
      )}

      <footer className="sg-footer">SaveGap · Smart train monitoring</footer>
    </div>
  );
}
