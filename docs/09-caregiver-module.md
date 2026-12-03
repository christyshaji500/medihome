# 9. Home-care (caregiver) module

## The business problem

Hospitals in Kerala and across India increasingly send trained home nurses and attendants to patients' homes after discharge, for elderly care, palliative care and post-surgery recovery. Two problems come up again and again:

1. **Did the caregiver actually go, on time, and was it the right person?** Families pay by the shift or the hour and worry about substitutes and no-shows.
2. **What happened during the visit?** Families living elsewhere (often abroad) want to see that medicines were given and vitals were checked.

Medihome solves both with **proof-of-presence attendance** (selfie + GPS + face match) and a **live family view**.

## Actors

| Who | Workspace | Does |
| --- | --- | --- |
| Care coordinator | Home care | Hires caregivers, defines packages, creates assignments, watches the live board, handles incidents |
| Caregiver | Caregiver app (phone) | Registers face once, checks in and out with selfie + GPS, completes tasks, logs vitals and medicines, reports incidents |
| Patient / family | Patient portal → Home care | Sees arrival selfie and time, tasks, vitals trend, care log; rates the caregiver |
| Billing | automatic | One invoice line per completed shift |

## Flow

```
Coordinator: package + caregiver + patient + home location + days/hours + tasks  →  Assignment
                                                                         │
                                       generateShifts(): next 14 days of Shift documents
                                                                         │
Caregiver opens app ─► "Check in" (from 1 h before start)                │
   1. GPS fix (high accuracy)                                            │
   2. Front camera selfie                                                │
   3. face-api.js on the phone → 128-number face descriptor              │
   4. upload selfie (document-service / MinIO)                           │
   5. POST /care/me/shifts/:id/check-in { lat, lng, accuracy, selfieFileId, descriptor }
                                                                         ▼
caregiver-service (server decides):
   • distance from home  (haversine)  ≤ radius + min(accuracy, 100 m) → withinFence
   • face distance to the registered descriptor ≤ 0.5                → faceMatched
   • server clock is the official time; late if > 15 min after start
   → Shift.status = checked-in, event caregiver.shift.checked-in
                                                                         ▼
Family: "Bindu Varghese has arrived · 7:52 am · checked in at your home" (+ selfie)
Coordinator board: On duty / Needs review (outside fence or face mismatch)
                                                                         ▼
During the shift: tasks ticked, vitals / medicine / notes logged → family view updates live
                                                                         ▼
Check-out (same proof) → hours = check-out − check-in (rounded to 15 min)
   → event caregiver.shift.completed → billing adds: hourly = rate × hours; shift/day = flat rate
```

A background job every 5 minutes marks shifts **late** (no check-in 15 minutes after start) and **missed** (none after 2 hours) and alerts the coordinator (and the family for missed visits).

## Design decisions (and why)

| Decision | Reason |
| --- | --- |
| **Face detection runs on the phone** (face-api.js, models served by our own frontend) | Free (AWS Rekognition was ❌), works with any browser, and only a 128-number descriptor plus one selfie are sent. No third-party face service ever sees anyone's face. |
| **The server compares faces**, not the phone | A modified app could claim "match: true". The server keeps the registered descriptor (never sent back to the phone, `select: false`) and computes the distance itself. |
| **Threshold 0.5** (face-api.js suggests 0.6) | Stricter to reduce wrong matches, and configurable with `FACE_MATCH_THRESHOLD` |
| **GPS accuracy adds tolerance, capped at 100 m** | Indoor GPS is often ±30–80 m, so honest caregivers shouldn't fail. The cap stops a fake "±5 km accuracy" from passing. |
| **Flag, don't block** (default) | Rural GPS and poor light are real. Mismatches go to the coordinator's "Needs review" column with both photos side by side. Set `CARE_BLOCK_OUTSIDE_FENCE=true` or `CARE_BLOCK_FACE_MISMATCH=true` to refuse such check-ins instead. |
| **Server time, not phone time** | A phone's clock can be changed |
| **Selfie always stored** even when face-api.js fails to load | There is still human-reviewable evidence. The face check is then "not checked" rather than "failed". |
| **Face registered once, reset only by the coordinator** | Stops a caregiver re-registering someone else's face |
| **Location read only at check-in and check-out** | Privacy: no continuous tracking. The app says this on screen. |
| **Signed, expiring URLs** for selfies | Photos are only visible to authorised screens, and links expire |
| **PWA** with cached models | Installs like an app, and check-in is fast on mobile data after the first load |

## Billing rules

| Package unit | Example | Charge per completed shift |
| --- | --- | --- |
| `hour` | Hourly nursing visit, ₹350/hour | rate × hours actually worked (from check-in to check-out, rounded to 0.25 h) |
| `shift` | Day care (12 hours) ₹1,400; round-the-clock (24 hours) ₹2,400 | flat rate per shift |
| `day` | Live-in caregiver, ₹1,800/day | flat rate per day |

The pure functions for distance, fence, face match, hours and charges are in `caregiver-service/src/geo.js` and covered by `tests/unit/geo.test.js`.

## Try it

1. Log in as **coordinator@medihome.in / password** to see the live board with today's shifts.
2. Log in as **lakshmi@medihome.in / password** (patient) and open **Home care** for the family view.
3. Log in as **bindu@medihome.in / password** (caregiver) on a phone or with the browser's device toolbar. Camera and GPS need `https://` or `localhost`. To test from a real phone, expose your laptop with a free tunnel (for example `cloudflared tunnel --url http://localhost:3000`).
4. To try check-in during the demo, use **Directions** or create a new assignment with **"I'm here"** so the home location is where you are.
