import { z } from "zod";
import { findStayGuideline, stayNights } from "./guidelines.ts";

export const mandatoryKinds = ["Policy copy", "Signed pre-auth form", "Admission advice",
  "Investigation reports", "Photo ID", "Signed discharge summary", "Itemized bill", "Payment receipts"] as const;
export const documentKinds = [...mandatoryKinds, "Pharmacy invoice", "Implant invoice", "Prescription"] as const;
export const stages = ["Extract documents", "Check completeness", "Check policy", "Audit bill"];
const date = z.iso.date();
const money = z.number().int().min(0).max(100_000_000_00);
export const packetFields = z.object({
  type: z.enum(["PRE_AUTH", "DISCHARGE"]),
  documents: z.array(z.enum(documentKinds)),
  policyUin: z.string().max(80).optional(),
  course: z.string().max(3000).optional(),
  admission: date,
  discharge: date.optional(),
  policyStart: date.optional(),
  policyEnd: date.optional(),
  network: z.boolean().optional(),
  accidental: z.boolean().optional(),
  priorCoverage: z.boolean().optional(),
  preExisting: z.boolean().optional(),
  extractionConfidence: z.number().min(0).max(1).optional(),
  patient: z.string().min(1).max(200),
  age: z.number().int().min(0).max(125).optional(),
  billAge: z.number().int().min(0).max(125).optional(),
  hospital: z.string().max(200).optional(),
  insurer: z.string().max(200).optional(),
  policyNumber: z.string().max(100).optional(),
  procedure: z.string().max(300).optional(),
  icd10: z.string().max(20).optional(),
  implantUsed: z.boolean().optional(),
  pharmacyInvoiced: z.boolean().optional(),
  emergency: z.boolean().optional(),
  preAuthApproved: z.boolean().optional(),
  patientPaid: z.boolean().optional(),
  diagnosis: z.string().min(1).max(300),
  declared: money,
  sumInsured: money.optional(),
  roomDaily: money.optional(),
  billPatient: z.string().max(200).optional(),
  billAdmission: date.optional(),
  billDischarge: date.optional(),
  lines: z.array(z.object({ name: z.string().min(1).max(200), date, amount: money, benchmark: money.optional() })).max(500),
  medicines: z.array(z.string().min(1).max(200)).max(60).optional(),
  sources: z.array(z.object({ field: z.string(), document: z.string(), page: z.number().int().positive() })).optional()
});
export const packetSchema = packetFields.refine((packet) => !packet.discharge || packet.discharge >= packet.admission, { message: "Discharge precedes admission" });

export type Packet = z.infer<typeof packetSchema>;
export const findingKinds = ["Policy", "Clinical", "Billing", "Documents"] as const;
/** clause/quote/page cite the policy wording; reference names a clinical guideline source. */
export type Finding = { kind: typeof findingKinds[number]; title: string; detail: string; evidence?: string; clause?: string; quote?: string; page?: number; reference?: string; confidence: number; proposed?: number };
export type Route = "Hospital action required" | "Fast-track ready" | "Needs review";
export type Analysis = { route: Route; findings: Finding[]; confidence: number; estimate: number | null };
export const decisions = ["Approve", "Partial approve", "Raise query", "Reject"] as const;
export type Decision = typeof decisions[number];
export type Audit = { at: string; actor: string; action: string; detail: string };
export type Claim = {
  revision?: number;
  id: string; name: string; packet: Packet; analysis?: Analysis; status: "Draft" | "Ready to submit" | "Hospital action required" | "Submitted" | "Queried" | "Approved" | "Rejected";
  approved?: number; patientReason?: string; query?: string; audit: Audit[];
  uploads?: { name: string; kind: string }[];
};
export const policyUrl = "https://www.hdfcergo.com/docs/default-source/downloads/policy-wordings/health/arogya-sanjeevani-policy-retail-pw.pdf";

export const rupees = (paise: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0
}).format(paise / 100);

export type DocumentKind = typeof documentKinds[number];
/** required: blocks submission now · conditional: only needed in some cases · on-file: already sent at an earlier stage · later: due at a later stage */
export type DocumentLevel = "required" | "conditional" | "on-file" | "later";
export type DocumentRequirement = { kind: DocumentKind; level: DocumentLevel; note: string };
export type ConditionKey = "emergency" | "preAuthApproved" | "patientPaid" | "implantUsed" | "pharmacyInvoiced";
export const conditionQuestions: Record<ConditionKey, { question: string; stage: Packet["type"] }> = {
  emergency: { question: "Emergency admission?", stage: "PRE_AUTH" },
  preAuthApproved: { question: "Pre-auth approved earlier?", stage: "DISCHARGE" },
  patientPaid: { question: "Did the patient pay the hospital?", stage: "DISCHARGE" },
  implantUsed: { question: "Was an implant used?", stage: "DISCHARGE" },
  pharmacyInvoiced: { question: "Separate pharmacy invoice?", stage: "DISCHARGE" }
};
type PlanInput = Pick<Packet, "type"> & Partial<Pick<Packet, ConditionKey | "policyNumber">>;

/** Documents depend on the claim stage and on facts about the admission, not one fixed list. */
export function documentPlan(packet: PlanInput): DocumentRequirement[] {
  const plan: DocumentRequirement[] = [];
  const add = (kind: DocumentKind, level: DocumentLevel, note: string) => plan.push({ kind, level, note });
  const policyCopy = () => packet.policyNumber
    ? add("Policy copy", "conditional", "Optional · policy " + packet.policyNumber + " can be verified by number")
    : add("Policy copy", "required", "Needed when no policy number or health card is given");
  if (packet.type === "PRE_AUTH") {
    add("Signed pre-auth form", "required", "Signed by the treating doctor and hospital");
    add("Admission advice", "required", "Doctor's note recommending admission");
    add("Photo ID", "required", "Government photo ID of the patient");
    if (packet.emergency) add("Investigation reports", "conditional", "Emergency admission · reports can follow within 24 hours");
    else add("Investigation reports", "required", "Reports supporting the diagnosis");
    policyCopy();
    add("Prescription", "conditional", "Optional · printed or handwritten; scans and phone photos are fine");
    add("Signed discharge summary", "later", "Due at final discharge");
    add("Itemized bill", "later", "Due at final discharge");
    return plan;
  }
  add("Signed discharge summary", "required", "Signed by the treating doctor");
  add("Itemized bill", "required", "Final bill with line items");
  add("Investigation reports", "required", "All reports from the stay");
  for (const [kind, note] of [["Signed pre-auth form", "the pre-auth form"], ["Admission advice", "admission advice"], ["Photo ID", "photo ID"]] as const) {
    if (packet.preAuthApproved) add(kind, "on-file", "Sent with the approved pre-auth");
    else add(kind, "required", "No approved pre-auth on file · include " + note);
  }
  policyCopy();
  add("Payment receipts", packet.patientPaid ? "required" : "conditional",
    packet.patientPaid ? "Receipts for deposits or non-payable items the patient paid" : "Only if the patient paid the hospital directly");
  add("Implant invoice", packet.implantUsed ? "required" : "conditional", packet.implantUsed ? "Invoice with implant sticker" : "Only if an implant was used");
  add("Pharmacy invoice", packet.pharmacyInvoiced ? "required" : "conditional", packet.pharmacyInvoiced ? "Pharmacy bill not included in the itemized bill" : "Only if pharmacy was billed separately");
  add("Prescription", "conditional", "Optional · printed or handwritten; scans and phone photos are fine");
  return plan;
}

const normalize = (value: string) => value.toLowerCase().trim().replace(/\s+/g, " ");

/**
 * Items the retail policy lists as not payable (IRDAI standard list, Annexure A · List I).
 * More specific patterns come first so each bill line matches at most one item.
 */
const nonPayableItems: [RegExp, string][] = [
  [/baby food/i, "BABY FOOD"], [/beauty service/i, "BEAUTY SERVICES"], [/(carry|plastic) bags?/i, "CARRY BAGS"],
  [/e-?mail|internet/i, "EMAIL / INTERNET CHARGES"], [/laundry/i, "LAUNDRY CHARGES"], [/mineral water/i, "MINERAL WATER"],
  [/sanitary pad/i, "SANITARY PAD"], [/telephone|phone charge/i, "TELEPHONE CHARGES"], [/guest service/i, "GUEST SERVICES"],
  [/diaper/i, "DIAPER OF ANY TYPE"], [/television|\btv\b/i, "TELEVISION CHARGES"], [/surcharge/i, "SURCHARGES"],
  [/extra diet|visitor food|attendant food/i, "EXTRA DIET OF PATIENT"], [/birth certificate/i, "BIRTH CERTIFICATE"],
  [/certificate/i, "CERTIFICATE CHARGES"], [/courier/i, "COURIER CHARGES"], [/conveyance/i, "CONVEYANCE CHARGES"],
  [/medical records?/i, "MEDICAL RECORDS"], [/photocop|xerox/i, "PHOTOCOPIES CHARGES"], [/mortuary/i, "MORTUARY CHARGES"],
  [/walking aid|walker|crutch/i, "WALKING AIDS CHARGES"], [/thermometer/i, "THERMOMETER"], [/cervical collar/i, "CERVICAL COLLAR"],
  [/knee brace/i, "KNEE BRACES"], [/lumbo ?sacral belt/i, "LUMBO SACRAL BELT"], [/air bed|water bed|nimbus bed/i, "NIMBUS BED OR WATER OR AIR BED CHARGES"],
  [/abdominal binder/i, "ABDOMINAL BINDER"], [/private nurse|special nursing/i, "PRIVATE NURSES CHARGES"], [/sugar[- ]free/i, "SUGAR FREE TABLETS"],
  [/cream|powder|lotion|toiletr/i, "CREAMS POWDERS LOTIONS"], [/ecg electrode/i, "ECG ELECTRODES"], [/nebuli[sz](ation|er) kit/i, "NEBULISATION KIT"],
  [/kidney tray/i, "KIDNEY TRAY"], [/oxygen mask/i, "OXYGEN MASK"], [/\bmasks?\b/i, "MASK"], [/\bgloves?\b/i, "GLOVES"],
  [/urine jug|urometer/i, "UROMETER, URINE JUG"], [/troll(e)?y cover/i, "TROLLY COVER"]
];

/** A summary of another claim, enough to spot a repeat submission. */
export type ClaimSummary = { id: string; status?: Claim["status"]; packet: Pick<Packet, "patient" | "admission" | "type" | "hospital"> };

/** Same patient, admission date, hospital and stage as another live claim suggests a repeat submission. */
export function duplicateClaims(packet: Pick<Packet, "patient" | "admission" | "type" | "hospital">, others: ClaimSummary[]) {
  if (!packet.patient.trim()) return [];
  const key = (item: ClaimSummary["packet"]) => [normalize(item.patient), item.admission, item.type, normalize(item.hospital ?? "")].join("|");
  return others.filter((other) => other.status !== "Rejected" && other.packet?.patient && key(other.packet) === key(packet)).map((other) => other.id);
}

export function requiredDocuments(packet: PlanInput) {
  return documentPlan(packet).filter((item) => item.level === "required").map((item) => item.kind);
}

/** `others` are the hospital's other claims, used to spot duplicate submissions. */
export function analyze(packet: Packet, others: ClaimSummary[] = []): Analysis {
  const findings: Finding[] = [];
  requiredDocuments(packet).filter((doc) => !packet.documents.includes(doc)).forEach((doc) => findings.push({
    kind: "Documents", title: doc + " missing", detail: "Upload the required document and run the pre-check again.", confidence: 100
  }));
  if ((packet.billPatient && normalize(packet.billPatient) !== normalize(packet.patient)) ||
      (packet.billAge !== undefined && packet.age !== undefined && packet.billAge !== packet.age) ||
      (packet.billAdmission && packet.billAdmission !== packet.admission) ||
      (packet.billDischarge && packet.billDischarge !== packet.discharge)) {
    findings.push({ kind: "Documents", title: "Patient or admission details differ", detail: "Reconcile the bill against the claim packet.", evidence: "Itemized bill and claim details", confidence: 100 });
  }
  if (findings.length) return { findings, route: "Hospital action required", confidence: 100, estimate: null };

  if (packet.type === "PRE_AUTH" && packet.emergency && !packet.documents.includes("Investigation reports")) findings.push({
    kind: "Documents", title: "Investigation reports to follow", detail: "Emergency admission. The hospital will send reports within 24 hours; consider an interim approval.", confidence: 90
  });

  const duplicates = duplicateClaims(packet, others);
  if (duplicates.length) findings.push({ kind: "Billing", title: "Possible duplicate claim",
    detail: "Same patient, admission date, hospital and stage as " + duplicates.join(", ") + ". Confirm this is not a repeat submission.",
    evidence: "Claim register", confidence: 90 });

  if (packet.extractionConfidence !== undefined && packet.extractionConfidence < 0.85) {
    findings.push({ kind: "Documents", title: "Low extraction confidence", detail: "Compare extracted fields against the uploaded document pages.",
      evidence: "Document extraction", confidence: Math.round(packet.extractionConfidence * 100) });
  }
  if (packet.sumInsured !== undefined && packet.declared > packet.sumInsured) {
    findings.push({ kind: "Policy", title: "Verify remaining cover", detail: "The claim exceeds the base sum insured. Check prior claims and any cumulative bonus.",
      evidence: "Policy schedule and itemized bill", confidence: 85 });
  }
  if (!packet.policyStart || !packet.policyEnd || packet.network === undefined) {
    findings.push({ kind: "Policy", title: "Eligibility needs confirmation", detail: "Verify policy dates and hospital network participation.", evidence: "Policy copy", confidence: 60 });
  } else if (packet.admission < packet.policyStart || packet.admission > packet.policyEnd || !packet.network) {
    findings.push({ kind: "Policy", title: "Eligibility needs review", detail: "Confirm active cover and cashless network eligibility against the schedule.", evidence: "Policy copy and admission details", confidence: 90 });
  }
  const retail = packet.policyUin === "HDFHLIP20175V011920";
  // "DEMO-ZERO-COPAY" is the older name of the same plan, kept so previously saved claims still match.
  if (!retail && packet.policyUin !== "ZERO-COPAY-PLAN" && packet.policyUin !== "DEMO-ZERO-COPAY") {
    findings.push({ kind: "Policy", title: "Verify policy wording", detail: "Match the policy version to its schedule before applying coverage rules.", evidence: "Policy copy", confidence: 60 });
  }
  if (retail) {
    const copay = Math.round(packet.declared * 0.05);
    findings.push({ kind: "Policy", title: "Co-payment applies", detail: "Apply 5% to the admissible amount after other adjustments. If the entire bill is admissible, the co-pay is " + rupees(copay) + ".", clause: "Section E.5", quote: "Co-payment of 5%", page: 20, confidence: 100 });
    if (/cosmetic|rhinoplasty/i.test(packet.diagnosis)) findings.push({ kind: "Policy", title: "Check cosmetic surgery exclusion", detail: "Verify reconstruction and medical necessity exceptions.", clause: "Section C.2.5 (Excl08)", quote: "Cosmetic or plastic Surgery", page: 11, confidence: 85 });
  }
  if (retail && packet.policyStart) {
    const days = (Date.parse(packet.admission) - Date.parse(packet.policyStart)) / 86400000;
    if (packet.preExisting) {
      const coveredFrom = new Date(packet.policyStart);
      coveredFrom.setUTCFullYear(coveredFrom.getUTCFullYear() + 3);
      if (Date.parse(packet.admission) < coveredFrom.getTime()) findings.push({
        kind: "Policy", title: "Pre-existing condition waiting period", detail: "Check the 36-month continuous coverage requirement and credited prior coverage.",
        clause: "Section C.1.1 (Excl01)", quote: "36months of continuous coverage", page: 9, confidence: 90
      });
    }
    const waitMonths = /cataract/i.test(packet.diagnosis) ? 24 : /joint replacement|knee replacement/i.test(packet.diagnosis) ? 36 : 0;
    const eligible = new Date(packet.policyStart);
    eligible.setUTCMonth(eligible.getUTCMonth() + waitMonths);
    if (waitMonths && Date.parse(packet.admission) < eligible.getTime() && !packet.accidental) {
      findings.push({ kind: "Policy", title: "Specific ailment waiting period", detail: "Check " + waitMonths + " months of continuous coverage and any portability credit.", clause: "Section C.1.3 (Excl02)", quote: "24/36 months", page: 10, confidence: 90 });
    }
    if (days >= 0 && days < 30 && packet.accidental !== true && packet.priorCoverage !== true) {
      findings.push({ kind: "Policy", title: "Initial waiting period", detail: "Admission is " + days + " days from policy start. Verify accident and continuous-cover exceptions.", clause: "Section C.1.2 (Excl03)", page: 9, quote: "any illness within 30 days", confidence: 90 });
    }
  }
  if (retail && packet.roomDaily !== undefined && packet.sumInsured !== undefined) {
    const cap = Math.min(Math.floor(packet.sumInsured * 2 / 100), 500000);
    if (packet.roomDaily > cap) {
      const excessPercent = Number((100 * (packet.roomDaily - cap) / packet.roomDaily).toFixed(2));
      findings.push({ kind: "Policy", title: "Room rent above policy limit", detail: rupees(packet.roomDaily) + "/day billed against " + rupees(cap) + "/day. The excess is " + excessPercent + "%. Verify differential billing before applying it to associated charges.", clause: "Section B.1.1, item i and note 2", page: 7, quote: "Rs.5000/-, per day", confidence: 100 });
    }
  }
  if (packet.type === "DISCHARGE" && !packet.discharge) {
    findings.push({ kind: "Documents", title: "Discharge date missing", detail: "Supply the final discharge date and rerun the pre-check.", confidence: 100 });
    return { findings, route: "Hospital action required", confidence: 100, estimate: null };
  }
  // Length of stay against the reference guideline table; a documented complication justifies a longer stay.
  const guideline = packet.discharge ? findStayGuideline(packet.diagnosis, packet.procedure, packet.icd10) : undefined;
  if (guideline && packet.discharge) {
    const nights = stayNights(packet.admission, packet.discharge);
    if (nights > guideline.reviewAbove && !guideline.exceptions.test(packet.course ?? "")) {
      const [low, high] = guideline.typical;
      findings.push({ kind: "Clinical", title: "Review extended stay",
        detail: nights + " night" + (nights === 1 ? "" : "s") + " for " + guideline.condition.toLowerCase() + ". " +
          (guideline.dayCare ? "This is usually a day-care procedure." : "Uncomplicated stays are usually " + low + "–" + high + " nights.") +
          " Request the clinical course or a note documenting complications.",
        evidence: "Length-of-stay table · " + guideline.condition + " (" + guideline.icd10.join(", ") + ")",
        reference: "Reference stay " + low + "–" + high + " nights; review above " + guideline.reviewAbove + ". Validate against the insurer's clinical guideline.",
        confidence: 80 });
    }
  }
  const seen = new Map<string, number>();
  packet.lines.forEach((line, index) => {
    const evidence = "Bill line " + (index + 1);
    if (retail && normalize(line.name) === "attendant charges") findings.push({ kind: "Billing", title: "Listed non-payable charge", detail: line.name, evidence, clause: "Annexure A · List I, item 24", quote: "ATTENDANT CHARGES", page: 22, proposed: line.amount, confidence: 100 });
    else if (retail) {
      const item = nonPayableItems.find(([pattern]) => pattern.test(line.name));
      if (item) findings.push({ kind: "Billing", title: "Listed non-payable charge", detail: line.name + " · listed as “" + item[1] + "”", evidence,
        clause: "Annexure A · List I", quote: item[1], page: 22, proposed: line.amount, confidence: 90 });
    }
    if (line.benchmark && line.amount * 10 > line.benchmark * 18) findings.push({ kind: "Billing", title: "Above benchmark tariff", detail: "This line exceeds 1.8 times the supplied comparable tariff.", evidence, confidence: 85 });
    if (/ICU/i.test(line.name) && /general ward only/i.test(packet.course ?? "")) findings.push({ kind: "Billing", title: "ICU charge conflicts with clinical course", detail: packet.course!, evidence, proposed: line.amount, confidence: 95 });
    const key = [normalize(line.name), line.date, line.amount].join("|");
    const original = seen.get(key);
    if (original !== undefined) findings.push({ kind: "Billing", title: "Possible duplicate: " + line.name, detail: "Confirm whether both services were provided.", evidence: "Bill lines " + (original + 1) + " and " + (index + 1), confidence: 100, proposed: line.amount });
    else seen.set(key, index);
    if (line.date < packet.admission || (packet.discharge && line.date > packet.discharge)) {
      findings.push({ kind: "Billing", title: "Service outside admission dates", detail: line.name + " · " + line.date, evidence: "Bill line " + (index + 1), confidence: 100 });
    }
  });
  const total = packet.lines.reduce((sum, line) => sum + line.amount, 0);
  if (packet.type === "DISCHARGE" && (!packet.lines.length || total !== packet.declared)) {
    findings.push({ kind: "Billing", title: "Bill totals need reconciliation", detail: "Line items total " + rupees(total) + "; declared bill " + rupees(packet.declared) + ".", evidence: "Itemized bill", confidence: 100 });
  }
  const costFindings = findings.filter((finding) => finding.proposed !== undefined);
  const hasUnresolved = findings.some((finding) => finding.proposed === undefined && finding.title !== "Co-payment applies");
  const hasOverlap = new Set(costFindings.map((finding) => finding.evidence)).size !== costFindings.length ||
    (costFindings.length > 1 && costFindings.some((finding) => finding.title.startsWith("Possible duplicate")));
  const admissible = Math.max(0, packet.declared - costFindings.reduce((sum, finding) => sum + finding.proposed!, 0));
  const estimate = hasUnresolved || hasOverlap ? null : admissible - (retail ? Math.round(admissible * 0.05) : 0);
  return { findings, route: findings.length ? "Needs review" : "Fast-track ready",
    confidence: findings.length ? Math.min(...findings.map((finding) => finding.confidence)) : 96,
    estimate };
}

export function audit(actor: string, action: string, detail: string): Audit {
  return { at: new Date().toISOString(), actor, action, detail };
}

export function decide(claim: Claim, decision: Decision, note: string, amount: number, patientReason: string, actor = "Reviewer", citation?: string): Claim {
  if (claim.status !== "Submitted") throw new Error("This claim is no longer awaiting review.");
  if (!note.trim()) throw new Error("Enter a rationale.");
  if (decision !== "Approve" && !patientReason.trim()) throw new Error("Enter a patient-facing explanation or query.");
  if (decision === "Reject" && (!citation || !claim.analysis?.findings.some((finding) => finding.clause === citation))) {
    throw new Error("Select a cited policy finding to support the rejection.");
  }
  if (decision === "Partial approve" && (!Number.isSafeInteger(amount) || amount <= 0 || amount >= claim.packet.declared)) {
    throw new Error("Enter an approved amount between zero and the claim total.");
  }
  const approved = decision === "Raise query" ? undefined : decision === "Reject" ? 0 : decision === "Approve" ? claim.packet.declared : amount;
  const status = decision === "Raise query" ? "Queried" : decision === "Reject" ? "Rejected" : "Approved";
  const details = [note.trim(), approved !== undefined ? "Approved amount " + rupees(approved) : undefined,
    decision === "Reject" ? citation : undefined, decision === "Raise query" ? patientReason.trim() : undefined];
  return { ...claim, status, approved, patientReason: patientReason.trim(), query: decision === "Raise query" ? patientReason.trim() : undefined,
    audit: [...claim.audit, audit(actor, decision, details.filter(Boolean).join(" · "))] };
}

export function journey(claim: Claim) {
  switch (claim.status) {
    case "Hospital action required": return { owner: "Hospital", next: "Correct the claim packet", reason: claim.analysis?.findings[0]?.title ?? "Documents need attention" };
    case "Ready to submit": return { owner: "Hospital", next: "Submit to insurer", reason: "Pre-check complete" };
    case "Queried": return { owner: "Hospital", next: "Respond to the insurer", reason: claim.query ?? "The reviewer requested clarification" };
    case "Submitted": return { owner: "Insurer reviewer", next: "Review and make a decision", reason: claim.analysis?.route === "Fast-track ready" ? "Awaiting sign-off" : "Findings need review" };
    case "Approved":
    case "Rejected": return { owner: "Completed", next: "View claim decision", reason: "The insurer issued a decision" };
    default: return { owner: "Hospital", next: "Run the document pre-check", reason: "Claim is being prepared" };
  }
}

export const editableStatuses: Claim["status"][] = ["Draft", "Ready to submit", "Hospital action required"];

/** Answer an admission question (e.g. "Was an implant used?"). The pre-check must run again afterwards. */
export function setCondition(claim: Claim, key: ConditionKey, value: boolean): Claim {
  if (!editableStatuses.includes(claim.status)) throw new Error("This claim can no longer be changed.");
  if (claim.packet[key] === value) return claim;
  return { ...claim, packet: { ...claim.packet, [key]: value }, status: "Draft", analysis: undefined,
    audit: [...claim.audit, audit("Hospital", "Admission detail updated", conditionQuestions[key].question + " " + (value ? "Yes" : "No"))] };
}

/** Statuses in which the hospital may still add, replace or remove documents. */
export const documentEditableStatuses: Claim["status"][] = ["Draft", "Ready to submit", "Hospital action required", "Queried"];

function assertDocumentsEditable(claim: Claim) {
  if (!documentEditableStatuses.includes(claim.status)) throw new Error("This claim has been submitted. Its documents can no longer be changed.");
}

/** Any document change makes an earlier pre-check stale, so the claim returns to Draft (an open query stays open). */
function afterDocumentChange(claim: Claim, documents: DocumentKind[], uploads: Claim["uploads"], action: string, detail: string): Claim {
  const queried = claim.status === "Queried";
  return { ...claim, packet: { ...claim.packet, documents }, uploads, status: queried ? "Queried" : "Draft",
    analysis: queried ? claim.analysis : undefined, audit: [...claim.audit, audit("Hospital", action, detail)] };
}

/** Attach a document file without AI extraction (used when no hosted extraction is configured). */
export function attachDocument(claim: Claim, kind: DocumentKind, name: string): Claim {
  assertDocumentsEditable(claim);
  return afterDocumentChange(claim, [...new Set([...claim.packet.documents, kind])],
    [...(claim.uploads ?? []).filter((file) => file.kind !== kind), { name, kind }], "Document attached", kind + " · " + name);
}

/** Remove a wrongly uploaded document so it can be uploaded again. */
export function removeDocument(claim: Claim, kind: DocumentKind): Claim {
  assertDocumentsEditable(claim);
  return afterDocumentChange(claim, claim.packet.documents.filter((item) => item !== kind),
    (claim.uploads ?? []).filter((file) => file.kind !== kind), "Document removed", kind);
}

export function respondToQuery(claim: Claim, response: string): Claim {
  if (claim.status !== "Queried" || !response.trim()) throw new Error("Enter a response to an open insurer query.");
  return { ...claim, status: "Draft", analysis: undefined, query: undefined, patientReason: undefined,
    audit: [...claim.audit, audit("Hospital", "Responded to insurer query", response.trim())] };
}
