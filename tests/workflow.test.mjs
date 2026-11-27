import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, attachDocument, decide, documentPlan, journey, packetSchema, removeDocument, requiredDocuments, respondToQuery, rupees, setCondition } from "../lib/claims.ts";
import { samples } from "../lib/samples.ts";
import { readBill } from "../lib/csv.ts";
import { extractPacket } from "../lib/extract.ts";
import { patientView, visibleToPatient } from "../lib/patient.ts";
import { answerQuestion } from "../lib/assistant.ts";
import { findStayGuideline } from "../lib/guidelines.ts";

const clean = new Set(["CLM-001", "CLM-009", "CLM-010", "CLM-017"]);
const hospital = new Set(["CLM-002", "CLM-011"]);
const expectedFinding = {
  "CLM-002": "Signed discharge summary missing",
  "CLM-003": "Possible duplicate: Lab panel",
  "CLM-004": "Listed non-payable charge",
  "CLM-005": "Room rent above policy limit",
  "CLM-006": "Initial waiting period",
  "CLM-007": "Specific ailment waiting period",
  "CLM-008": "Review extended stay",
  "CLM-011": "Patient or admission details differ",
  "CLM-012": "ICU charge conflicts with clinical course",
  "CLM-013": "Eligibility needs review",
  "CLM-014": "Check cosmetic surgery exclusion",
  "CLM-015": "Co-payment applies",
  "CLM-016": "Investigation reports to follow",
  "CLM-018": "Listed non-payable charge"
};
for (const sample of samples) {
  test(sample.id + " routes the normalized packet", () => {
    const analysis = analyze(packetSchema.parse(sample.packet));
    const expected = clean.has(sample.id) ? "Fast-track ready" : hospital.has(sample.id) ? "Hospital action required" : "Needs review";
    assert.equal(analysis.route, expected);
    if (expectedFinding[sample.id]) assert.ok(analysis.findings.some((item) => item.title === expectedFinding[sample.id]));
  });
}

test("a reviewer can reconcile the demo amounts exactly once", () => {
  const claim = samples.find((item) => item.id === "CLM-005");
  const submitted = { ...claim, analysis: analyze(claim.packet), status: "Submitted" };
  assert.ok(submitted.analysis.findings.some((finding) => finding.title.startsWith("Room rent") && finding.page === 7 && finding.detail.includes("37.5%")));
  const reviewed = decide(submitted, "Partial approve", "Checked bill and policy", 14200000, "Room charges and co-pay account for your share.");
  assert.equal(reviewed.approved, 14200000);
  assert.equal(rupees(claim.packet.declared - reviewed.approved), "₹13,000");
  assert.equal(reviewed.audit.length, 1);
  assert.throws(() => decide(reviewed, "Approve", "Again", 0, ""));
  assert.throws(() => decide(submitted, "Partial approve", "Checked", claim.packet.declared + 1, "Review"));
  const queried = decide(submitted, "Raise query", "Need bill", 0, "Please supply the itemized bill.");
  assert.equal(journey(queried).owner, "Hospital");
  const patient = patientView(queried);
  assert.equal(patient.reason, "Please supply the itemized bill.");
  assert.ok(!JSON.stringify(patient).includes("Need bill"));
  assert.ok(!("packet" in patient) && !("audit" in patient) && !("analysis" in patient));
  assert.throws(() => respondToQuery(queried, "  "));
  const response = respondToQuery(queried, "An amended bill has been supplied.");
  assert.equal(response.status, "Draft");
  assert.equal(response.analysis, undefined);
  assert.equal(response.query, undefined);
  assert.equal(response.audit.at(-1).detail, "An amended bill has been supplied.");
});

test("unknown policy versions require a reviewer", () => {
  const analysis = analyze({ ...samples[0].packet, policyUin: undefined });
  assert.equal(analysis.route, "Needs review");
  assert.equal(analysis.estimate, null);
});

test("low confidence and conditional document requirements take precedence", () => {
  const packet = { ...samples[0].packet, extractionConfidence: 0.74 };
  assert.equal(analyze(packet).route, "Needs review");
  assert.equal(analyze(packet).confidence, 74);
  assert.equal(analyze({ ...packet, implantUsed: true }).route, "Hospital action required");
  assert.equal(analyze({ ...packet, extractionConfidence: 0.85 }).route, "Fast-track ready");
});

test("required documents depend on stage and admission facts", () => {
  const preAuth = requiredDocuments({ type: "PRE_AUTH", policyNumber: "P-1" });
  assert.deepEqual(preAuth, ["Signed pre-auth form", "Admission advice", "Photo ID", "Investigation reports"]);
  assert.ok(!preAuth.includes("Itemized bill") && !preAuth.includes("Payment receipts"));
  assert.ok(requiredDocuments({ type: "PRE_AUTH" }).includes("Policy copy"));
  assert.ok(!requiredDocuments({ type: "PRE_AUTH", policyNumber: "P-1", emergency: true }).includes("Investigation reports"));

  const settled = requiredDocuments({ type: "DISCHARGE", policyNumber: "P-1", preAuthApproved: true });
  assert.deepEqual(settled, ["Signed discharge summary", "Itemized bill", "Investigation reports"]);
  assert.equal(documentPlan({ type: "DISCHARGE", preAuthApproved: true }).find((item) => item.kind === "Photo ID").level, "on-file");
  const direct = requiredDocuments({ type: "DISCHARGE", policyNumber: "P-1", patientPaid: true, implantUsed: true });
  for (const kind of ["Signed pre-auth form", "Photo ID", "Payment receipts", "Implant invoice"]) assert.ok(direct.includes(kind), kind);
});

test("answering an admission question resets the pre-check", () => {
  const claim = { ...samples.find((item) => item.id === "CLM-001"), status: "Ready to submit", analysis: analyze(samples[0].packet) };
  const updated = setCondition(claim, "implantUsed", true);
  assert.equal(updated.status, "Draft");
  assert.equal(updated.analysis, undefined);
  assert.equal(analyze(updated.packet).route, "Hospital action required");
  assert.equal(setCondition(updated, "implantUsed", true), updated);
  assert.throws(() => setCondition({ ...claim, status: "Submitted" }, "patientPaid", true));
});

test("extraction names the claim fields it could not find", async (t) => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-only";
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  const empty = { ...samples[0].packet, patient: "", diagnosis: "", admission: "", declared: 0, lines: [], documents: [] };
  const file = { name: "id.pdf", path: "example", kind: "Photo ID" };
  t.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ verifiedKinds: ["Photo ID"] }) }] } }] }));
  await assert.rejects(extractPacket(empty, [file], async () => new Blob(["%PDF-1.7 fixture"], { type: "application/pdf" })),
    (error) => ["patient name", "admission date", "diagnosis"].every((field) => error.message.includes(field)));
});

test("extraction retries busy responses and can use a backup model", async (t) => {
  const saved = { key: process.env.GEMINI_API_KEY, retry: process.env.GEMINI_RETRY_MS, fallback: process.env.GEMINI_FALLBACK_MODEL, model: process.env.GEMINI_MODEL };
  Object.assign(process.env, { GEMINI_API_KEY: "test-only", GEMINI_RETRY_MS: "0", GEMINI_MODEL: "primary-model" });
  delete process.env.GEMINI_FALLBACK_MODEL;
  t.after(() => {
    for (const [name, value] of [["GEMINI_API_KEY", saved.key], ["GEMINI_RETRY_MS", saved.retry], ["GEMINI_FALLBACK_MODEL", saved.fallback], ["GEMINI_MODEL", saved.model]]) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const sample = samples.find((item) => item.id === "CLM-002");
  const file = { name: "summary.pdf", path: "example", kind: "Signed discharge summary" };
  const download = async () => new Blob(["%PDF-1.7 fixture"], { type: "application/pdf" });
  const ok = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ verifiedKinds: [file.kind] }) }] } }] });
  const busy = () => Response.json({ error: { message: "high demand" } }, { status: 503 });
  const calls = [];
  const provider = t.mock.method(globalThis, "fetch", async (url) => { calls.push(String(url)); return calls.length < 3 ? busy() : ok(); });
  assert.ok((await extractPacket(sample.packet, [file], download)).documents.includes(file.kind));
  assert.equal(calls.length, 3);

  calls.length = 0;
  provider.mock.mockImplementation(async (url) => { calls.push(String(url)); return busy(); });
  await assert.rejects(extractPacket(sample.packet, [file], download), /HTTP 503.*GEMINI_FALLBACK_MODEL/);
  assert.equal(calls.length, 4);

  calls.length = 0;
  process.env.GEMINI_FALLBACK_MODEL = "backup-model";
  provider.mock.mockImplementation(async (url) => { calls.push(String(url)); return String(url).includes("backup-model") ? ok() : busy(); });
  assert.ok((await extractPacket(sample.packet, [file], download)).documents.includes(file.kind));
  assert.ok(calls.at(-1).includes("backup-model"));
});

test("OpenRouter backs up Gemini and reports both failures", async (t) => {
  const names = ["GEMINI_API_KEY", "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "GEMINI_RETRY_MS", "GEMINI_FALLBACK_MODEL"];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  t.after(() => { for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; } });
  for (const name of names) delete process.env[name];
  process.env.GEMINI_RETRY_MS = "0";
  const sample = samples.find((item) => item.id === "CLM-002");
  const file = { name: "summary.pdf", path: "example", kind: "Signed discharge summary" };
  const download = async () => new Blob(["%PDF-1.7 fixture"], { type: "application/pdf" });
  const router = (status = 200) => status === 200
    ? Response.json({ choices: [{ message: { content: "```json\n" + JSON.stringify({ verifiedKinds: [file.kind], policyUin: null }) + "\n```" } }] })
    : Response.json({ error: { message: "rate limited upstream" } }, { status });
  const gemini503 = () => Response.json({ error: { message: "high demand" } }, { status: 503 });
  const calls = [];
  const provider = t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), body: init?.body });
    return String(url).includes("openrouter.ai") ? router() : gemini503();
  });

  // OpenRouter alone: sends the document as a file part and tolerates fenced JSON with nulls.
  process.env.OPENROUTER_API_KEY = "router-test";
  process.env.OPENROUTER_MODEL = "free-vision-model";
  const only = await extractPacket(sample.packet, [file], download);
  assert.ok(only.documents.includes(file.kind));
  assert.equal(calls.length, 1);
  const sent = JSON.parse(calls[0].body);
  assert.equal(sent.model, "free-vision-model");
  assert.ok(sent.messages[0].content.some((part) => part.type === "file" && part.file.file_data.startsWith("data:application/pdf;base64,")));

  // Gemini stays busy: the same documents are sent to OpenRouter and the claim still analyzes.
  calls.length = 0;
  process.env.GEMINI_API_KEY = "gemini-test";
  const recovered = await extractPacket(sample.packet, [file], download);
  assert.ok(recovered.documents.includes(file.kind));
  assert.equal(calls.filter((call) => call.url.includes("generativelanguage")).length, 2);
  assert.ok(calls.at(-1).url.includes("openrouter.ai"));

  // Both providers fail: the message names both.
  provider.mock.mockImplementation(async (url) => String(url).includes("openrouter.ai") ? router(429) : gemini503());
  await assert.rejects(extractPacket(sample.packet, [file], download),
    (error) => /Gemini extraction failed \(HTTP 503\)/.test(error.message) && /Backup provider \(OpenRouter\).*rate-limited/.test(error.message));

  // Bad documents are not sent to a backup provider.
  calls.length = 0;
  await assert.rejects(extractPacket(sample.packet, [file], async () => new Blob(["xyz"])), /contents/);
  assert.equal(calls.length, 0);
});

test("one badly formatted field does not discard the rest of an extraction", async (t) => {
  const names = ["GEMINI_API_KEY", "OPENROUTER_API_KEY"];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  t.after(() => { for (const name of names) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; } });
  delete process.env.GEMINI_API_KEY;
  process.env.OPENROUTER_API_KEY = "router-test";
  const empty = { ...samples[0].packet, patient: "", diagnosis: "", admission: "", declared: 0, lines: [], documents: [] };
  const file = { name: "advice.pdf", path: "example", kind: "Admission advice" };
  const download = async () => new Blob(["%PDF-1.7 fixture"], { type: "application/pdf" });
  const answer = (fields) => Response.json({ choices: [{ message: { content: JSON.stringify(fields) } }] });
  const provider = t.mock.method(globalThis, "fetch", async () => answer({
    patient: "Anika Rao", admission: "2026-11-12", diagnosis: "Appendicitis", age: "42", declared: "about 48,000", discharge: "12 Nov",
    verifiedKinds: ["Admission advice", "not a document type"]
  }));
  const packet = await extractPacket(empty, [file], download);
  assert.equal(packet.patient, "Anika Rao");
  assert.equal(packet.age, 42);
  assert.equal(packet.declared, 0);
  assert.equal(packet.discharge, empty.discharge);
  assert.deepEqual(packet.documents, ["Admission advice"]);

  provider.mock.mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: "I cannot read this." } }] })));
  await assert.rejects(extractPacket(empty, [file], download), /did not return valid JSON/);
  provider.mock.mockImplementation(async () => answer({ unrelated: true }));
  await assert.rejects(extractPacket(empty, [file], download), /no recognizable claim fields/);
});

test("a wrong upload can be removed and replaced until the claim is submitted", () => {
  const draft = samples.find((item) => item.id === "CLM-002");
  const kind = "Signed discharge summary";
  const attached = attachDocument(draft, kind, "summary.pdf");
  assert.ok(attached.packet.documents.includes(kind));
  assert.deepEqual(attached.uploads, [{ name: "summary.pdf", kind }]);
  assert.equal(analyze(attached.packet).route, "Fast-track ready");

  // Replacing keeps one file per document type.
  const replaced = attachDocument(attached, kind, "summary-signed.pdf");
  assert.deepEqual(replaced.uploads, [{ name: "summary-signed.pdf", kind }]);

  // Removing after a pre-check makes that pre-check stale.
  const checked = { ...replaced, status: "Ready to submit", analysis: analyze(replaced.packet) };
  const removed = removeDocument(checked, kind);
  assert.equal(removed.status, "Draft");
  assert.equal(removed.analysis, undefined);
  assert.ok(!removed.packet.documents.includes(kind));
  assert.deepEqual(removed.uploads, []);
  assert.equal(removed.audit.at(-1).action, "Document removed");
  assert.equal(analyze(removed.packet).route, "Hospital action required");

  // An open insurer query stays open while documents are corrected.
  assert.equal(removeDocument({ ...replaced, status: "Queried" }, kind).status, "Queried");
  assert.throws(() => removeDocument({ ...replaced, status: "Submitted" }, kind), /submitted/);
  assert.throws(() => attachDocument({ ...draft, status: "Approved" }, kind, "late.pdf"), /submitted/);
});

test("length of stay is checked against the guideline table", () => {
  const base = samples.find((item) => item.id === "CLM-001").packet;
  const stay = (packet) => analyze(packet).findings.find((finding) => finding.title === "Review extended stay");
  assert.equal(findStayGuideline("Fever", undefined, "J18.9").condition, "Community-acquired pneumonia");
  assert.equal(findStayGuideline("Community acquired pneumonia").condition, "Community-acquired pneumonia");
  assert.equal(findStayGuideline("Elective rhinoplasty"), undefined);

  const pneumonia = { ...base, diagnosis: "Pneumonia", admission: "2026-11-01", discharge: "2026-11-10", lines: [{ name: "Package", date: "2026-11-02", amount: base.declared }] };
  const flagged = stay(pneumonia);
  assert.equal(flagged.kind, "Clinical");
  assert.match(flagged.detail, /9 nights/);
  assert.match(flagged.evidence, /J18/);
  assert.ok(flagged.reference);
  assert.equal(stay({ ...pneumonia, course: "Required ICU care and ventilation" }), undefined);
  assert.equal(stay({ ...pneumonia, discharge: "2026-11-06" }), undefined);
  assert.match(stay({ ...base, diagnosis: "Cataract surgery", discharge: "2026-11-15" }).detail, /day-care/);
  assert.equal(stay(base), undefined);
});

test("a repeat submission of the same admission is flagged", () => {
  const original = samples.find((item) => item.id === "CLM-002");
  const repeat = samples.find((item) => item.id === "CLM-017");
  const finding = analyze(repeat.packet, [original]).findings.find((item) => item.title === "Possible duplicate claim");
  assert.ok(finding && finding.detail.includes("CLM-002"));
  assert.equal(analyze(repeat.packet, [original]).route, "Needs review");
  // A pre-auth and its final discharge claim for the same stay are a normal pair, and rejected claims do not count.
  assert.equal(analyze(repeat.packet, [{ ...original, packet: { ...original.packet, type: "PRE_AUTH" } }]).route, "Fast-track ready");
  assert.equal(analyze(repeat.packet, [{ ...original, status: "Rejected" }]).route, "Fast-track ready");
  assert.equal(analyze(repeat.packet, samples.filter((item) => item.id !== "CLM-017" && item.id !== "CLM-002")).route, "Fast-track ready");
});

test("listed non-payable items are deducted before co-pay", () => {
  const claim = samples.find((item) => item.id === "CLM-018");
  const analysis = analyze(claim.packet);
  const items = analysis.findings.filter((finding) => finding.title === "Listed non-payable charge");
  assert.deepEqual(items.map((finding) => finding.quote), ["MASK", "LAUNDRY CHARGES", "TELEVISION CHARGES"]);
  assert.ok(items.every((finding) => finding.clause === "Annexure A · List I"));
  assert.equal(analysis.estimate, 4465000);
  // Ordinary hospital lines are not caught by the list.
  assert.equal(analyze(samples.find((item) => item.id === "CLM-001").packet).findings.length, 0);
});

test("patients see what is missing and get answers in their language", () => {
  const draft = samples.find((item) => item.id === "CLM-002");
  assert.equal(visibleToPatient(draft), false);
  const checked = { ...draft, analysis: analyze(draft.packet), status: "Hospital action required" };
  assert.equal(visibleToPatient(checked), true);
  const patient = patientView(checked);
  assert.deepEqual(patient.missing, ["Signed discharge summary"]);
  assert.ok(!("packet" in patient) && !("analysis" in patient));

  assert.match(answerQuestion("What's missing?", "en", patient), /signed discharge summary/);
  assert.match(answerQuestion("क्या बाकी है?", "hi", patient), /हस्ताक्षरित डिस्चार्ज सारांश/);
  assert.match(answerQuestion("என்ன ஆவணம் இல்லை?", "ta", patient), /கையொப்பமிட்ட டிஸ்சார்ஜ் சுருக்கம்/);
  assert.match(answerQuestion("claim status", "ta", patient), /மருத்துவமனை/);
  assert.equal(answerQuestion("hello", "en", patient), answerQuestion("vanakkam", "en", patient));

  const approved = patientView({ ...checked, status: "Approved", approved: 4500000 });
  assert.deepEqual(approved.missing, []);
  assert.match(answerQuestion("How much do I have to pay?", "en", approved), /approved ₹45,000\. Your share is ₹3,000/);
  assert.match(answerQuestion("evvalavu panam?", "ta", approved), /₹3,000/);
  assert.match(answerQuestion("What happens next?", "hi", approved), /फ़ैसला हो चुका है/);
  assert.match(answerQuestion("random words", "en", approved), /I can tell you/);
});

test("co-pay is applied once to the admissible amount", () => {
  const packet = samples.find((item) => item.id === "CLM-015").packet;
  assert.equal(analyze(packet).estimate, 4132500);
});

test("CSV preserves quoted line names and exact amounts", () => {
  assert.deepEqual(readBill('name,date,amount_paise\r\n"Lab, CBC",2026-11-12,12345\r\n'), [{ name: "Lab, CBC", date: "2026-11-12", amount: 12345 }]);
  assert.throws(() => readBill("name,date,amount_paise\nx,2026-11-12,-1"));
});

test("document extraction recovers after quota exhaustion and checks document contents", async (t) => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-only";
  t.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  });
  const sample = samples.find((item) => item.id === "CLM-002");
  const file = { name: "summary.pdf", path: "example", kind: "Signed discharge summary" };
  const download = async () => new Blob(["%PDF-1.7 fixture"], { type: "application/pdf" });
  const response = (kinds) => Response.json({ candidates: [{ content: { parts: [
    { text: JSON.stringify({ verifiedKinds: kinds }) }
  ] } }] });
  const provider = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(extractPacket(sample.packet, [file], download), /quota/);
  provider.mock.mockImplementation(async () => response([]));
  assert.equal(analyze(await extractPacket(sample.packet, [file], download)).route, "Hospital action required");
  provider.mock.mockImplementation(async () => response([file.kind]));
  const corrected = await extractPacket(sample.packet, [file], download);
  assert.ok(corrected.documents.includes(file.kind));
  assert.ok(!sample.packet.documents.includes(file.kind));
  await assert.rejects(extractPacket(sample.packet, [file], async () => new Blob(["xyz"])), /contents/);
});
