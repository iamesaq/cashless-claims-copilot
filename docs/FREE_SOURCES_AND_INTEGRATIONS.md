# Free Sources, Open-Source Tools & Integration Guide
**Project:** AI Cashless Claims, Discharge & Claim-Status Copilot  

Everything listed below has a **100% free tier or is open-source**, making it ideal for a 12-hour hackathon/designathon and MVP deployment without credit card lock-in.

---

## 1. Free LLM & Vision APIs (The Agent Brain)

| Provider | Best Free Models | Rate Limits / Free Tier | Best Used For | Integration |
| :--- | :--- | :--- | :--- | :--- |
| **Google AI Studio (Gemini API)** | `gemini-2.5-flash` <br> `gemini-2.5-flash-lite` | Free tier with generous RPM/TPM & daily quota (no credit card required). | **Multimodal PDF & Image Extraction**, handwritten prescriptions, structured JSON output. | `google-genai` Python SDK (`GEMINI_API_KEY`) |
| **Groq Cloud** | `llama-3.3-70b-versatile` <br> `llama-4-scout-17b-16e-instruct` (Vision) <br> `whisper-large-v3-turbo` (Audio) | Free tier (~30 RPM, 14,400 RPD on standard models). | **Ultra-fast agentic reasoning** (<1 sec), billing audit, patient plain-language summaries, and voice STT. | `groq` Python SDK or `langchain-groq` (`GROQ_API_KEY`) |
| **OpenRouter** | `meta-llama/llama-3.3-70b-instruct:free` <br> `qwen/qwen2.5-vl-72b-instruct:free` <br> `deepseek/deepseek-r1:free` | 20 RPM, 50–200 RPD free. | Backup / fallback model router if Gemini or Groq hits rate limits. | OpenAI-compatible SDK (`base_url="https://openrouter.ai/api/v1"`) |
| **Ollama (Local)** | `qwen2.5:7b`, `llama3.2-vision` | Unlimited (runs on your machine). | Offline demo fallback. | `langchain-ollama` |

> **Recommended Strategy:** Use **Gemini 2.5 Flash** for document/image/handwriting extraction and **Groq (`llama-3.3-70b-versatile`)** for fast parallel policy/clinical/billing reasoning.

---

## 2. Document Parsing & OCR (Open Source)

| Tool | Purpose | Install / Usage |
| :--- | :--- | :--- |
| **PyMuPDF (`fitz`)** | Fast text & page-level extraction from digital policy PDFs & bills. | `pip install pymupdf` |
| **pdfplumber** | Accurate table extraction from itemized hospital bills & guideline tables. | `pip install pdfplumber` |
| **RapidOCR / Tesseract** | Local fallback OCR for scanned documents if Vision API is offline. | `pip install rapidocr-onnxruntime` or `pytesseract` |
| **Gemini 2.5 Flash Vision** | Best-in-class for **handwritten prescriptions**, skewed photos, and stamped hospital bills. | Pass image/PDF bytes directly to Gemini `generate_content`. |

---

## 3. Vector Database & Embeddings (Policy Clause RAG)

| Tool | Free Tier / License | Why Use It |
| :--- | :--- | :--- |
| **ChromaDB** | 100% Open Source (Apache 2.0), runs embedded in Python. | Zero external server needed; supports metadata filtering (`section`, `page_number`, `policy_id`) for exact clause citations. |
| **HuggingFace `sentence-transformers`** | `BAAI/bge-small-en-v1.5` or `all-MiniLM-L6-v2` | Runs locally on CPU in <50ms per query; zero API cost. |
| **Qdrant Cloud** (Optional) | 1 GB Forever Free Cluster | Use if deploying backend statelessly on serverless/containers. |

---

## 4. Public Health Insurance Policy PDFs & Clinical Data

You do **not** need proprietary insurer data—these real, public PDFs and datasets are freely downloadable:

### A. Public Health Insurance Policy Wordings (PDF)
1. **IRDAI Standard Arogya Sanjeevani Policy Wording (Recommended Primary Policy)**
   - **Why:** Standardized across all Indian health insurers by IRDAI. Contains crystal-clear clauses for:
     - Room Rent limit (2% of Sum Insured up to ₹5,000/day) & ICU limit (5% up to ₹10,000/day) + Proportionate Deduction.
     - Waiting periods: 30-day initial, 24-month specific diseases (cataract, hernia, knee replacement, etc.), 48-month pre-existing diseases (PED).
     - Co-payment: Flat 5% co-pay.
     - Standard Exclusions (Clause 4 / Section 6).
   - **Where to get it:** Search `"Arogya Sanjeevani Policy Wording PDF IRDAI"` or download from any public insurer site (e.g., Star Health, HDFC ERGO, ICICI Lombard, New India Assurance).
2. **IRDAI Non-Payable Items List (Annexure I - List I to IV)**
   - **Why:** Official public list of ~68–200 non-medical consumables (gloves, thermometer, admission kit, crepe bandage, diapers, etc.) that insurers deduct from bills.
   - **Integration:** Store as a JSON lookup table (`non_payables.json`) for deterministic billing audit!
3. **Public Comprehensive Policy Wordings (for Multi-Policy Demo)**
   - **HDFC ERGO Optima Secure** / **Star Health Comprehensive** / **Niva Bupa ReAssure 2.0** — all publish their full policy wording PDFs publicly on their websites.

### B. Clinical Guidelines, ICD-10 & Length-of-Stay (LOS) Data
1. **NHA / PM-JAY Health Benefit Packages (HBP 2.2)**
   - **Source:** `pmjay.gov.in` (Publicly published PDF/Excel of 1,900+ procedures, standard package rates, and recommended Length of Stay).
   - **Use:** Ground truth for **Rate Inflation** and **LOS Validation**!
2. **WHO ICD-10 Classification**
   - **Source:** Free public CSV/JSON datasets on GitHub (e.g., `icd-10-cm` datasets) or NIH Clinical Table Search Service API (`https://clinicaltables.nlm.nih.gov/api/icd10cm/v3/search` — completely free, no API key).
3. **Synthea (Synthetic Patient Generator)**
   - **Source:** `synthetichealth/synthea` on GitHub (Apache 2.0). Generates realistic FHIR/CSV patient histories, encounters, and diagnoses if you want extra synthetic data.

---

## 5. Multilingual Voice Agent (Bonus Feature — 100% Free)

| Component | Free Solution | Languages Supported | Notes |
| :--- | :--- | :--- | :--- |
| **Speech-to-Text (STT)** | **Groq `whisper-large-v3-turbo`** (API) OR **Browser Web Speech API** (`webkitSpeechRecognition`) | English, Hindi, Tamil, Telugu, Marathi, Bengali, etc. | Groq Whisper handles Hinglish & noisy audio much better than browser STT. |
| **Text-to-Speech (TTS)** | **`edge-tts`** (Python) OR **Browser `window.speechSynthesis`** | `en-IN-NeerjaNeural`, `hi-IN-SwaraNeural`, `ta-IN-PallaviNeural`, etc. | `edge-tts` (`pip install edge-tts`) generates crisp, natural MP3 audio for free with no API key! |
| **Indian Language AI (Optional)** | **Bhashini (ULCA)** (`bhashini.gov.in`) | 22 Scheduled Indian Languages | Free Government of India API for ASR, NMT translation, and TTS. |

---

## 6. Free Hosting & Deployment Stack

| Component | Platform | Free Tier Specs |
| :--- | :--- | :--- |
| **Frontend (Next.js)** | **Vercel** | Unlimited static/SSR deployments, custom preview URLs, 100GB bandwidth. |
| **Backend (FastAPI + LangGraph + ChromaDB)** | **Hugging Face Spaces (Docker)** OR **Render** | HF Spaces gives **2 vCPU + 16 GB RAM** for free (enough for local embeddings + PyMuPDF + FastAPI without sleeping!). Render free tier has 512MB RAM (sleeps after 15m). |
| **PostgreSQL Database** | **Neon** or **Supabase** | 500 MB free Postgres, instant branching, connection pooling. |
| **File Storage (Uploaded PDFs/Images)** | **Supabase Storage** (1 GB free) or **Cloudflare R2** (10 GB free) | Local disk works great for demo; Supabase Storage for cloud deployment. |
