# Business Requirements Document (BRD)
**Project:** AI Cashless Claims, Discharge & Claim-Status Copilot  
**Version:** 1.0  
**Target:** Fully Functional Agentic Web Application  

---

## 1. Executive Summary
Cashless hospitalization is designed to reduce out-of-pocket financial stress during medical emergencies, yet in practice it frequently stalls on manual paperwork. Pre-authorization requests are returned for missing or inconsistent documents, discharge approvals take 4–24+ hours while bills are manually reconciled, and insurance/TPA reviewers are overwhelmed by high volumes of routine or incomplete claims. Meanwhile, insurers must still prevent fraud, inflated billing, and medically unnecessary prolonged stays.

This project delivers an **Agentic AI Claims Copilot** that:
- Ingests structured and unstructured claim documents (policies, bills, discharge summaries, lab reports, handwritten prescriptions).
- Orchestrates specialized AI agents to validate coverage, assess medical necessity & length of stay (LOS), and audit billing anomalies.
- Explains every decision with **exact policy clause citations**, **clinical guideline references**, and **confidence scores**.
- Routes ambiguous or high-risk cases to a **Human-in-the-Loop (HITL) Reviewer**.
- Provides a real-time **Claim Journey Tracker** and **plain-language patient updates** (with optional multilingual voice support).

---

## 2. Problem Statement & Pain Points

| Stakeholder | Current Pain Points |
| :--- | :--- |
| **Patient / Family** | No visibility into why discharge is delayed; receives confusing medical/insurance jargon; cannot tell how much is covered vs. out-of-pocket; anxious waiting in hospital rooms. |
| **Hospital Billing / TPA Desk** | Pre-auth queries bounce back for missing signatures, missing investigation reports, or mismatched ICD codes; manual re-keying of itemized bills; repeated follow-up calls to insurers. |
| **Insurance / TPA Reviewer** | Flooded with clearly valid or clearly incomplete claims; manual cross-checking of 30-page policy PDFs against 10-page itemized bills; risk of missing subtle fraud, duplicate billing, or inflated consumables. |

---

## 3. Business Objectives & Success Metrics (KPIs)

| Objective | Target KPI (Demo & Production) |
| :--- | :--- |
| **Accelerate Pre-Auth & Discharge** | Reduce document completeness & initial audit turnaround from hours to **< 30 seconds** per packet. |
| **Eliminate Preventable Queries** | Catch **100%** of missing mandatory documents and obvious mismatches *before* formal submission. |
| **Auditability & Trust** | **100%** of coverage/exclusion flags backed by an exact policy clause citation and confidence score. |
| **Fraud & Leakage Control** | Detect duplicate line items, non-payable consumables, room-rent sub-limit breaches, and inflated charges. |
| **Stakeholder Transparency** | Real-time display of **Current Owner**, **Pending Action**, and **Delay Reason** for every claim state. |

---

## 4. User Personas

1. **Hospital TPA Coordinator (Pre-Auth & Discharge Desk)**
   - Uploads claim packets (policy, pre-auth form, discharge summary, itemized bill, prescriptions/labs).
   - Wants instant pre-submission completeness check and anomaly warnings so the claim isn't bounced back.
2. **Insurance / TPA Claims Reviewer (HITL)**
   - Reviews AI-triaged queue sorted by urgency/risk/confidence.
   - Inspects AI findings, clause citations, billing discrepancies, and LOS validation; executes **Approve**, **Raise Query**, or **Reject** with logged rationale.
3. **Patient / Caregiver**
   - Views a simplified, jargon-free Claim Status Portal (or uses Multilingual Voice Assistant).
   - Sees exactly who has the file, why it's waiting (if delayed), what is covered vs. owed, and any action required from them.

---

## 5. Functional Requirements

### 5.1 Minimum Scope (Must-Have for Demo)
- **FR-1: Multi-Format Document Ingestion & Extraction**
  - Upload PDFs, images (PNG/JPG), and structured JSON/CSV claim packets.
  - Extract key fields: Patient demographics, Policy ID, Insurer, Sum Insured, Hospital Name & Network Status, Admission/Discharge dates, Diagnosis/ICD-10, Procedure, Itemized Bill line items, Total Claimed Amount.
- **FR-2: Policy Coverage & Clause Citation Engine**
  - Index public health insurance policy wording (PDF) into searchable clauses.
  - Check: Active policy status, waiting periods (initial 30-day, 2-year specific ailment, PED), room rent sub-limits, co-pay, disease-wise sub-limits, permanent exclusions, and network hospital status.
  - Output exact **Section/Clause ID + verbatim quote** for every rule triggered.
- **FR-3: Missing Document & Billing Anomaly Detection**
  - Verify a stage-aware document checklist (`documentPlan` in `lib/claims.ts`). Only documents needed at the current stage block submission:
    - **Pre-Auth:** signed pre-auth form, admission advice, photo ID, investigation reports. For emergency admissions, reports can follow within 24 hours and don't block.
    - **Final Discharge:** signed discharge summary, itemized bill, investigation reports. Pre-auth form, admission advice and photo ID are *on file* when a pre-auth was approved, and required otherwise.
    - **Conditional:** policy copy only when no policy number is given; payment receipts only if the patient paid the hospital; implant or pharmacy invoices only when used.
    - The hospital desk answers short admission questions (emergency? pre-auth approved? patient paid? implant? separate pharmacy bill?) and the checklist updates.
  - Detect billing anomalies: duplicate line items, non-medical/consumable items (gloves, PPE, admission kit if excluded), rate inflation against standard tariff, date-of-service outside admission window, and bill-total vs. line-sum mismatch.
- **FR-4: Confidence Scoring & Agentic Triage Routing**
  - Compute per-check and overall confidence scores (0–100%).
  - Auto-route: High-confidence clean claims -> *Fast-Track Ready*; Missing docs -> *Hospital Action Required*; Ambiguous / Low-confidence / High-anomaly -> *Human Reviewer Queue*.
- **FR-5: Claim Journey Tracker**
  - Visual timeline + status card showing: **Current Owner** (Hospital / Insurer AI / Human Reviewer / Patient), **Pending Action**, **Delay Reason**, and **SLA/Elapsed Time**.
- **FR-6: Reviewer-in-the-Loop Workbench & Audit Trail**
  - Side-by-side view of extracted fields, source document snippets, AI recommendations, and citations.
  - Actions: **Approve (Full/Partial)**, **Raise Query (select missing/ambiguous items)**, **Reject (with cited clause)**.
  - Every AI step and human decision recorded in an immutable **Audit Trail** with timestamps and actor IDs.
- **FR-7: Plain-Language Patient View**
  - Translates reviewer/AI output into simple, empathetic language: *"Your claim is with the Insurer Reviewer. ₹1,42,000 of ₹1,55,000 is expected to be covered. ₹13,000 is non-payable consumables."*

### 5.2 Bonus Scope (High-Impact Differentiators)
- **FR-8: Clinical Necessity & Length-of-Stay (LOS) Validation**
  - Compare actual LOS against a clinical guideline table (e.g., Normal Delivery: 2–3 days, Laparoscopic Cholecystectomy: 1–2 days, Dengue w/o complications: 3–4 days).
  - Flag excess days unless justified by documented complications (e.g., ICU transfer, secondary infection) in the discharge summary.
- **FR-9: Vision Agent for Handwritten Prescriptions & Scanned Bills**
  - Use a multimodal Vision LLM (e.g., Gemini Flash Vision / Llama Vision) to transcribe handwritten doctor notes/prescriptions and skewed/stamped hospital bills.
- **FR-10: Multilingual Voice Agent for Claim-Status Queries**
  - Allow patients to ask *"Mera claim kahan atka hai?"* or *"Why is my discharge delayed?"* via voice (STT -> Claim Context LLM -> TTS) in English, Hindi, or regional languages.

---

## 6. Out of Scope (for Hackathon / v1.0)
- Live integration with proprietary insurer core systems (e.g., NHCX / IIB production APIs) — simulated via realistic adapters & synthetic packets.
- Real payment gateway / NEFT settlement execution.
- HIPAA/DPDP production KMS key-rotation (though PII masking & consent principles are designed into the schema).

---

## 7. Compliance & Ethical Guardrails
- **No Autonomous Final Rejection:** AI can recommend rejection or flag anomalies, but **only a human reviewer** can finalize a rejection or partial deduction.
- **Explainability Mandate:** No black-box scores—every flag must link to a clause, guideline row, or bill line item.
- **Data Privacy:** Synthetic patient data only for demo; PII redaction option in logs.
