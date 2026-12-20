const COPY = {
  en: {
    howItWorks: "How it works",
    cta: "Check my connection",
    title1: "Never miss a connecting",
    title2: "train again.",
    sub: "SaveGap tracks live delays, past delay history, platform changes and fog weather, tells you if you'll make the change — and shows backup trains if you won't.",
    showcaseTitle: "One glance. Know before you run.",
    showcaseSub:
      "Live tracking for both trains, past delay history & trends, winter fog risk, cross-station cab or metro routing, and backup trains.",
    steps: [
      {
        n: "1",
        title: "Enter or speak your trip",
        desc: "Type both trains, stations, and dates — or tap Use voice in English or Hindi via Amazon Transcribe.",
      },
      {
        n: "2",
        title: "Live, history & fog risk",
        desc: "Scores catch chance using live RailRadar delays, past delay history & trends, Open-Meteo fog visibility, platform walks, and cab vs. metro.",
      },
      {
        n: "3",
        title: "Get one smart alert",
        desc: "Tap Get live alert. EventBridge & DynamoDB monitor on a fog-aware cadence and SNS sends one deduplicated email.",
      },
    ],
    verdicts: [
      {
        gif: "/assets/safe_green_transparent.gif",
        alt: "Safe connection animation",
        label: "You'll make it",
        cls: "sg-vp-safe",
      },
      {
        gif: "/assets/rushing_pink_transparent.gif",
        alt: "Tight connection animation",
        label: "Tight — keep moving",
        cls: "sg-vp-doubt",
      },
      {
        gif: "/assets/missed_red_transparent.gif",
        alt: "Missed connection animation",
        label: "You'll miss it",
        cls: "sg-vp-missed",
      },
    ],
    footer: "SaveGap · Smart train monitoring",
  },
  hi: {
    howItWorks: "यह कैसे काम करता है",
    cta: "कनेक्शन जांचें",
    title1: "अब कभी कनेक्टिंग ट्रेन",
    title2: "नहीं छूटेगी।",
    sub: "SaveGap लाइव देरी, पिछला देरी का इतिहास, प्लेटफ़ॉर्म बदलाव और कोहरे का मौसम देखकर बताता है कि आप अगली ट्रेन पकड़ पाएंगे या नहीं — और बैकअप ट्रेनें भी दिखाता है।",
    showcaseTitle: "एक नज़र में जानिए। दौड़ने से पहले।",
    showcaseSub:
      "दोनों ट्रेनों की लाइव ट्रैकिंग, पिछली देरी का इतिहास व ट्रेंड, कोहरे का जोखिम, कैब/मेट्रो रूटिंग और बैकअप ट्रेनें।",
    steps: [
      {
        n: "1",
        title: "लिखें या बोलकर भरें",
        desc: "दोनों ट्रेन, स्टेशन और तारीख लिखें — या Amazon Transcribe से हिंदी/अंग्रेज़ी में बोलें।",
      },
      {
        n: "2",
        title: "लाइव, इतिहास व कोहरा जांच",
        desc: "RailRadar लाइव देरी, पिछली देरी के ट्रेंड, Open-Meteo विज़िबिलिटी, प्लेटफ़ॉर्म दूरी और कैब बनाम मेट्रो समय से सटीक मौका।",
      },
      {
        n: "3",
        title: "स्मार्ट लाइव अलर्ट पाएं",
        desc: "Get live alert चालू करें — EventBridge और DynamoDB निगरानी करते हैं, SNS एक ही सटीक ईमेल भेजता है।",
      },
    ],
    verdicts: [
      {
        gif: "/assets/safe_green_transparent.gif",
        alt: "Safe connection animation",
        label: "आराम से मिल जाएगी",
        cls: "sg-vp-safe",
      },
      {
        gif: "/assets/rushing_pink_transparent.gif",
        alt: "Tight connection animation",
        label: "कम समय — जल्दी चलें",
        cls: "sg-vp-doubt",
      },
      {
        gif: "/assets/missed_red_transparent.gif",
        alt: "Missed connection animation",
        label: "छूटने की संभावना",
        cls: "sg-vp-missed",
      },
    ],
    footer: "SaveGap · स्मार्ट ट्रेन मॉनिटरिंग",
  },
};

export default function Home({ onCheckConnection, onHowItWorks, lang = "en", onLangChange }) {
  const t = COPY[lang] || COPY.en;
  return (
    <div className="sg-shell sg-shell-home">
      <section className="sg-hero-fold">
        <header className="sg-nav sg-nav-home">
          <div className="sg-brand">
            <img src="/assets/logo.png" alt="SaveGap logo" className="sg-logo" />
          </div>
          <div className="sg-nav-actions">
            <button type="button" className="sg-btn-outline" onClick={onHowItWorks}>
              {t.howItWorks}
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
      </section>

      <section className="sg-showcase">
        <div className="sg-showcase-head">
          <h2 className="sg-showcase-title">{t.showcaseTitle}</h2>
          <p className="sg-showcase-sub">{t.showcaseSub}</p>
        </div>

        <div className="sg-showcase-inner">
          <div className="sg-feature-row">
            {t.steps.map((s) => (
              <article key={s.n} className="sg-feature-card">
                <span className="sg-feature-dot">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="sg-showcase-bleed">
          <img
            src="/assets/hero_effect.png"
            alt="SaveGap live tracking of both trains, miss-risk alert, and alternate options"
            className="sg-showcase-img"
          />
        </div>

        <div className="sg-showcase-inner">
          <div className="sg-verdict-previews">
            {t.verdicts.map((v) => (
              <div key={v.cls} className={`sg-vp-card ${v.cls}`}>
                <img src={v.gif} alt={v.alt} className="sg-vp-gif" />
                <strong>{v.label}</strong>
              </div>
            ))}
          </div>

          <div className="sg-showcase-cta">
            <button type="button" className="sg-btn-emerald" onClick={onCheckConnection}>
              {t.cta}
            </button>
          </div>

          <footer className="sg-footer">{t.footer}</footer>
        </div>
      </section>
    </div>
  );
}
