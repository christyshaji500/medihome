# 1. Overview

## What it is

Medihome is a hospital management system for small and mid-sized hospitals and clinics in India. It replaces paper OP slips, handwritten prescriptions, pharmacy registers and phone calls between departments with one shared system. Each team works in its own workspace.

A patient's visit moves through the hospital like this:

1. **Reception** registers the patient (or confirms an online request) and books a free slot in the doctor's OP timings. The patient gets a token number.
2. The **TV display** in the waiting hall shows "Now serving" for each doctor, live.
3. The **doctor** calls the token, writes the diagnosis and prescription (with an automatic drug-interaction and allergy check), orders lab tests from the hospital's price list, or admits the patient to a bed.
4. The **lab** collects the sample, fills in the report template, and publishes it. The doctor and patient are notified, and a signed PDF is ready.
5. The **pharmacy** dispenses from stock, earliest-expiry batch first, and prints a signed bill.
6. **Billing** collects all charges (consultation, lab, ward stay, pharmacy, home care) as invoices automatically. The patient can pay online by UPI or card, or at the counter, and insurance claims are tracked to settlement.
7. **Inpatients** get a bed. Nurses chart vitals, doctors add round notes, and discharge produces a summary (AI-drafted, doctor-approved) and the final bill.
8. After discharge, the patient may need **home care**. A coordinator assigns a caregiver. The caregiver checks in at the patient's home with a selfie and GPS, ticks off tasks and logs vitals, and the family follows every visit from the patient portal.

## Who uses it

| Workspace | Person | Main jobs |
| --- | --- | --- |
| Administration | Hospital admin | Departments, doctors and timings, staff, permissions, wards, lab prices, invoices, claims, audit log, dashboards |
| Doctor | Consultant | Today's queue, consultations, prescriptions, lab orders, inpatients and discharge, video consultations, own OP timings, leave |
| Reception | Front office | Patient registration, appointments and check-in, online requests, billing counter, admissions, insurance claims, messages |
| Laboratory | Lab technician | Worklist, sample collection, reports from templates, report PDFs |
| Pharmacy | Pharmacist | Dispensing and bills, inventory with batches, expiry, suppliers, purchase orders, stock requests |
| Nursing | Ward nurse | Live bed map, vitals charting, nursing notes, bed transfers |
| Home care | Care coordinator | Live board of caregiver shifts, assignments, caregivers, packages, incidents, care invoices |
| Caregiver | Home nurse / attendant | Mobile app: shifts, selfie + GPS check-in/out, task checklist, vitals, medicines, incidents |
| Patient | Patient or family | Book visits with real slots, video consultations, prescriptions, reports with plain-language explanations, bills and online payment, files, home-care updates, health assistant |
| Platform | Software owner | Create and suspend hospitals (tenants) on one installation |

## Scope decisions

- **Everything is free to run.** Anything that costs money (SMS, WhatsApp, live payments, paid AI, AWS face recognition) is either replaced by a free equivalent or kept optional. See [14-excluded-and-future.md](14-excluded-and-future.md).
- **Indian context**: ₹ and GST, Indian phone formats, ABHA health IDs, the 108 emergency number, Tele-MANAS, and English, Malayalam and Hindi in the patient-facing screens.
- **The original API specification is honoured.** Every v1 endpoint such as `POST /api/op/addPatient` or `GET /api/pharmacy/getPrecription` still works exactly as the spec described. New features use new endpoints beside them.
