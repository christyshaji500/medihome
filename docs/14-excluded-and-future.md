# 14. Excluded items (❌) and future work

You asked for everything in phases 1–4 **except** the items marked ❌, which cost money or need paid accounts, and to keep everything else free. This page lists each excluded item, what Medihome does instead, and exactly how to switch on the real thing later.

## The ❌ list

| ❌ Excluded | Why | What Medihome does instead (free) | How to upgrade later |
| --- | --- | --- | --- |
| **Real SMS to Indian phone numbers** | Every SMS costs money, and Indian SMS needs TRAI **DLT** registration of the sender ID and templates | Notifications go **in-app** (bell + live updates) and by **email**. Reception's "SMS" option records the message as **simulated**, visible in message history, so the workflow is complete. | Add a provider adapter (MSG91, Twilio, Gupshup) in notification-service where messages with channel `sms` are created, and add the provider keys to `.env`. Event subscriptions stay the same. |
| **Real WhatsApp messages** | The WhatsApp Business API charges per conversation and needs Meta business verification | Same as SMS: recorded as simulated | Same adapter approach with the WhatsApp Cloud API or a BSP (Gupshup, Interakt) |
| **Live Razorpay payments** | Needs a KYC-verified business account and charges per transaction | **Razorpay test mode** with free test keys (test cards and test UPI `success@razorpay`) using the full real flow: order → checkout → signature verification → webhook. Without keys, a clearly labelled **demo payment**. | Complete Razorpay KYC and replace the `rzp_test_` keys with `rzp_live_` keys. No code change. |
| **Paid AI API as a requirement** | OpenAI and Anthropic APIs cost money per request | The **rules engine** (free, offline, deterministic, unit-tested) powers triage, interaction checks, report explanations and discharge drafts. **Ollama** (free, local model) is one setting away. | Set `AI_PROVIDER=openai` or `anthropic` with an API key. Paid models only phrase answers more naturally; the safety rules still run first. |
| **AWS Rekognition** (cloud face recognition) | Paid per image and needs an AWS account | **face-api.js** runs on the caregiver's phone and the server compares 128-number face codes. Also more private. | Optional: add a Rekognition `CompareFaces` call in caregiver-service's check-in as a second opinion. The selfie is already stored. |
| **Anything beyond free GitHub Actions minutes on a private repo** | Private repos get 2,000 free minutes/month | The pipeline is tuned to save minutes (docs changes skipped, superseded runs cancelled, one shared image build, e2e on the same runner). **Making the repo public gives unlimited free minutes.** | Keep the repo public, or buy minutes, or add a free self-hosted runner. |

## Free alternatives used throughout

| Need | Free choice |
| --- | --- |
| Email in development | Mailpit (catches all mail) |
| Email in production | Resend free tier (3,000/month) via SMTP; any SMTP works |
| Video calls | Jitsi Meet (meet.jit.si, or self-host) |
| Maps and geocoding | OpenStreetMap / Nominatim |
| File storage | MinIO (self-hosted, S3-compatible) |
| Health ID | ABDM **sandbox** (free registration) or mock mode |
| Container registry | GitHub Container Registry |
| Monitoring | Prometheus, Grafana, Jaeger |
| Database hosting (later) | MongoDB Atlas M0 |

## Ideas for future versions

- **Mobile apps:** wrap the caregiver PWA with Capacitor for the Play Store and add background geofence alerts.
- **SMS and WhatsApp reminders** through a DLT-registered provider (appointment reminders, report-ready, payment links).
- **Pharmacy:** barcode scanning for batches; GST e-invoicing (IRN) integration.
- **Insurance:** NHCX (National Health Claims Exchange) integration for cashless claims.
- **ABDM:** full health-record sharing (HIP/HIU flows) beyond ABHA linking.
- **Reports:** monthly revenue, department performance and doctor utilisation exports (Excel/PDF).
- **Appointments:** patient self-booking with instant confirmation (today reception confirms), and waitlists.
- **Kubernetes:** the images are ready; add Helm charts and horizontal autoscaling for notification-service.
- **Offline-first caregiver app:** queue logs when there is no signal and sync later.
