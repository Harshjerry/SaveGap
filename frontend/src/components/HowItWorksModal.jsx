const STACK = [
  { name: "React", desc: "Bilingual EN/HI UI, live timeline, fog simulation & voice controls." },
  { name: "AWS Lambda", desc: "Runs risk scoring (savegap-scorer), voice APIs, and the alert worker." },
  { name: "Amazon Transcribe", desc: "Converts spoken train numbers, stations & dates (EN/HI) to form fields." },
  { name: "Amazon Polly", desc: "Speaks short prompts and live connection verdicts (Aditi, EN/HI)." },
  { name: "Amazon DynamoDB", desc: "Stores active watches with GSI scheduling (due-watches-index) & TTL." },
  { name: "Amazon EventBridge", desc: "Polls due watches every 5 min with proximity & fog-aware cadence." },
  { name: "Amazon SNS", desc: "Sends one deduplicated, per-user email alert via FilterPolicy." },
];

export default function HowItWorksModal({ open, onClose }) {
  if (!open) return null;
  return (
    <div className="sg-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sg-hiw-title" onClick={onClose}>
      <div className="sg-modal-card sg-hiw-card" onClick={(e) => e.stopPropagation()}>
        <div className="sg-hiw-head">
          <h3 id="sg-hiw-title" className="sg-modal-title">How SaveGap Works</h3>
          <button type="button" className="sg-hiw-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <p className="sg-muted-sm">
          Serverless AWS architecture combining live RailRadar delays, weather fog physics, bilingual voice, and automated alerts.
        </p>

        <div className="sg-hiw-flow">
          <span>React</span><b>→</b>
          <span>Transcribe / Polly</span><b>→</b>
          <span>Lambda</span><b>→</b>
          <span>DynamoDB</span><b>→</b>
          <span>EventBridge</span><b>→</b>
          <span>SNS</span>
        </div>

        <ul className="sg-hiw-list">
          {STACK.map((item) => (
            <li key={item.name}>
              <strong>{item.name}</strong>
              <span>{item.desc}</span>
            </li>
          ))}
        </ul>

        <div className="sg-modal-actions">
          <button type="button" className="sg-btn-navy" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  );
}
