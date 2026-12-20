"""Offline station resolution. Require an unambiguous match before accepting names."""
import re
import unicodedata
from collections import defaultdict
from pathlib import Path


def key(text):
    text = unicodedata.normalize("NFD", text.casefold()).replace("़", "")
    text = re.sub(r"(?:railway|rail|train|रेलवे)?\s*(?:station|स्टेशन)\s*$", "", text)
    text = re.sub(r"\b(?:junction|jn|junc|जंक्शन)\s*$", "", text.strip())
    return re.sub(r"[\s.,'’()\-।]+", "", text)


NAMES = defaultdict(set)
CODES = {}
with Path(__file__).with_name("stations.tsv").open(encoding="utf-8") as rows:
    for row in rows:
        code, name = row.rstrip().split("\t", 1)
        CODES[code] = name.title()
        NAMES[key(name)].add(code)

ALIASES = {
    "NDLS": "नयी दिल्ली|नई दिल्ली|न्यू दिल्ली|न्यू डेल्ही|नई दिल्‍ली",
    "NZM": "हजरत निजामुद्दीन रेलवे|हजरत निजामुदीन|Hazrat Nizamuddin|Nizamuddin|H Nizamuddin|Hazrat Nizamudin|हजरत निजामुद्दीन|निजामुद्दीन",
    "DLI": "पुरानी दिल्ली|दिल्ली जंक्शन|Delhi Junction",
    "ANVT": "Anand Vihar Terminal|Anand Vihar|आनंद विहार|आनंद विहार टर्मिनल",
    "DEC": "Delhi Cantonment|दिल्ली कैंट",
    "BPL": "भोपाल", "RKMP": "Rani Kamlapati|Rani Kamalapati|Habibganj|रानी कमलापति|हबीबगंज",
    "VGLJ": "Virangana Lakshmibai Jhansi|वीरांगना लक्ष्मीबाई झांसी",
    "AGC": "Agra Cantonment|आगरा कैंट", "AGF": "आगरा फोर्ट",
    "JP": "जयपुर", "CNB": "कानपुर सेंट्रल", "LKO": "Lucknow Charbagh|लखनऊ चारबाग",
    "PRYJ": "Prayagraj|प्रयागराज", "BSB": "वाराणसी", "PNBE": "पटना",
    "HWH": "हावड़ा|हावड़ा", "SDAH": "सियालदह", "PUNE": "पुणे",
    "MMCT": "Mumbai Central|मुंबई सेंट्रल", "CSMT": "Chhatrapati Shivaji Maharaj Terminus|मुंबई सीएसएमटी",
    "BCT": "Bombay Central", "MAS": "Chennai Central|चेन्नई सेंट्रल",
    "SBC": "KSR Bengaluru|Bengaluru City|बेंगलुरु सिटी", "SC": "सिकंदराबाद",
    "ADI": "अहमदाबाद", "ST": "सूरत", "GZB": "गाजियाबाद", "MTJ": "मथुरा",
    "KOTA": "कोटा", "NGP": "नागपुर", "ET": "इटारसी", "BRC": "वडोदरा",
}
for code, aliases in ALIASES.items():
    CODES.setdefault(code, aliases.split("|")[0])
    for alias in aliases.split("|"):
        NAMES[key(alias)] = {code}

AMBIGUOUS = {"delhi", "दिल्ली", "mumbai", "मुंबई", "bengaluru", "bangalore", "lucknow",
             "लखनऊ", "agra", "आगरा", "kolkata", "कोलकाता", "chennai", "चेन्नई"}


def resolve(text, spelled):
    if text.strip().lower() in {"delhi junction", "दिल्ली जंक्शन"}:
        return "DLI"
    name = key(text)
    if not name or name in AMBIGUOUS or name in {"no", "none", "skip", "yes", "blank", "null"}:
        raise ValueError("Give a specific station name or code")
    code = re.sub(r"[\s.-]", "", spelled).upper()
    if code in CODES and (all(len(x) == 1 for x in text.split()) or name not in NAMES):
        return code
    matches = NAMES.get(name, set())
    if len(matches) == 1:
        return next(iter(matches))
    raise ValueError("Unknown or ambiguous station")
