# Technical Requirements Document (TRD)
**Project:** AI Cashless Claims, Discharge & Claim-Status Copilot  
**Version:** 1.0  

---

## 1. Recommended Tech Stack (Fast, Free-Tier Friendly, Agentic)

| Layer | Technology Choice | Rationale |
| :--- | :--- | :--- |
| **Frontend** | **Next.js 15 (App Router) + TypeScript + Tailwind CSS + shadcn/ui** | Rapid UI development, clean dashboards for Reviewer, Hospital, and Patient portals, built-in API routes if needed, free Vercel hosting. |
| **Backend / Agent Orchestrator** | **Python 3.11+ with FastAPI + LangGraph** | Industry-standard for agentic workflows, stateful multi-agent graphs, async I/O, easy PDF/OCR/vector integration. |
| **Primary LLM & Vision** | **Google Gemini 2.5 Flash (AI Studio Free Tier)** + **Groq (Llama 3.3 70B / Llama 4 Scout Vision Free Tier)** | Gemini 2.5 Flash excels at native PDF/image multimodal extraction + structured JSON; Groq provides ultra-fast (<1s) reasoning for agentic checks. |
| **Vector Store (Policy RAG)** | **ChromaDB (local/embedded)** or **Qdrant Cloud Free Tier** | Zero-cost semantic + metadata search over chunked policy clauses with exact section/page citations. |
| **Database** | **SQLite (local dev) / PostgreSQL (Supabase or Neon Free Tier)** | Relational storage for claims, line items, audit logs, and state transitions. |
| **OCR Fallback** | **PyMuPDF (`fitz`) + `pdfplumber` + Tesseract / Vision LLM** | Fast text extraction for digital PDFs; Vision LLM for handwritten prescriptions & scanned bills. |
| **Voice (Bonus)** | **Web Speech API (Browser) / Groq Whisper (`whisper-large-v3-turbo`) + Edge-TTS / Browser `speechSynthesis`** | 100% free multilingual speech-to-text and text-to-speech with zero paid API keys. |

---

## 2. Non-Functional Requirements (NFRs)

- **Performance:**
  - Full multi-agent claim evaluation (extraction -> policy -> clinical -> billing -> status) must complete in **< 20 seconds** for a standard 5–10 page packet.
  - Streaming agent progress via **Server-Sent Events (SSE)** or **WebSockets** so the UI shows live agent activity (*"Extracting bill items..." -> "Checking Clause 4.2..."*).
- **Reliability & Determinism:**
  - All LLM outputs must use **Structured Outputs (JSON Schema / Pydantic)** to prevent parsing failures.
  - Deterministic math (summing line items, calculating co-pay/sub-limits, checking dates) must be executed in **Python code**, never left to LLM arithmetic.
- **Auditability:**
  - Every state change, agent decision, confidence score, and human action must be persisted in an append-only `audit_logs` table.
- **Security:**
  - CORS restricted to frontend origin; file upload size limits (max 20MB/file); MIME-type validation (PDF, PNG, JPG, JSON).

---

## 3. Core Database Schema (PostgreSQL / SQLite)

```sql
-- 1. Policies (Indexed policy wordings)
CREATE TABLE policies (
    id TEXT PRIMARY KEY,
    insurer_name TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    document_url TEXT,
    raw_clauses_json TEXT, -- Structured clauses metadata
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Claims (Core claim entity & state machine)
CREATE TABLE claims (
    id TEXT PRIMARY KEY,
    claim_number TEXT UNIQUE NOT NULL,
    patient_name TEXT NOT NULL,
    policy_id TEXT REFERENCES policies(id),
    hospital_name TEXT NOT NULL,
    is_network_hospital BOOLEAN NOT NULL,
    claim_type TEXT CHECK (claim_type IN ('PRE_AUTH', 'DISCHARGE', 'REIMBURSEMENT')),
    status TEXT NOT NULL, -- e.g., DRAFT, AI_PROCESSING, NEEDS_HOSPITAL_DOCS, IN_REVIEWER_QUEUE, APPROVED, QUERIED, REJECTED
    current_owner TEXT NOT NULL, -- HOSPITAL, AI_COPILOT, INSURER_REVIEWER, PATIENT
    pending_action TEXT NOT NULL,
    delay_reason TEXT,
    claimed_amount REAL NOT NULL,
    approved_amount REAL DEFAULT 0,
    patient_payable REAL DEFAULT 0,
    overall_confidence REAL DEFAULT 0,
    extracted_data_json TEXT, -- Full structured extraction
    patient_summary TEXT, -- Plain-language explanation
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Claim Documents
CREATE TABLE claim_documents (
    id TEXT PRIMARY KEY,
    claim_id TEXT REFERENCES claims(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL, -- POLICY, DISCHARGE_SUMMARY, ITEMIZED_BILL, PRESCRIPTION, LAB_REPORT, PRE_AUTH_FORM
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    extraction_status TEXT DEFAULT 'PENDING',
    extracted_text TEXT,
    vision_used BOOLEAN DEFAULT FALSE,
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Agent Findings (Coverage, Clinical/LOS, Billing Anomalies)
CREATE TABLE agent_findings (
    id TEXT PRIMARY KEY,
    claim_id TEXT REFERENCES claims(id) ON DELETE CASCADE,
    agent_name TEXT NOT NULL, -- COVERAGE_AGENT, CLINICAL_LOS_AGENT, BILLING_AUDIT_AGENT, COMPLETENESS_AGENT
    category TEXT NOT NULL, -- WAITING_PERIOD, SUB_LIMIT, EXCLUSION, DUPLICATE_BILL, INFLATED_CHARGE, LOS_EXCESS, MISSING_DOC
    severity TEXT CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
    title TEXT NOT NULL,
    explanation TEXT NOT NULL,
    citation_ref TEXT, -- e.g., "Policy Clause 4.2.1" or "Clinical Guideline: Dengue LOS 3-4d"
    citation_quote TEXT,
    financial_impact REAL DEFAULT 0, -- Deductible/non-payable amount
    confidence REAL NOT NULL, -- 0.0 to 1.0
    resolved_by_human BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Audit Trail (Immutable log)
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    claim_id TEXT REFERENCES claims(id) ON DELETE CASCADE,
    actor_type TEXT NOT NULL, -- SYSTEM, AGENT, HUMAN_REVIEWER, HOSPITAL_USER
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL, -- UPLOADED, EXTRACTED, FLAGGED, ROUTED, APPROVED, QUERIED, REJECTED
    details_json TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## 4. API Contract (FastAPI)

### Claim & Document Endpoints
- `POST /api/claims` — Create a new claim shell (or load a synthetic demo packet).
- `POST /api/claims/{claim_id}/documents` — Upload one or more files (PDF/Image/JSON).
- `POST /api/claims/{claim_id}/analyze` — Trigger the multi-agent pipeline (returns `job_id` or streams SSE events).
- `GET /api/claims/{claim_id}/stream` — **SSE endpoint** streaming real-time agent steps, confidence updates, and findings.
- `GET /api/claims` — List all claims with filters (`status`, `owner`, `min_confidence`).
- `GET /api/claims/{claim_id}` — Full claim detail: extracted fields, findings, citations, journey tracker, patient summary, and audit trail.

### Reviewer-in-the-Loop (HITL) Endpoints
- `POST /api/claims/{claim_id}/review` — Submit human decision:
  ```json
  {
    "decision": "APPROVE | PARTIAL_APPROVE | QUERY | REJECT",
    "reviewer_id": "rev_ananya_01",
    "approved_amount": 142000,
    "notes": "Approved minus non-medical consumables per Clause 4.11.",
    "query_items": ["Missing signed anesthetist note"]
  }
  ```

### Patient & Voice Copilot Endpoints
- `GET /api/claims/{claim_id}/patient-view` — Returns plain-language status, coverage breakdown, current owner, and next steps.
- `POST /api/claims/{claim_id}/ask` — Conversational Q&A (text or audio transcript) grounded in the claim's exact findings and policy clauses.

---

## 5. Confidence Scoring & Routing Logic

Each agent emits a `confidence` score (`0.00` – `1.00`):
- **Document Extraction Confidence:** Based on OCR clarity, field completeness, and cross-document consistency (e.g., patient name & dates match across bill and discharge summary).
- **Policy Match Confidence:** Vector similarity score + LLM verification of clause applicability.
- **Overall Claim Confidence:** Weighted minimum/average across agents.

### Routing Thresholds:
1. **Missing Mandatory Docs (`completeness < 100%`):** -> Route immediately to `NEEDS_HOSPITAL_DOCS` (Owner: `HOSPITAL`).
2. **High Confidence (`>= 0.85`) & Zero Critical Anomalies:** -> Route to `READY_FOR_FAST_TRACK` (Owner: `INSURER_REVIEWER` for 1-click sign-off).
3. **Medium/Low Confidence (`< 0.85`) OR Critical Billing/Clinical/Coverage Flags:** -> Route to `IN_REVIEWER_QUEUE` (Owner: `INSURER_REVIEWER`, flagged for deep inspection).
