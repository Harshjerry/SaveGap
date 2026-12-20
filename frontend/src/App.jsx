import { useEffect, useState } from "react";
import Home from "./pages/Home";
import CheckStatus from "./pages/CheckStatus";
import Snow from "./components/Snow";

export default function App() {
  const [page, setPage] = useState(() => (window.location.hash === "#check" ? "check" : "home"));
  const [lang, setLang] = useState("en");

  useEffect(() => {
    const onHash = () => setPage(window.location.hash === "#check" ? "check" : "home");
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

  return (
    <>
      {page === "check" ? (
        <CheckStatus onBackHome={goHome} lang={lang} onLangChange={setLang} />
      ) : (
        <Home onCheckConnection={goToCheck} lang={lang} onLangChange={setLang} />
      )}
      <Snow />
    </>
  );
}