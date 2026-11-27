# Data, Clinical Guidelines & UX Specification
**Project:** AI Cashless Claims, Discharge & Claim-Status Copilot  

---

## 1. Clinical Length-of-Stay (LOS) & Tariff Guideline Table
Used by the **Clinical Necessity & LOS Agent** and **Billing Audit Agent** as ground-truth benchmarks.

| ICD-10 / Code | Procedure / Condition | Standard LOS (Days) | Max Uncomplicated LOS | Benchmark Package / Tariff (INR) | Acceptable Complication Justifications |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `K80.2` / `51.23` | Laparoscopic Cholecystectomy | 1–2 | 3 | ₹45,000 – ₹65,000 | Bile leak, conversion to open surgery, post-op sepsis, CBD stone |
| `K35.8` / `47.01` | Laparoscopic Appendectomy | 1–2 | 3 | ₹38,000 – ₹55,000 | Perforated appendix, peritonitis, paralytic ileus |
| `O80` / `73.59` | Normal Vaginal Delivery | 2 | 3 | ₹25,000 – ₹40,000 | Post-partum hemorrhage (PPH), maternal fever, neonatal NICU |
| `O82` / `74.1` | Cesarean Section (LSCS) | 3–4 | 5 | ₹45,000 – ₹75,000 | Wound infection, pre-eclampsia, blood transfusion |
| `A90` | Dengue Fever (Uncomplicated) | 3–4 | 5 | ₹20,000 – ₹35,000 | Platelet < 20,000, plasma leakage / DHF, hypotension, ICU monitoring |
| `J18.9` | Community-Acquired Pneumonia | 4–5 | 7 | ₹35,000 – ₹60,000 | Hypoxia (SpO2 < 90%), BiPAP/ventilator, pleural effusion |
| `H25.9` / `13.41` | Cataract Surgery (Phaco + IOL) | 0 (Daycare) | 1 | ₹22,000 – ₹38,000 | Posterior capsular rupture, uncontrolled IOP |
| `M17.1` / `81.54` | Total Knee Replacement (Unilateral) | 4–5 | 7 | ₹1,30,000 – ₹1,85,000 | DVT, severe anemia requiring transfusion, uncontrolled diabetes |
| `I21.9` / `36.06` | PTCA (Single Stent Angioplasty) | 2–3 | 4 | ₹1,20,000 – ₹1,75,000 | Cardiogenic shock, arrhythmia, renal dysfunction |
| `N20.0` / `56.0` | URS + Lithotripsy (Kidney Stone) | 1–2 | 2 | ₹35,000 – ₹55,000 | Urosepsis, DJ stent obstruction |

---

## 2. Billing Anomaly & Non-Payable Rules Catalog

1. **Duplicate Line Item (`CRITICAL`):** Exact match on `(item_name, service_date, unit_price)` within the same bill.
2. **Non-Payable Consumables (`WARNING`):** Matches IRDAI Annexure I List I–IV (e.g., *Hand Gloves, Admission Kit, Thermometer, Face Mask, Cotton Roll, Diaper, Attendant Food, Bio-medical Waste Charge*).
3. **Room Rent Sub-Limit Breach (`CRITICAL`):** Daily room rent > Policy limit (e.g., 2% of Sum Insured/day or ₹5,000/day). Triggers **proportionate deduction** on surgeon, anesthetist, and diagnostic fees (excluding pharmacy/implants).
4. **Rate Inflation (`WARNING`):** Line item unit price > `1.8x` benchmark tariff for the same city/hospital tier.
5. **Date-of-Service Out of Bounds (`CRITICAL`):** Lab/pharmacy/visit billed before `admission_date` or after `discharge_date`.
6. **Clinical-Bill Mismatch (`CRITICAL`):** e.g., ICU bed charged when Discharge Summary states *"Managed in general ward"*, or implant billed without implant sticker/invoice.
7. **Arithmetic Mismatch (`CRITICAL`):** Sum of itemized lines != Declared `bill_total`.

---

## 3. Synthetic Claim Packet Scenarios (15 Test Cases)

| ID | Scenario Name | Claim Type | Expected AI Routing | Key Findings / Citations |
| :--- | :--- | :--- | :--- | :--- |
| `CLM-001` | Clean Laparoscopic Appendectomy | `DISCHARGE` | `READY_FOR_FAST_TRACK` | 96% conf; all docs present; LOS 2d (within 1–2d); ₹48,000 approved. |
| `CLM-002` | Missing Discharge Summary | `DISCHARGE` | `NEEDS_HOSPITAL_DOCS` | Owner: `HOSPITAL`; missing signed Discharge Summary. |
| `CLM-003` | Duplicate Lab & Pharmacy Lines | `DISCHARGE` | `IN_REVIEWER_QUEUE` | Flags duplicate CBC & IV Paracetamol on Day 2 (₹3,400 deducted). |
| `CLM-004` | Non-Payable Consumables Bundled | `DISCHARGE` | `IN_REVIEWER_QUEUE` | Deducts Gloves, PPE, Admission Kit (₹8,200) per IRDAI List I. |
| `CLM-005` | Room Rent Sub-Limit Breach | `DISCHARGE` | `IN_REVIEWER_QUEUE` | Room ₹8,000/day vs ₹5,000/day limit (Clause 3.1.a); 37.5% proportionate deduction. |
| `CLM-006` | 30-Day Initial Waiting Period | `PRE_AUTH` | `IN_REVIEWER_QUEUE` | Policy started 18 days ago; non-accidental fever -> Clause 4.1.a cited. |
| `CLM-007` | 24-Month Specific Ailment (Cataract) | `PRE_AUTH` | `IN_REVIEWER_QUEUE` | Policy age 14 months; Cataract has 24-month wait -> Clause 4.2.b cited. |
| `CLM-008` | Unjustified Extended LOS (Dengue) | `DISCHARGE` | `IN_REVIEWER_QUEUE` | 7 days billed vs 3–4d guideline; no complication in discharge summary. |
| `CLM-009` | Justified Extended LOS (Dengue + DHF) | `DISCHARGE` | `READY_FOR_FAST_TRACK` | 7 days justified by documented platelet drop (14,000) & ICU note. |
| `CLM-010` | Handwritten Prescription Scan | `PRE_AUTH` | `READY_FOR_FAST_TRACK` | Vision agent transcribes handwritten Rx + matches advice for admission. |
| `CLM-011` | Patient Name / Date Mismatch | `DISCHARGE` | `NEEDS_HOSPITAL_DOCS` | Bill says "Ramesh K." (12–15 Nov), Discharge says "Rajesh K." (12–16 Nov). |
| `CLM-012` | ICU Billed Without ICU Stay | `DISCHARGE` | `IN_REVIEWER_QUEUE` | 2 days ICU billed (₹24,000), Discharge Summary says General Ward. |
| `CLM-013` | Non-Network Hospital Cashless | `PRE_AUTH` | `IN_REVIEWER_QUEUE` | Hospital not in network; Clause 2.18 -> suggest Reimbursement or Transfer. |
| `CLM-014` | Cosmetic Exclusion | `PRE_AUTH` | `IN_REVIEWER_QUEUE` | Rhinoplasty without trauma/medical necessity -> Permanent Exclusion Clause 4.4. |
| `CLM-015` | Senior Citizen Co-Pay + Consumables | `DISCHARGE` | `IN_REVIEWER_QUEUE` | 10% Co-pay (Clause 5.1) + ₹4,500 consumables; clear patient breakdown. |

---

## 4. UI / UX Screens & Navigation

The web application features **3 role-based views** accessible from a clean top navigation bar (ideal for switching perspectives live during the demo):

### Screen 1: **Hospital TPA Desk (Upload & Pre-Check)**
- **Left:** Drag-and-drop multi-file uploader + **"Load Sample Claim Packet"** dropdown (`CLM-001` to `CLM-015`).
- **Center:** **Live Agent Execution Stream** (shows each agent running with progress & elapsed ms).
- **Right:** Instant **Pre-Submission Readiness Card** (Missing docs checklist, red/amber billing warnings, and "Submit to Insurer" button).

### Screen 2: **Claims Reviewer Workbench (HITL Copilot)**
- **Left Rail:** Triaged Claim Queue with badges (`Fast-Track`, `High Risk`, `Missing Docs`), Confidence %, and SLA timer.
- **Main Workspace (Split View):**
  - **Claim Journey Banner:** `Current Owner` | `Pending Action` | `Delay Reason` | `Elapsed Time`.
  - **Financial Summary Strip:** Claimed | Non-Payable | Sub-Limit/Co-Pay | **AI Recommended Payable**.
  - **Findings & Citations Tabs:** *Policy Coverage*, *Clinical & LOS*, *Billing Audit*, *Extracted Data*. Every card shows the **Confidence Pill**, **Exact Clause Quote**, and **One-click "Accept/Override"**.
  - **Decision Footer:** `Approve` | `Partial Approve` | `Raise Query` | `Reject` + mandatory rationale + **Audit Trail Drawer**.

### Screen 3: **Patient Claim-Status Portal & Voice Assistant**
- **Visual Stepper:** *Submitted -> AI Verification -> Insurer Review -> Discharge Approved*.
- **Plain-Language Status Card:** Clear 2-sentence explanation of who holds the claim and why.
- **Coverage Breakdown Card:** Donut/bar chart of **Covered by Insurance** vs **Your Out-of-Pocket** with simple bullet points.
- **Multilingual Voice/Chat Copilot (Bonus):** Mic button + language selector (English / Hindi) to ask *"Where is my claim stuck?"* or *"Why do I have to pay ₹8,200?"*.

---

## 5. 3-Minute Hackathon Demo Script
1. **0:00–0:30 (Hospital View):** Load `CLM-002` (Missing Discharge Summary) -> AI catches it in 3 seconds, blocks bounce-back, shows Hospital as Owner.
2. **0:30–1:30 (Reviewer Workbench):** Switch to `CLM-005` / `CLM-003` (Room Rent Sub-limit + Duplicate Line + Extended LOS). Show live agent stream, exact policy clause citation, confidence score, and 1-click Partial Approval -> inspect immutable **Audit Trail**.
3. **1:30–2:15 (Vision & Handwriting Bonus):** Upload a messy handwritten prescription image (`CLM-010`) -> Vision Agent extracts diagnosis & meds accurately.
4. **2:15–3:00 (Patient Portal + Voice Bonus):** Switch to Patient View -> show plain-language breakdown -> click Mic and ask in Hindi/English *"Mera discharge kab hoga aur kitna paisa dena hai?"* -> Voice Agent responds clearly.
