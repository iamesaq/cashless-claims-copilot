# Agentic System Architecture
**Project:** AI Cashless Claims, Discharge & Claim-Status Copilot  

---

## 1. High-Level Multi-Agent Architecture

Instead of a single monolithic prompt, the system uses a **Stateful Multi-Agent Graph (LangGraph)** where specialized agents execute in parallel where independent, share a typed `ClaimState`, and hand off to a **Human-in-the-Loop (HITL)** reviewer when confidence is below threshold or anomalies are detected.

```
                   +-----------------------------------+
                   |   Document Ingestion & Triage     |
                   |  (PDFs, Scans, Handwritten Rx)    |
                   +-----------------+-----------------+
                                     |
                                     v
                   +-----------------------------------+
                   |  1. Extraction & Vision Agent     |
                   |  - Digital PDF (PyMuPDF/pdfplumb) |
                   |  - Handwritten/Scan (Vision LLM)  |
                   |  - Outputs structured ClaimJSON   |
                   +-----------------+-----------------+
                                     |
                                     v
                   +-----------------------------------+
                   |  2. Completeness & Consistency    |
                   |  - Mandatory doc checklist        |
                   |  - Cross-doc name/date matching   |
                   +--------+--------+--------+--------+
                            |        |        |
         +------------------+        |        +------------------+
         |                           |                           |
         v                           v                           v
+------------------+      +--------------------+      +--------------------+
| 3. Policy RAG &  |      | 4. Clinical & LOS  |      | 5. Billing Audit   |
| Coverage Agent   |      | Necessity Agent    |      | & Fraud Agent      |
| - Waiting period |      | - ICD/Procedure    |      | - Duplicate items  |
| - Sub-limits     |      | - Guideline LOS    |      | - Non-payables     |
| - Exclusions     |      | - Complication     |      | - Rate inflation   |
| - Clause cites   |      |   justification    |      | - Math verification|
+--------+---------+      +---------+----------+      +---------+----------+
         |                          |                           |
         +--------------------------+---------------------------+
                                    |
                                    v
                   +-----------------------------------+
                   | 6. Decision, Confidence & Routing |
                   | - Weighted confidence score       |
                   | - Calculates Payable vs Owed      |
                   | - Assigns Owner & Delay Reason    |
                   +-----------------+-----------------+
                                     |
              +----------------------+----------------------+
              |                                             |
              v                                             v
+---------------------------+                 +---------------------------+
| 7a. Patient Plain-Lang    |                 | 7b. HITL Reviewer Copilot |
| & Multilingual Voice      |                 | - Approve / Query / Reject|
| - Jargon-free summary     |                 | - Immutable Audit Trail   |
+---------------------------+                 +---------------------------+
```

---

## 2. Shared Agent State (`ClaimState`)

```python
class ClaimState(TypedDict):
    claim_id: str
    claim_type: Literal["PRE_AUTH", "DISCHARGE"]
    raw_documents: list[dict]          # Paths + MIME types
    extracted_data: dict               # Normalized patient, policy, clinical, bill items
    completeness_report: dict          # Missing docs, cross-doc mismatches
    coverage_findings: list[dict]      # Clause citations, sub-limits, co-pay, exclusions
    clinical_findings: list[dict]      # LOS check, medical necessity justification
    billing_findings: list[dict]       # Duplicates, non-payables, inflated charges
    financial_summary: dict            # Claimed, Non-Payable, Co-pay, Expected Approved
    overall_confidence: float          # 0.0 - 1.0
    routing_decision: str              # NEEDS_HOSPITAL_DOCS | READY_FOR_FAST_TRACK | IN_REVIEWER_QUEUE
    current_owner: str                 # HOSPITAL | AI_COPILOT | INSURER_REVIEWER | PATIENT
    pending_action: str
    delay_reason: Optional[str]
    patient_summary: str
    audit_events: list[dict]
```

---

## 3. Agent Responsibilities & Tools

### Agent 1: Document Extraction & Vision Agent
- **Input:** Raw PDFs, PNG/JPG scans, or structured JSON.
- **Logic:**
  1. Checks if PDF has selectable text (`PyMuPDF`). If text density < threshold (scanned PDF) or file is an image, routes to **Vision LLM** (Gemini 2.5 Flash / Llama 4 Scout Vision).
  2. Extracts into strict Pydantic schemas: `PatientInfo`, `PolicyInfo`, `AdmissionDetails`, `DiagnosisAndProcedure`, and `BillLineItems[]`.
  3. Tags each extracted field with `source_doc` and `extraction_confidence`.

### Agent 2: Completeness & Cross-Document Consistency Agent
- **Input:** `extracted_data` + `claim_type`.
- **Logic:**
  - **Pre-Auth Checklist:** Policy Copy, Pre-Auth Form (signed), Doctor's Advice for Admission, Initial Investigation Reports, Photo ID.
  - **Discharge Checklist:** All Pre-Auth docs + Final Discharge Summary (with clinical course), Itemized Hospital Bill, Payment Receipts, Pharmacy/Implant Invoices (with sticker/batch if applicable).
  - **Cross-Doc Consistency:** Verifies Patient Name, Age, Admission Date, and Diagnosis match across Discharge Summary, Bill, and Policy.

### Agent 3: Policy Coverage & Clause Citation Agent (RAG + Deterministic Rules)
- **Input:** `extracted_data`, `policy_id`.
- **Pipeline:**
  1. Queries **ChromaDB** for top-k clauses matching the diagnosis, procedure, room category, and policy inception date.
  2. Evaluates deterministic rules in Python:
     - **Initial Waiting Period:** `admission_date - policy_start_date < 30 days` (unless accidental).
     - **Specific Disease Waiting Period:** 24 months (e.g., Cataract, Hernia, Knee Replacement, Gallstones).
     - **Room Rent Sub-limit:** e.g., 1% or 2% of Sum Insured per day; if exceeded, flags **proportionate deduction** on associated medical charges!
     - **Co-pay:** Senior citizen or plan-specific percentage (e.g., 5% or 10%).
  3. **Output:** Structured findings with **exact Clause Number** (e.g., `Section 4.1.b`) and **verbatim quote**.

### Agent 4: Clinical Necessity & Length-of-Stay (LOS) Agent
- **Input:** Diagnosis/ICD-10, Procedure, Actual LOS (`discharge_date - admission_date`), Clinical Course text.
- **Logic:**
  1. Looks up expected LOS range in the **Clinical Guideline Table** (e.g., `Laparoscopic Appendectomy: 1–2 days`).
  2. If `actual_los > max_guideline_los`, the LLM reads the `clinical_course` in the discharge summary to check for documented complications (e.g., *perforation, sepsis, post-op fever, ICU observation*).
  3. If justified -> `INFO` finding with clinical quote. If unjustified -> `WARNING` finding flagging excess bed/nursing days.

### Agent 5: Billing Audit & Fraud Detection Agent
- **Input:** `BillLineItems[]`, `DischargeSummary`, `StandardTariff`.
- **Logic (Hybrid Python + LLM):**
  1. **Math Audit (Python):** `sum(line_items) == bill_total`.
  2. **Duplicate Detection (Python):** Same item description + same date + same amount -> `CRITICAL` flag.
  3. **Non-Payable Consumables (IRDAI List I–IV):** Checks against standard non-medical items (gloves, cotton, thermometer, admission kit, diaper, attendant charges).
  4. **Rate Inflation:** Compares unit prices against standard tariff/CGHS/PM-JAY benchmarks (e.g., > 2x benchmark).
  5. **Clinical-Bill Mismatch:** e.g., ICU charges billed when discharge summary states "Managed in general ward; no ICU stay."

### Agent 6: Decision, Financial Calculator & Journey Tracker
- Aggregates all deductions (`non_payable + sub_limit_deduction + copay`).
- Computes `overall_confidence`.
- Updates the **Claim Lifecycle State Machine** (`current_owner`, `pending_action`, `delay_reason`).

### Agent 7: Patient Plain-Language & Voice Agent
- Converts technical findings into a 3-part empathetic summary:
  1. **Where your claim is right now** (Owner & ETA).
  2. **Money breakdown** (Total Bill vs. Estimated Covered vs. Out-of-Pocket & why).
  3. **What you need to do** (if anything).

---

## 4. Claim Lifecycle State Machine (Owner & Delay Tracking)

| State | `current_owner` | `pending_action` | Typical `delay_reason` |
| :--- | :--- | :--- | :--- |
| `UPLOADED` | `AI_COPILOT` | Running document extraction & audit | Processing (~15s) |
| `NEEDS_HOSPITAL_DOCS` | `HOSPITAL` | Upload missing/corrected documents | Missing Discharge Summary / Unsigned Pre-Auth |
| `READY_FOR_FAST_TRACK` | `INSURER_REVIEWER` | 1-click final approval | High-confidence clean claim awaiting sign-off |
| `IN_REVIEWER_QUEUE` | `INSURER_REVIEWER` | Inspect flagged anomalies & decide | Billing anomaly / LOS excess / Clause ambiguity |
| `QUERIED` | `HOSPITAL` | Respond to insurer query | Insurer requested justification for 6-day LOS |
| `PATIENT_ACTION_NEEDED` | `PATIENT` | Submit KYC / Pay non-payable deposit | Non-medical consumables or co-pay balance |
| `APPROVED` | `COMPLETED` | Cashless authorization issued | None — Settled |
| `REJECTED` | `COMPLETED` | Claim declined with cited clause | Policy exclusion / Waiting period not met |
