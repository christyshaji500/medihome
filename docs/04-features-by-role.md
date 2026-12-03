# 4. Features by role

Each workspace has its own colour band (the "wristband" at the top of the sidebar), so you can always see which workspace you are in. Sensitive actions are controlled by permissions (see [07-security.md](07-security.md)). The admin can change who may do what under **Roles & permissions**.

All staff can turn on **two-factor authentication** and change their password under **Security**. Everyone gets a **notification bell** with live updates, and the patient-facing screens can be switched between **English, മലയാളം and हिन्दी**.

---

## Administration (admin)

| Screen | What you can do |
| --- | --- |
| Overview | Appointments today, patients, doctors, pharmacy sales, **payments collected today by mode**, **outstanding dues and open claims**, **bed occupancy**, **home-care shifts done today and open incidents**, plus 7-day charts and pending leave |
| Departments | Add and remove departments |
| Doctors & timings | Add doctors (their login is created automatically), block or unblock them, and **edit weekly OP timings** (blocks per weekday, slot length, room). Patients can only book inside these timings. |
| Patients | Search and delete patient records (needs `patients.delete`) |
| Leave requests | Approve or decline doctors' leave. Approved leave blocks those days' slots automatically. |
| Invoices & payments | Every invoice in the hospital, filtered by due, paid or type. Collect payment, give a discount (`billing.discount`), void (`billing.void`), refund (`billing.refund`), download the PDF, or create a manual invoice. |
| Insurance claims | Create claims against invoices, move them through pre-auth → submitted → query → approved → settled. Settlement posts an insurance payment to the invoice. |
| Pharmacy bills | All pharmacy bills (the original spec endpoint) |
| Wards & beds | Add wards with N beds, a daily room rate and a nursing rate. The live bed map lets you set beds to cleaning, maintenance or reserved. |
| Lab tests & prices | The lab catalogue: price, sample type, turnaround time, and **report parameters with units and normal ranges**. Doctors order from it, billing uses the price, and the lab uses the parameters as its report template. |
| Medicines | Read-only inventory view |
| Staff accounts | Create reception, lab, pharmacy, nurse and coordinator accounts; block them (`staff.manage`) |
| Roles & permissions | A grid of roles × sensitive actions. Changes take effect at the next login or token renewal (within 15 minutes). |
| Audit log | Every change made through the system and every security event (sign-ins, failed sign-ins, 2FA changes, stolen-session detection), searchable, kept for a year (`audit.view`) |

## Doctor

| Screen | What you can do |
| --- | --- |
| Today's queue | The current token in a big LED-style display. Call the next token, complete or mark no-show. Video consultations show a **Join** button. The list updates live when reception books or checks someone in. |
| Consultation (opens from the queue) | Patient summary with allergies. **Prescribe** with a medicine picker from live stock; **"Check interactions & allergies"** runs automatically before saving and warns about, for example, warfarin + aspirin or amoxicillin with a penicillin allergy, recording the warning on the prescription if you prescribe anyway. **Order lab tests** from the priced catalogue. **History**. **Files** (patient-uploaded scans and reports). **Admit** to a bed. Refer to another department. |
| Inpatients | Your admitted patients. Open one for the **vitals trend** (small charts with normal ranges), **round notes**, transfers, and **discharge**, with an **AI discharge-summary draft** built from the admission record that you review and edit before approving. A discharge-summary PDF follows. |
| My patients, Prescriptions, Lab orders | History lists |
| My OP timings | Edit your own weekly schedule |
| Leave | Apply for leave and see its status |
| Video consultation | A Jitsi Meet room embedded in the page. Room names are long and random per appointment. |

## Reception (op)

| Screen | What you can do |
| --- | --- |
| Appointments | Today's OP list across doctors. **Book** with a real **slot picker** (free times from the doctor's timings, minus bookings and leave), choose in-person or **video**, mark **Arrived** (check-in), cancel. Open the **TV display** for the waiting hall. |
| Patients | Register and edit patients, optionally creating a portal login, and link an **ABHA** health ID |
| Billing counter | Collect payments (cash, card, UPI), give discounts, print receipts. Invoices are created automatically for consultations, lab tests, discharges and home care. |
| Admissions & beds | Live bed map and inpatient list. Admit to a free bed, transfer between beds. |
| Online requests | Requests patients sent from the portal. Schedule them (the preferred slot and visit type are pre-filled) or reject them. |
| Insurance claims | Same as admin (needs `claims.manage`) |
| Doctors | Directory |
| Messages | Send an **email** (real, via SMTP/Mailpit) or a **simulated SMS/WhatsApp** (recorded, not sent; see [14](14-excluded-and-future.md)). Message history. |

## Laboratory

| Screen | What you can do |
| --- | --- |
| Test worklist | Counters by stage. Mark sample collected, then processing. **Enter report** pre-fills the parameter rows from the admin's lab catalogue (with units and ranges); you enter values and flags and publish. The doctor and patient are notified, and a signed **report PDF** is available. The list updates live when doctors order tests. |

## Pharmacy

| Screen | What you can do |
| --- | --- |
| Prescriptions | Pending prescriptions. Dispense: the bill is generated from live stock, **taking the earliest-expiring batch first (FEFO)**. Discount needs `pharmacy.discount`. Print a signed **bill PDF**. The bill also appears on the patient's invoices. |
| Inventory | Medicines with stock levels. **Restock** asks for the batch number and expiry date. New medicines with opening stock also need an expiry. |
| Expiry | Batches expiring in 30, 90 or 180 days, with value at risk. **Write off** expired batches so they can never be dispensed. A daily background job warns 60 days ahead. |
| Purchase orders | Create POs to suppliers (fill from the low-stock list in one click), place them, and **receive deliveries** line by line with batch and expiry. Partial deliveries are supported. Needs `pharmacy.purchase`. |
| Suppliers | Distributor details with GSTIN |
| Stock requests, Bills | As in the original spec |

## Nursing (nurse)

| Screen | What you can do |
| --- | --- |
| Nurse station | Live **bed map** by ward (occupied, available, cleaning, maintenance, reserved). Click an occupied bed to open the patient's chart. |
| Inpatients | List of everyone admitted. In the chart, **record vitals** (BP, pulse, temperature, SpO₂, respiratory rate, sugar, pain score) and nursing notes, and transfer beds. The doctor sees the trend immediately. |

## Home-care coordinator

| Screen | What you can do |
| --- | --- |
| Live board | Today's shifts in columns: starting later, **late (not checked in)**, **on duty — needs review** (outside the home's geofence or face mismatch), on duty, completed, missed. Updates live. Click a shift to see **check-in and check-out selfies next to the registered face**, distance from the home, a map link, tasks done and the care log. |
| Assignments | Assign a caregiver to a patient: package, home address with **map coordinates** (find by address via OpenStreetMap or "I'm here"), allowed radius, days and hours (overnight supported), daily **task checklist**, family contact and notes. Shifts for the next two weeks are generated and extended nightly. Pause, resume or end. |
| Caregivers | Add caregivers (creates their app login), skills, languages, pay rate, verification flag, ratings from families, **reset face** |
| Shifts | All shifts by date and status with check-in proof |
| Incidents | Falls, medical issues and more reported by caregivers. Acknowledge, add notes, resolve. High and critical incidents also alert the family. |
| Care packages | Hourly (billed by hours worked), 12-hour and 24-hour shifts (per shift), live-in (per day) |
| Care invoices | One invoice line per completed shift, created automatically |

## Caregiver (mobile web app, installable)

| Screen | What you can do |
| --- | --- |
| My shifts | The current shift with a big **task checklist**, **vitals**, **medicine given** and **notes** tabs, plus **Report an incident**. Upcoming shifts with **Directions** (Google Maps) and a call-family button. **Check in** opens from one hour before the shift. |
| Check-in / check-out | Reads GPS (high accuracy), opens the front camera, detects the face **on the phone** with face-api.js, uploads the selfie, and sends location and face code. The server decides whether the caregiver is at the home and whether the face matches, and tells the caregiver if the coordinator will review it. |
| My face & profile | One-time **face registration** (it checks that exactly one clear face is visible), profile and ratings |

The app can be installed on a phone's home screen (PWA), and the face models are cached for fast check-ins on mobile data.

## Patient

| Screen | What you can do |
| --- | --- |
| My health | Medihome number, allergies, **amount due with Pay now**, next visit with token (or **Join video consultation**), prescriptions with **PDF**, lab reports with **PDF** and **"Explain this report in simple words"**, visit history |
| Book a visit | Department, doctor, date, **free time slots**, and **in-person or video** if the doctor offers it. Reception confirms. Can arrive pre-filled from the health assistant. |
| Bills & payments | All invoices. **Pay online** with Razorpay (test mode: test cards and test UPI), or a clearly marked **demo payment** if no test keys are set. Receipts by email. |
| Home care | Today's visit with the caregiver's **arrival selfie and time**, tasks done, the **vitals trend for the week**, care log, visit history, incidents, and **rate your caregiver** |
| My files | Upload old reports and scans (JPG, PNG, PDF up to 8 MB). Doctors see them in the consultation. |
| Health assistant | Describe symptoms in plain words and get the **department to visit** and urgency, with one-click booking. Red-flag symptoms (chest pain with breathlessness, stroke signs and others) immediately advise calling **108**. It never diagnoses. |
| My details | Personal and medical details; **link an ABHA** health ID |
| Sign-in | Password or a **6-digit code by email** |

## Platform owner

| Screen | What you can do |
| --- | --- |
| Hospitals | Create a hospital or branch (tenant) with its first admin account, see its users and patients, suspend or re-activate it, and open its TV display. New hospitals get default departments, wards, lab tests and care packages automatically. |

## Public pages (no login)

| Page | Purpose |
| --- | --- |
| `/` | Landing page |
| `/display/<hospital-code>` | Waiting-hall TV: "Now serving" and next tokens per doctor, live |
| `/verify/<code>` | Opened by scanning the QR code on any Medihome PDF. Confirms the document is genuine and unchanged (RSA signature check). |
| `/register` | Patient sign-up, with hospital choice when there are several |
