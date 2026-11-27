# AI Cashless Claims, Discharge & Claim-Status Copilot

Run the interactive app with Node 24, `npm ci`, and `npm run dev`. The browser demo includes 15 synthetic cases. The hosted configuration adds role-based Supabase accounts, private document storage, and optional Gemini extraction. [Setup, demo walkthrough, and Vercel deployment](docs/RUN_AND_DEPLOY.md)

An **agentic AI copilot** designed to eliminate cashless hospitalization bottlenecks—accelerating pre-authorization, automating discharge billing audits, enforcing clinical & policy compliance with exact clause citations, and giving patients, hospitals, and insurers real-time visibility into claim ownership and status.

---

## Documentation Index

| Document | Purpose | Link |
| :--- | :--- | :--- |
| **Business Requirements Document (BRD)** | Business problem, stakeholders, personas, functional requirements (MVP + Bonus), KPIs, and compliance guardrails. | [BRD.md](docs/BRD.md) |
| **Technical Requirements Document (TRD)** | Recommended tech stack, NFRs, REST/WebSocket API contracts, database schema, confidence scoring, and audit trail spec. | [TRD.md](docs/TRD.md) |
| **Agentic System Architecture** | Multi-agent orchestration (LangGraph / custom state machine), specialized agent roles, RAG clause-citation pipeline, and claim lifecycle state machine. | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| **Free Sources & Integrations Guide** | 100% free-tier LLMs, Vision/OCR models, vector DBs, public health policy PDFs, clinical guideline datasets, multilingual voice tools, and free hosting. | [FREE_SOURCES_AND_INTEGRATIONS.md](docs/FREE_SOURCES_AND_INTEGRATIONS.md) |
| **Data, Guidelines & UX Specification** | Clinical Length-of-Stay (LOS) table, billing anomaly catalog, 15 synthetic claim packet scenarios, UI screen specs, and hackathon demo script. | [DATA_AND_UX_SPEC.md](docs/DATA_AND_UX_SPEC.md) |

---

## Core Value Proposition

1. **Zero-Guesswork Document Completeness:** Automatically extracts fields from messy PDFs, scans, and handwritten prescriptions, flagging missing documents before submission.
2. **Explainable Policy & Clinical Decisions:** Every coverage check and medical-necessity assessment cites the **exact policy clause** and **clinical guideline**, paired with a **confidence score**.
3. **Proactive Billing & Fraud Audit:** Catches inflated charges, duplicate line items, unbundled procedures, and discharge-vs-bill mismatches.
4. **Live Claim Journey Tracker:** Eliminates "black-box" delays by showing **current owner** (Hospital / Insurer-TPA / Reviewer / Patient), **pending action**, and **delay reason**.
5. **Human-in-the-Loop (HITL) Reviewer Workbench:** Routes ambiguous or low-confidence claims to a human reviewer with pre-computed evidence, one-click Approve / Query / Reject actions, and an immutable audit trail.
6. **Plain-Language Patient Updates:** Translates complex medical and insurance jargon into clear, empathetic summaries of what is covered, what is owed, and what is needed next.
