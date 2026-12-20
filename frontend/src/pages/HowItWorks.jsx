const STEPS = [
  {
    num: "01",
    tag: "React · Frontend",
    color: "#2563eb",
    title: "User enters 6 trip details",
    desc: "Rider picks Train 1, Train 2, drop/pickup stations, and start dates by typing or tapping Use voice in English or Hindi.",
  },
  {
    num: "02",
    tag: "Amazon Transcribe",
    color: "#0d9488",
    title: "Speech becomes structured fields",
    desc: "Short spoken answers stream to Transcribe via the Collect Lambda, which parses train numbers, station names/codes, and full dates (day, month, year).",
  },
  {
    num: "03",
    tag: "AWS Lambda · savegap-scorer",
    color: "#ea580c",
    title: "Risk engine calculates catch chance",
    desc: "Loads API keys from Secrets Manager, fetches live RailRadar delays, Open-Meteo visibility/fog, and cab/metro transfer times, then runs a split-normal model for catch %, spare minutes, and verdict reason.",
  },
  {
    num: "04",
    tag: "Amazon Polly",
    color: "#16a34a",
    title: "Verdict spoken aloud (EN / HI)",
    desc: "Speak Lambda calls Amazon Polly (Aditi voice) to narrate the verdict, catch probability, spare time, and missing-live-data status cleanly back to the rider.",
  },
  {
    num: "05",
    tag: "Amazon DynamoDB",
    color: "#2563eb",
    title: "Watch state & GSI scheduling",
    desc: "Clicking Get live alert stores trip inputs, email, alert_sent flag, TTL, and next_poll_at in savegap-watches using the due-watches-index GSI for fast queries.",
  },
  {
    num: "06",
    tag: "EventBridge · Amazon SNS",
    color: "#be185d",
    title: "Scheduled checks & email alerts",
    desc: "EventBridge polls every 5 min on a proximity & fog-aware cadence. On MISSED (or optional AT_RISK), SNS sends one deduplicated email alert via FilterPolicy and deletes the watch.",
  },
];

function AwsDiagram() {
  return (
    <svg
      viewBox="0 0 1160 610"
      className="sg-arch-svg"
      role="img"
      aria-label="SaveGap Serverless AWS Architecture Diagram"
    >
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569" />
        </marker>
        <marker id="arr-teal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#0d9488" />
        </marker>
        <marker id="arr-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#16a34a" />
        </marker>
        <marker id="arr-pink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#be185d" />
        </marker>
        <marker id="arr-red" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#dc2626" />
        </marker>
        <marker id="arr-indigo" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#3730a3" />
        </marker>
      </defs>

      {/* Background */}
      <rect x="0" y="0" width="1160" height="610" rx="18" fill="#ffffff" />

      {/* ===== GROUP BOXES ===== */}
      <rect x="118" y="165" width="138" height="205" rx="14" fill="#eff6ff" stroke="#93c5fd" strokeWidth="1.5" />
      <text x="132" y="187" fontSize="11.2" fontWeight="700" fill="#1e3a8a">Frontend Layer</text>

      {/* Voice AI Layer (UP FRONT — clear Rider -> Transcribe -> Backend -> Polly -> Rider flow) */}
      <rect x="292" y="96" width="152" height="335" rx="14" fill="#f0fdfa" stroke="#5eead4" strokeWidth="1.5" />
      <text x="307" y="118" fontSize="11.2" fontWeight="700" fill="#115e59">Voice AI (EN / HI)</text>

      <rect x="484" y="65" width="338" height="398" rx="14" fill="#f0f9ff" stroke="#7dd3fc" strokeWidth="1.5" />
      <text x="500" y="88" fontSize="11.2" fontWeight="700" fill="#0c4a6e">API &amp; Compute Layer</text>

      <rect x="606" y="106" width="202" height="340" rx="12" fill="#f7fee7" stroke="#bef264" strokeWidth="1.3" />
      <text x="619" y="126" fontSize="10.6" fontWeight="700" fill="#3f6212">AWS Lambda Functions</text>

      <rect x="862" y="65" width="268" height="190" rx="14" fill="#eef2ff" stroke="#a5b4fc" strokeWidth="1.5" />
      <text x="878" y="88" fontSize="11.2" fontWeight="700" fill="#3730a3">Data &amp; Scheduling</text>

      <rect x="862" y="292" width="268" height="190" rx="14" fill="#fdf2f8" stroke="#f9a8d4" strokeWidth="1.5" />
      <text x="878" y="315" fontSize="11.2" fontWeight="700" fill="#9d174d">Security &amp; Alerts</text>

      <rect x="484" y="492" width="338" height="72" rx="12" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.4" strokeDasharray="5 4" />
      <text x="500" y="512" fontSize="10.8" fontWeight="700" fill="#334155">External Live Data APIs</text>

      {/* ===== CONNECTORS ===== */}
      {/* Riders -> React */}
      <line x1="86" y1="264" x2="152" y2="264" stroke="#475569" strokeWidth="1.7" markerEnd="url(#arr)" />
      <text x="97" y="255" fontSize="9.5" fill="#475569">HTTPS</text>

      {/* React -> Transcribe (speech) */}
      <path d="M 222 246 L 274 246 L 274 178 L 334 178" fill="none" stroke="#0d9488" strokeWidth="1.8" markerEnd="url(#arr-teal)" />
      <text x="242" y="170" fontSize="9.3" fontWeight="600" fill="#0f766e">speech</text>

      {/* Transcribe -> API Gateway (fields) */}
      <path d="M 400 178 L 464 178 L 464 252 L 500 252" fill="none" stroke="#0d9488" strokeWidth="1.8" markerEnd="url(#arr-teal)" />
      <text x="415" y="170" fontSize="9.3" fontWeight="600" fill="#0f766e">fields</text>

      {/* API Gateway -> Polly (verdict) */}
      <path d="M 502 284 L 464 284 L 464 348 L 402 348" fill="none" stroke="#16a34a" strokeWidth="1.8" markerEnd="url(#arr-green)" />
      <text x="415" y="338" fontSize="9.1" fontWeight="600" fill="#15803d">verdict</text>

      {/* Polly -> React (audio) */}
      <path d="M 336 348 L 274 348 L 274 282 L 224 282" fill="none" stroke="#16a34a" strokeWidth="1.8" markerEnd="url(#arr-green)" />
      <text x="246" y="362" fontSize="9.3" fontWeight="600" fill="#15803d">audio</text>

      {/* API Gateway -> 3 Lambdas */}
      <path d="M 566 250 L 586 250 L 586 174 L 620 174" fill="none" stroke="#475569" strokeWidth="1.6" markerEnd="url(#arr)" />
      <line x1="566" y1="268" x2="620" y2="274" stroke="#475569" strokeWidth="1.6" markerEnd="url(#arr)" />
      <path d="M 566 286 L 586 286 L 586 382 L 620 382" fill="none" stroke="#475569" strokeWidth="1.6" markerEnd="url(#arr)" />
      <text x="568" y="167" fontSize="8.8" fill="#475569">/voice</text>
      <text x="574" y="263" fontSize="8.8" fill="#475569">/score</text>
      <text x="572" y="375" fontSize="8.8" fill="#475569">/watch</text>

      {/* Scorer -> External Live APIs */}
      <path d="M 652 304 L 652 490" fill="none" stroke="#475569" strokeWidth="1.5" strokeDasharray="4 3" markerEnd="url(#arr)" />
      <text x="659" y="479" fontSize="9" fill="#475569">fetch live data</text>

      {/* Alert Worker -> DynamoDB */}
      <path d="M 808 360 L 842 360 L 842 162 L 892 162" fill="none" stroke="#3730a3" strokeWidth="1.6" markerEnd="url(#arr-indigo)" />
      <text x="847" y="148" fontSize="8.8" fontWeight="600" fill="#3730a3">Put / Del</text>

      {/* EventBridge -> Alert Worker */}
      <path d="M 1058 214 L 1058 272 L 832 272 L 832 374 L 810 374" fill="none" stroke="#be185d" strokeWidth="1.5" markerEnd="url(#arr-pink)" />
      <text x="888" y="267" fontSize="8.9" fontWeight="600" fill="#9d174d">rate(5m) poll due watches</text>

      {/* Scorer -> Secrets Manager */}
      <path d="M 808 286 L 850 286 L 850 388 L 892 388" fill="none" stroke="#dc2626" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arr-red)" />
      <text x="847" y="405" fontSize="8.6" fill="#b91c1c">keys</text>

      {/* Alert Worker -> SNS */}
      <path d="M 808 424 L 1058 424 L 1058 420" fill="none" stroke="#be185d" strokeWidth="1.7" markerEnd="url(#arr-pink)" />
      <text x="904" y="440" fontSize="8.9" fontWeight="600" fill="#9d174d">MISSED / AT_RISK</text>

      {/* SNS -> Riders Email */}
      <path d="M 1090 386 L 1142 386 L 1142 586 L 54 586 L 54 318" fill="none" stroke="#be185d" strokeWidth="1.6" strokeDasharray="5 4" markerEnd="url(#arr-pink)" />
      <text x="842" y="579" fontSize="9.6" fontWeight="600" fill="#9d174d">Email alert sent via SNS FilterPolicy (deduped)</text>

      {/* ===== ICONS & LABELS ===== */}
      <g transform="translate(22,232)">
        <circle cx="32" cy="18" r="11" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2.1" />
        <path d="M 11 52 C 11 37 53 37 53 52" fill="#e2e8f0" stroke="#1e293b" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="15" cy="24" r="7.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.7" />
        <circle cx="49" cy="24" r="7.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.7" />
        <text x="32" y="72" textAnchor="middle" fontSize="11.2" fontWeight="700" fill="#0f172a">Riders</text>
      </g>

      <g transform="translate(154,232)">
        <rect width="66" height="66" rx="12" fill="#2563eb" />
        <ellipse cx="33" cy="33" rx="21" ry="8.5" fill="none" stroke="#fff" strokeWidth="2.1" />
        <ellipse cx="33" cy="33" rx="21" ry="8.5" fill="none" stroke="#fff" strokeWidth="2.1" transform="rotate(60 33 33)" />
        <ellipse cx="33" cy="33" rx="21" ry="8.5" fill="none" stroke="#fff" strokeWidth="2.1" transform="rotate(120 33 33)" />
        <circle cx="33" cy="33" r="3.8" fill="#fff" />
        <text x="33" y="86" textAnchor="middle" fontSize="11" fontWeight="700" fill="#1e293b">React App</text>
        <text x="33" y="100" textAnchor="middle" fontSize="9.2" fill="#475569">EN / HI · Fog Sim</text>
      </g>

      <g transform="translate(336,144)">
        <rect width="64" height="64" rx="12" fill="#0d9488" />
        <rect x="24" y="14" width="16" height="25" rx="8" fill="none" stroke="#fff" strokeWidth="2.4" />
        <path d="M 16 31 C 16 45 48 45 48 31 M 32 44 L 32 51 M 23 51 L 41 51" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.8" fontWeight="700" fill="#0f172a">Transcribe</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">Speech → Text</text>
      </g>

      <g transform="translate(336,312)">
        <rect width="64" height="64" rx="12" fill="#16a34a" />
        <path d="M 16 26 L 26 26 L 38 16 L 38 48 L 26 38 L 16 38 Z" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinejoin="round" />
        <path d="M 45 24 Q 51 32 45 40 M 50 18 Q 59 32 50 46" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.8" fontWeight="700" fill="#0f172a">Polly</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">Text → Audio (Aditi)</text>
      </g>

      <g transform="translate(502,235)">
        <rect width="64" height="64" rx="12" fill="#7c3aed" />
        <path d="M 20 18 L 12 32 L 20 46 M 44 18 L 52 32 L 44 46 M 29 16 L 35 48" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="32" y="83" textAnchor="middle" fontSize="10.6" fontWeight="700" fill="#1e293b">API Gateway</text>
        <text x="32" y="96" textAnchor="middle" fontSize="9" fill="#475569">HTTP API v2</text>
      </g>

      <g transform="translate(622,144)">
        <rect width="58" height="58" rx="11" fill="#ea580c" />
        <path d="M 20 44 L 29 20 L 38 44 M 23 20 L 28 20 L 36 44 L 41 44 M 17 44 L 25 31" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="70" y="21" fontSize="10.5" fontWeight="700" fill="#0f172a">Voice Lambdas</text>
        <text x="70" y="35" fontSize="9.2" fill="#475569">Collect &amp; Speak</text>
        <text x="70" y="48" fontSize="8.8" fill="#64748b">(ap-south-1)</text>
      </g>

      <g transform="translate(622,246)">
        <rect width="58" height="58" rx="11" fill="#ea580c" />
        <path d="M 20 44 L 29 20 L 38 44 M 23 20 L 28 20 L 36 44 L 41 44 M 17 44 L 25 31" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="70" y="21" fontSize="10.5" fontWeight="700" fill="#0f172a">savegap-scorer</text>
        <text x="70" y="35" fontSize="9.2" fill="#475569">Split-normal risk</text>
        <text x="70" y="48" fontSize="8.8" fill="#64748b">(ap-southeast-1)</text>
      </g>

      <g transform="translate(622,354)">
        <rect width="58" height="58" rx="11" fill="#ea580c" />
        <path d="M 20 44 L 29 20 L 38 44 M 23 20 L 28 20 L 36 44 L 41 44 M 17 44 L 25 31" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="70" y="21" fontSize="10.5" fontWeight="700" fill="#0f172a">alert-worker</text>
        <text x="70" y="35" fontSize="9.2" fill="#475569">Poller + /watch</text>
        <text x="70" y="48" fontSize="8.8" fill="#64748b">(ap-southeast-1)</text>
      </g>

      <g transform="translate(894,132)">
        <rect width="64" height="64" rx="12" fill="#2563eb" />
        <ellipse cx="32" cy="18" rx="18" ry="6.5" fill="none" stroke="#fff" strokeWidth="2.3" />
        <path d="M 14 18 L 14 46 C 14 50 50 50 50 46 L 50 18" fill="none" stroke="#fff" strokeWidth="2.3" />
        <path d="M 14 32 C 14 36 50 36 50 32" fill="none" stroke="#fff" strokeWidth="2.1" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.6" fontWeight="700" fill="#0f172a">DynamoDB</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">savegap-watches</text>
      </g>

      <g transform="translate(1026,132)">
        <rect width="64" height="64" rx="12" fill="#db2777" />
        <circle cx="32" cy="32" r="18" fill="none" stroke="#fff" strokeWidth="2.4" />
        <path d="M 32 20 L 32 32 L 42 36" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.6" fontWeight="700" fill="#0f172a">EventBridge</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">Every 5 min</text>
      </g>

      <g transform="translate(894,354)">
        <rect width="64" height="64" rx="12" fill="#dc2626" />
        <rect x="19" y="30" width="26" height="21" rx="4" fill="none" stroke="#fff" strokeWidth="2.4" />
        <path d="M 24 30 L 24 22 A 8 8 0 0 1 40 22 L 40 30" fill="none" stroke="#fff" strokeWidth="2.4" />
        <circle cx="32" cy="40" r="2.8" fill="#fff" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.2" fontWeight="700" fill="#0f172a">Secrets Mgr</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">API keys</text>
      </g>

      <g transform="translate(1026,354)">
        <rect width="64" height="64" rx="12" fill="#be185d" />
        <path d="M 16 22 L 48 22 L 48 44 L 16 44 Z M 16 22 L 32 35 L 48 22" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinejoin="round" />
        <text x="32" y="81" textAnchor="middle" fontSize="10.6" fontWeight="700" fill="#0f172a">Amazon SNS</text>
        <text x="32" y="94" textAnchor="middle" fontSize="9" fill="#475569">Email alerts</text>
      </g>

      <g transform="translate(500,522)">
        <rect x="0" y="0" width="96" height="28" rx="7" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <text x="48" y="18" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1e293b">RailRadar Live</text>

        <rect x="106" y="0" width="102" height="28" rx="7" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <text x="157" y="18" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1e293b">Open-Meteo Fog</text>

        <rect x="218" y="0" width="88" height="28" rx="7" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <text x="262" y="18" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1e293b">Cab / Metro</text>
      </g>
    </svg>
  );
}

export default function HowItWorks({ onBackHome, onCheckConnection, lang = "en", onLangChange }) {
  return (
    <div className="sg-shell">
      <header className="sg-nav">
        <button type="button" className="sg-brand-btn" onClick={onBackHome}>
          <img src="/assets/logo.png" alt="SaveGap logo" className="sg-logo" />
        </button>
        <div className="sg-nav-actions">
          <button type="button" className="sg-btn-navy" onClick={onCheckConnection}>
            {lang === "hi" ? "कनेक्शन जांचें" : "Check connection"}
          </button>
          <select
            className="sg-lang-select"
            aria-label="Language"
            value={lang}
            onChange={(e) => onLangChange?.(e.target.value)}
          >
            <option value="en">English</option>
            <option value="hi">हिंदी (Hindi)</option>
          </select>
        </div>
      </header>

      <main className="sg-hiw-page">
        <button type="button" className="sg-back-link" onClick={onBackHome}>
          <span className="sg-back-circle">‹</span> {lang === "hi" ? "होम पर वापस जाएं" : "Back to Home"}
        </button>

        <h1 className="sg-page-title">How SaveGap Works</h1>
        <p className="sg-page-sub">
          Full serverless AWS flow — from voice input in <strong>Amazon Transcribe</strong> to live scoring in{" "}
          <strong>Lambda</strong>, spoken results in <strong>Polly</strong>, and automated alerts via{" "}
          <strong>DynamoDB, EventBridge &amp; SNS</strong>.
        </p>

        <section className="sg-card sg-arch-card">
          <AwsDiagram />
        </section>

        <section className="sg-steps-grid">
          {STEPS.map((s) => (
            <article key={s.num} className="sg-card sg-step-card">
              <div className="sg-step-top">
                <span className="sg-step-num" style={{ background: s.color }}>{s.num}</span>
                <span className="sg-step-tag">{s.tag}</span>
              </div>
              <h3 className="sg-step-title">{s.title}</h3>
              <p className="sg-muted-sm">{s.desc}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="sg-footer">SaveGap · Serverless AWS Architecture</footer>
    </div>
  );
}
