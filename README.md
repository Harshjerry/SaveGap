# SaveGap — Live Fog & Connection Risk Guard for Indian Trains
<img width="1878" height="876" alt="image" src="https://github.com/user-attachments/assets/adceb659-f51c-4bf8-869d-01924d8855d7" />

**Video Demo** https://www.youtube.com/watch?v=yxoc2cs_zPk
#
**Live Demo**  https://6b28aab87e74be48380da854--courageous-peony-508f95.netlify.app/

**SaveGap** helps Indian Railways travellers know — *before they run* — whether they'll catch their connecting train. It combines **live delays, past delay history & trends, winter fog visibility, platform walk penalties, and cross-station Cab/Metro routing** inside a serverless **AWS** architecture, complete with bilingual **English/Hindi voice** and **automated email alerts**.

---

## Why SaveGap?
During Indian winters, dense fog routinely turns a "safe" 1-hour transfer buffer into a missed connection — especially when station updates are patchy or your second train departs from a different station (e.g., `DLI → NDLS` or `NZM → NDLS`).

SaveGap predicts catch probability with a **split-normal probabilistic risk engine**, explains *why* a verdict was chosen, ranks **live backup trains**, and monitors your trip automatically so you don't have to keep refreshing.

<img width="1852" height="881" alt="image" src="https://github.com/user-attachments/assets/64ff7f43-6b53-4d64-a4b3-ad5b20071c5b" />

---

## Key Features
- **Live probabilistic scoring** — Uses RailRadar live delays, feed-age confidence curves, delay trend, past-run history, and horizon-aware stale thresholds (`10 min` close → `30 min` far).
- **Fog & weather awareness** — Factors Open-Meteo visibility (`visibility_m` + approach window), suppresses recovery during fog, and applies a `1.45×` road-time multiplier to cabs while keeping **Metro fog-immune**.
- **Platform & cross-station transfers** — Accounts for far-platform walks (e.g., `PF 4 → PF 8 +6m`) and compares **Cab**, **Metro**, and **connecting trains** when stations differ.
- **Bilingual voice (EN / HI)** — Hands-free 6-field input via **Amazon Transcribe** (updating the form live as you speak) and spoken verdicts via **Amazon Polly** (`Aditi`).
- **Automated live alerts** — **EventBridge + DynamoDB + SNS** polls active watches on a proximity & fog-aware cadence (`20m → 10m → 5m → 2m`), sends **one deduplicated email alert** on `MISSED` (or optional `AT_RISK`), and auto-deletes the watch.
- **Share status & backups** — One-click WhatsApp-ready summary copy and live ranked backup trains (skipping departed services).
<img width="1882" height="895" alt="image" src="https://github.com/user-attachments/assets/47acf0f9-2789-4989-bd19-8eb3c09ca12e" />
<img width="1858" height="897" alt="image" src="https://github.com/user-attachments/assets/b9021917-e7ff-4fac-bf91-1723f190c0e1" />

---

## Architecture
<img width="1377" height="732" alt="image" src="https://github.com/user-attachments/assets/910d90f9-68e8-499e-94f8-a41b8f321179" />


### AWS Services Used
| Service | Role |
| :--- | :--- |
| **AWS Lambda** | `savegap-scorer` (risk engine), `savegap-alert-worker` (poller + `/watch` API), Voice `Collect` & `Speak` |
| **Amazon API Gateway (HTTP API v2)** | Routes `/score`, `/watch`, `/watch/refresh`, and voice APIs |
| **Amazon Transcribe** | Speech-to-text for 6-field English & Hindi voice input |
| **Amazon Polly** | Text-to-speech verdict narration (`Aditi`, EN / HI) |
| **Amazon DynamoDB** | Active watch state (`due-watches-index` GSI, atomic `alert_sent` dedupe, TTL cleanup) |
| **Amazon EventBridge** | Scheduled `rate(5 minutes)` trigger polling due watches |
| **Amazon SNS** | Per-user deduplicated email alerts via `FilterPolicy` on `sub_key` |
| **AWS Secrets Manager & IAM** | Scoped API key storage and least-privilege execution roles |
| **Terraform** | Infrastructure as Code for backend resources in `infra/` |

---

## Project Structure

```text
savegap/
├── aws_backend/                  # Risk engine, live scorer, alert engine & CLI wipe utility
│   ├── decision_engine.py        # Split-normal probability model, fog curves & verdict reasons
│   ├── live_score.py             # RailRadar, Open-Meteo & transfer routing pipeline
│   ├── handler.py                # Lambda handler for POST /score
│   ├── alert_engine.py           # DynamoDB/SNS/EventBridge watch engine & /watch routes
│   ├── clear_watches.py          # Guarded admin CLI (ALLOW_WIPE=1 --yes)
│   └── test_alert_engine.py      # Alert engine unit tests
├── transcribe/                   # Bilingual EN/HI voice Lambda handlers & narration
├── infra/                        # Terraform config (main.tf, alerts.tf, variables.tf, outputs.tf)
├── frontend/                     # React + Vite app (Home, CheckStatus, HowItWorks, VoiceControls)
└── test_naive_deterministic_function/
    └── test_engine.py            # Decision engine & pipeline test suite
```

---

## Running Locally

### Frontend
```powershell
cd frontend
npm install
npm run dev          # http://localhost:5173 (includes local SigV4 voice proxy)
npm run build        # Production build -> dist/
```

Configure `frontend/.env`:
```env
VITE_SCORE_URL=https://<api-id>.execute-api.<region>.amazonaws.com/score
```
*(The `/watch` endpoint is derived automatically from `VITE_SCORE_URL`. Voice input/output uses the local Vite middleware `voiceProxy.js` with your AWS CLI credentials.)*

### Deploy Backend Infrastructure (Terraform)
```powershell
cd infra
terraform init
terraform apply
```

### Admin Maintenance — Clear All Watches
```powershell
$env:ALLOW_WIPE="1"
python aws_backend/clear_watches.py --table savegap-watches --region ap-southeast-1 --yes
```
---

*Built for **Winter Hacks (Fog Mode)** — SaveGap: Know before you run.*
#TEAM IAM POSSIBLE
