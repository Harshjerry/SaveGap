"""Turn the same structured score shown on the result page into a brief spoken report."""
from datetime import datetime, timedelta, timezone
from math import isfinite

if __package__:
    from .stations import CODES
else:
    from stations import CODES


def clean(x, limit=50):
    return " ".join(str(x or "").split())[:limit]


def number(x):
    return isinstance(x, (int, float)) and isfinite(x)


def station(code):
    if code == "NZM":
        return "Hazrat Nizamuddin"
    return CODES.get(code, " ".join(clean(code, 5))).replace(" Jn", " Junction")


def clock(value):
    try:
        instant = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return instant.astimezone(timezone(timedelta(hours=5, minutes=30))).strftime("%d %b, %I:%M %p")
    except (ValueError, OverflowError):
        return ""


def details(data, hindi):
    lines = []
    def say(en, hi):
        lines.append(hi if hindi else en)

    a, b = data.get("arr_station"), data.get("dep_station")
    for index, key in enumerate(("leg1", "leg2")):
        leg = data.get(key) or {}
        train = " ".join(clean(leg.get("train_no"), 5))
        when = clock(leg.get("predicted_departure") if index else leg.get("eta_p50"))
        where = station(b if index else a)
        if not train:
            continue
        if index and leg.get("departed"):
            say(f"Train {train} has already left {where}.", f"ट्रेन {train} {where} से निकल चुकी है।")
        elif when:
            if index:
                say(f"Train {train} leaves {where} at {when}.", f"ट्रेन {train} {where} से {when} पर चलेगी।")
            elif leg.get("observed"):
                say(f"Train {train} arrived at {where} at {when}.", f"ट्रेन {train} {where} पर {when} पर पहुँची।")
            else:
                say(f"Train {train} should reach {where} at {when}.", f"ट्रेन {train} {where} पर {when} तक पहुँच सकती है।")
        if leg.get("platform"):
            platform = clean(leg["platform"], 6)
            say(f"Platform {platform}.", f"प्लेटफॉर्म {platform}।")
        delay = leg.get("live_delay_min")
        if number(delay) and delay >= 1:
            say(f"Running {round(delay)} minutes late.", f"{round(delay)} मिनट की देरी है।")

    transfer = data.get("transfer") or {}
    mode = transfer.get("recommended_mode")
    modes = {"cab": ("cab", "कैब"), "metro": ("metro", "मेट्रो"),
             "connecting_train": ("connecting train", "लोकल ट्रेन"), "walk": ("walking", "पैदल")}
    if a and b and a != b:
        say(f"Change stations from {station(a)} to {station(b)}.",
            f"{station(a)} से {station(b)} जाना होगा।")
    options = [o for o in (transfer.get("options") or []) if o.get("available") and o.get("mode") in modes]
    if not options and (transfer.get("chosen") or {}).get("mode") in modes:
        options = [transfer["chosen"]]
    for opt in sorted(options, key=lambda o: o["mode"] != mode)[:4]:
        label = modes[opt["mode"]][int(hindi)]
        if opt["mode"] == mode:
            say(f"Recommended option, {label}.", f"बेहतर विकल्प है {label}।")
        else:
            say(f"Another option is {label}.", f"दूसरा विकल्प है {label}।")
        if opt.get("train_no"):
            train = " ".join(clean(opt["train_no"], 5))
            departure = clock(opt.get("departure"))
            say(f"Train {train}, {departure}.", f"ट्रेन {train}, {departure}।")
        if number(opt.get("expected_transfer_min")):
            mins = round(opt["expected_transfer_min"])
            say(f"About {mins} minutes.", f"लगभग {mins} मिनट।")
        if number(opt.get("probability")) and opt["mode"] != mode:
            p = round(opt["probability"] * 100)
            say(f"A {p} percent chance.", f"{p} प्रतिशत संभावना।")
    if not options and number(data.get("walk_min")):
        mins = round(data["walk_min"])
        say(f"Allow {mins} minutes to transfer.", f"ट्रेन बदलने के लिए {mins} मिनट रखें।")
    if number(data.get("confidence")):
        conf = round(data["confidence"] * 100)
        say(f"Prediction confidence is {conf} percent.", f"अनुमान का भरोसा {conf} प्रतिशत है।")
    if data.get("warnings"):
        say("Check the warnings on screen before travelling.", "यात्रा से पहले स्क्रीन पर चेतावनी देखें।")
    backups = [x for x in (data.get("fallbacks") or []) + (data.get("arr_backups") or [])
               if number(x.get("probability")) and x["probability"] >= 0.4]
    if backups:
        say("Backup trains. Check seat availability.", "वैकल्पिक ट्रेनें। सीट उपलब्धता जाँचें।")
        for item in backups[:3]:
            train = " ".join(clean(item.get("train_no"), 5))
            name = clean(item.get("name"))
            where = station(item.get("from"))
            when = clock(item.get("departure"))
            say(f"{train} {name}, from {where}, {when}.", f"{train} {name}, {where} से {when} पर।")
        if len(backups) > 3:
            say("More trains are listed on screen.", "और ट्रेनें स्क्रीन पर देखें।")
    elif data.get("verdict") in ("MISSED", "AT_RISK"):
        say("No backup train is listed.", "कोई वैकल्पिक ट्रेन सूची में नहीं है।")
    say("Alert Me marks this result on this page only. It does not send notifications. Tap Re-check for updates.",
        "अलर्ट मी सिर्फ इस पेज पर नतीजे को चिह्नित करता है। सूचना नहीं भेजी जाएगी। ताज़ा जानकारी के लिए रीचेक दबाएँ।")
    return " ".join(lines)
