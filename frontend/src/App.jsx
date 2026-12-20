import { useEffect, useState } from "react";
import Home from "./pages/Home";
import CheckStatus from "./pages/CheckStatus";
import HowItWorks from "./pages/HowItWorks";
import Snow from "./components/Snow";

function pageFromHash() {
  if (window.location.hash === "#check") return "check";
  if (window.location.hash === "#how-it-works") return "how";
  return "home";
}

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [lang, setLang] = useState("en");

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const goToCheck = () => {
    window.location.hash = "#check";
    setPage("check");
  };

  const goHome = () => {
    window.location.hash = "#home";
    setPage("home");
  };

  const goHowItWorks = () => {
    window.location.hash = "#how-it-works";
    setPage("how");
  };

  return (
    <>
      {page === "check" ? (
        <CheckStatus onBackHome={goHome} onHowItWorks={goHowItWorks} lang={lang} onLangChange={setLang} />
      ) : page === "how" ? (
        <HowItWorks onBackHome={goHome} onCheckConnection={goToCheck} lang={lang} onLangChange={setLang} />
      ) : (
        <Home onCheckConnection={goToCheck} onHowItWorks={goHowItWorks} lang={lang} onLangChange={setLang} />
      )}
      <Snow />
    </>
  );
}