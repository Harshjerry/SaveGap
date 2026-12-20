const COPY = {
  en: {
    cta: "Check my connection",
    title1: "Never miss a connecting",
    title2: "train again.",
    sub: "Enter both trains and the station where you change. SaveGap tracks live delays, past delay history, platform changes and fog weather, tells you if you'll make the change — and shows backup trains if you won't.",
    footer: "SaveGap · Smart train monitoring",
  },
  hi: {
    cta: "कनेक्शन जांचें",
    title1: "अब कभी कनेक्टिंग ट्रेन",
    title2: "नहीं छूटेगी।",
    sub: "दोनों ट्रेन नंबर और बदलने वाला स्टेशन दर्ज करें। SaveGap लाइव देरी, पिछला देरी का इतिहास, प्लेटफ़ॉर्म बदलाव और कोहरे का मौसम देखकर बताता है कि आप अगली ट्रेन पकड़ पाएंगे या नहीं — और बैकअप ट्रेनें भी दिखाता है।",
    footer: "SaveGap · स्मार्ट ट्रेन मॉनिटरिंग",
  },
};

export default function Home({ onCheckConnection, lang = "en", onLangChange }) {
  const t = COPY[lang] || COPY.en;
  return (
    <div className="sg-shell sg-shell-home">
      <header className="sg-nav sg-nav-home">
        <div className="sg-brand">
          <img src="/assets/logo.png" alt="SaveGap logo" className="sg-logo" />
        </div>
        <div className="sg-nav-actions">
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

      <main className="sg-hero-main">
        <h1 className="sg-hero-title">
          {t.title1}
          <br />
          {t.title2}
        </h1>
        <p className="sg-hero-sub">{t.sub}</p>

        <button type="button" className="sg-btn-navy sg-hero-cta" onClick={onCheckConnection}>
          {t.cta}
        </button>

        <div className="sg-hero-bleed">
          <img
            src="/assets/hero_new.png"
            alt="Train transfer between Hazrat Nizamuddin and New Delhi stations"
            className="sg-hero-img"
          />
        </div>
      </main>
    </div>
  );
}