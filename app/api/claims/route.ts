import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { analyze, audit, conditionQuestions, decide, decisions, documentKinds, packetSchema, removeDocument, setCondition, type Claim, type ConditionKey, type Packet } from "@/lib/claims";
import { extractPacket, type Attachment } from "@/lib/extract";
import { samples } from "@/lib/samples";
import { respondToQuery } from "@/lib/claims";
import { patientView, visibleToPatient } from "@/lib/patient";

export const maxDuration = 120;
const labels = { hospital: "Hospital Desk", reviewer: "Reviewer Workbench", patient: "Patient Portal" } as const;
type Role = keyof typeof labels;
type Store = Awaited<ReturnType<typeof authorize>>["db"];
type RecordRow = { id: string; payload: Claim; revision: number; files: Attachment[]; pending_extraction: boolean; analysis_token: string | null; analysis_started: string | null };
const roleColumn = { hospital: "hospital_user", reviewer: "reviewer_user", patient: "patient_user" };
const fileExtension = /\.(pdf|png|jpe?g)$/i;
const editable = ["Draft", "Ready to submit", "Hospital action required", "Queried"];
const claimId = z.string().regex(/^CLM-[A-Z0-9-]{3,64}$/);
const name = z.string().trim().min(1).max(200);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sample"), sampleId: claimId }),
  z.object({ action: z.literal("upload"), name: name.regex(fileExtension) }),
  z.object({ action: z.literal("register"), id: claimId.optional(), path: z.string().max(160), name: name.regex(fileExtension), kind: z.enum(documentKinds), type: z.enum(["PRE_AUTH", "DISCHARGE"]) }),
  z.object({ action: z.literal("packet"), id: claimId.optional(), packet: packetSchema, title: name }),
  z.object({ action: z.literal("remove"), id: claimId, kind: z.enum(documentKinds) }),
  z.object({ action: z.literal("condition"), id: claimId, key: z.enum(Object.keys(conditionQuestions) as [ConditionKey, ...ConditionKey[]]), value: z.boolean() }),
  z.object({ action: z.literal("analyze"), id: claimId }),
  z.object({ action: z.literal("submit"), id: claimId }),
  z.object({ action: z.literal("respond"), id: claimId, response: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("review"), id: claimId, decision: z.enum(decisions), note: z.string().max(1000), reason: z.string().max(500), amount: z.number().int(), citation: z.string().max(250).optional() })
]);

class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function fail(message: string, status = 400): never { throw new RequestError(message, status); }

async function authorize(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail("Hosted storage is unavailable.", 503);
  const token = request.headers.get("authorization")?.match(/^Bearer ([^ ]+)$/i)?.[1];
  if (!token) fail("Sign in to continue.", 401);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) fail("Your session has expired. Sign in again.", 401);
  const { data: profile, error } = await db.from("claim_profiles").select("role").eq("user_id", user.id).maybeSingle();
  if (error) fail("Claim access could not be checked.", 503);
  const role = profile?.role as Role | undefined;
  if (!role || !(role in labels)) fail("This account has no assigned claim role.", 403);
  return { db, user, role };
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function handle(error: unknown) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: "The request contains invalid claim data." }, 400);
  return json({ error: "The request failed. Please retry." }, 500);
}

export async function GET(request: Request) {
  try {
    const { db, user, role } = await authorize(request);
    const url = new URL(request.url);
    const claim = url.searchParams.get("id");
    if (claim) {
      if (role === "patient" || !claimId.safeParse(claim).success) fail("Claim not found.", 404);
      const { data, error } = await db.from("claim_records")
        .select("payload,files,analysis_stage").eq("id", claim).eq(roleColumn[role], user.id).maybeSingle();
      if (error) fail("Claim data is unavailable.", 503);
      if (!data || (role === "reviewer" && !["Submitted", "Queried", "Approved", "Rejected"].includes((data.payload as Claim).status))) {
        fail("Claim not found.", 404);
      }
      const document = url.searchParams.get("document");
      if (!document) return json({ stage: data.analysis_stage });
      const attachment = (data.files as Attachment[]).find((item) => item.name === document);
      if (!attachment) fail("Source document not found.", 404);
      const { data: signed, error: signingError } = await db.storage.from("claim-documents").createSignedUrl(attachment.path, 60);
      if (signingError) fail("The source document could not be opened.", 503);
      return json({ url: signed.signedUrl });
    }
    let query = db.from("claim_records").select("payload").eq(roleColumn[role], user.id).order("created_at", { ascending: false });
    if (role === "reviewer") query = query.in("payload->>status", ["Submitted", "Queried", "Approved", "Rejected"]);
    const { data, error } = await query.limit(100);
    if (error) fail("Claims could not be loaded.", 503);
    const claims = (data ?? []).map((row) => row.payload as Claim);
    if (role !== "patient") return json({ role: labels[role], claims, patients: [] });
    const patients = claims.filter(visibleToPatient).map(patientView);
    return json({ role: labels[role], claims: [], patients });
  } catch (error) { return handle(error); }
}

function draft(id: string, title: string, packet: Packet): Claim {
  return { id, name: title, packet, status: "Draft", audit: [] };
}

async function addClaim(db: Store, userId: string, claim: Claim, files: Attachment[] = []) {
  claim = { ...claim, revision: 0 };
  const { error } = await db.from("claim_records").insert({
    id: claim.id, hospital_user: userId, reviewer_user: process.env.DEMO_REVIEWER_USER_ID || null,
    patient_user: process.env.DEMO_PATIENT_USER_ID || null, payload: claim, files, pending_extraction: files.length > 0
  });
  if (error) fail("Could not create the claim. Check the account configuration and retry.", 409);
  return claim;
}

async function commit(db: Store, row: RecordRow, userId: string, next: Claim, files = row.files, pending = row.pending_extraction) {
  next = { ...next, revision: row.revision + 1 };
  const event = next.audit.at(-1);
  if (!event) throw new Error("Missing audit event");
  const { data, error } = await db.rpc("commit_claim", {
    claim_id: row.id, expected_revision: row.revision, expected_token: row.analysis_token,
    next_payload: next, next_files: files, extract_pending: pending,
    actor: userId, audit_action: event.action, audit_detail: event.detail
  });
  if (error) fail("Could not save the claim. Retry in a moment.", 503);
  if (!data) fail("This claim changed. Reload it before trying again.", 409);
  return next;
}

function newId() { return "CLM-" + crypto.randomUUID().toUpperCase(); }

export async function POST(request: Request) {
  try {
    const { db, user, role } = await authorize(request);
    const body = await request.json();
    const action = actionSchema.parse(body);
    if (role !== (action.action === "review" ? "reviewer" : "hospital")) fail("This role cannot perform that action.", 403);
    const bucket = db.storage.from("claim-documents");
    if (action.action === "upload") {
      const path = user.id + "/" + crypto.randomUUID() + action.name.match(fileExtension)![0].toLowerCase();
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) fail("Could not authorize the upload. Check the private bucket configuration.", 503);
      return json({ path, token: data.token });
    }
    if (action.action === "sample") {
      const sample = samples.find((item) => item.id === action.sampleId);
      if (!sample) fail("Sample claim not found.", 404);
      const id = sample.id + "-" + user.id.replaceAll("-", "").toUpperCase();
      const { data, error } = await db.from("claim_records").select("payload").eq("id", id).eq("hospital_user", user.id).maybeSingle();
      if (error) fail("The sample could not be loaded.", 503);
      return json(data?.payload ?? await addClaim(db, user.id, { ...sample, id }));
    }
    let row: RecordRow | null = null;
    if (action.id) {
      const { data, error } = await db.from("claim_records").select("id,payload,revision,files,pending_extraction,analysis_token,analysis_started").eq("id", action.id).eq(roleColumn[role], user.id).maybeSingle();
      if (error) fail("The claim could not be loaded.", 503);
      if (!data) fail("Claim not found.", 404);
      row = data as RecordRow;
      if (row.revision !== body.expectedRevision) fail("The claim has changed. Refresh and inspect the current packet before continuing.", 409);
      if (row.analysis_token && Date.now() - Date.parse(row.analysis_started ?? "") < 120_000) fail("This claim is already being analyzed.", 409);
      if (role === "hospital" && !editable.includes(row.payload.status)) fail("This claim is no longer editable.", 409);
    }
    if (action.action === "register") {
      const prefix = user.id + "/";
      const base = action.path.slice(prefix.length);
      if (!action.path.startsWith(prefix) || !/^[0-9a-f-]{36}\.(pdf|png|jpe?g)$/i.test(base)) fail("Invalid upload path.", 403);
      const { data, error } = await bucket.info(action.path);
      if (error || !data) fail("The uploaded document was not found.", 404);
      const attachment = { path: action.path, name: action.name, kind: action.kind };
      const previous = row?.payload;
      const packet: Packet = previous?.packet ?? {
        type: action.type, documents: [], admission: "", patient: "", diagnosis: "", declared: 0, lines: []
      };
      const next = { ...draft(row?.id ?? newId(), previous?.name ?? "New claim packet", packet),
        audit: [...(previous?.audit ?? []), audit("Hospital", "Document registered", action.kind)] };
      const files = [...(row?.files.filter((file) => file.kind !== action.kind) ?? []), attachment];
      next.uploads = files.map(({ name, kind }) => ({ name, kind }));
      return json(row ? await commit(db, row, user.id, next, files, true) : await addClaim(db, user.id, next, files));
    }
    if (action.action === "packet") {
      const next = { ...draft(row?.id ?? newId(), action.title, action.packet),
        uploads: row?.payload.uploads,
        audit: [...(row?.payload.audit ?? []), audit("Hospital", "Structured packet imported", "Ready for pre-check")] };
      return json(row ? await commit(db, row, user.id, next, row.files, false) : await addClaim(db, user.id, next));
    }
    if (!row) fail("Claim not found.", 404);
    const claim = row.payload;
    if (action.action === "remove") {
      const file = row.files.find((item) => item.kind === action.kind);
      if (!file) fail("That document has no uploaded file to remove.", 404);
      let next: Claim;
      try { next = removeDocument(claim, action.kind); }
      catch (failure) { fail(failure instanceof Error ? failure.message : "This claim can no longer be changed.", 409); }
      const files = row.files.filter((item) => item.kind !== action.kind);
      // Remaining files are read again on the next pre-check, so the claim reflects only current documents.
      const saved = await commit(db, row, user.id, next, files, files.length > 0);
      await bucket.remove([file.path]).catch(() => undefined);
      return json(saved);
    }
    if (action.action === "condition") {
      let next: Claim;
      try { next = setCondition(claim, action.key, action.value); }
      catch (failure) { fail(failure instanceof Error ? failure.message : "This claim can no longer be changed.", 409); }
      return json(next === claim ? claim : await commit(db, row, user.id, next));
    }
    if (action.action === "respond") {
      if (claim.status !== "Queried") fail("This claim has no open insurer query.", 409);
      return json(await commit(db, row, user.id, respondToQuery(claim, action.response)));
    }
    if (action.action === "analyze") {
      if (claim.status === "Queried") fail("Respond to the insurer query or attach a correction first.", 409);
      const analysisToken = crypto.randomUUID();
      const update = db.from("claim_records").update({ analysis_token: analysisToken, analysis_started: new Date().toISOString(), analysis_stage: 0 }).eq("id", row.id).eq("revision", row.revision);
      const { data, error } = await (row.analysis_token ? update.eq("analysis_token", row.analysis_token) : update.is("analysis_token", null)).select("id").maybeSingle();
      if (error) fail("Analysis could not start. Retry in a moment.", 503);
      if (!data) fail("This claim changed or is already being analyzed.", 409);
      row.analysis_token = analysisToken;
      try {
        const packet = row.pending_extraction ? await extractPacket(claim.packet, row.files, async (path) => {
          const { data: blob, error: failure } = await bucket.download(path);
          if (failure || !blob) throw new Error("A claim document could not be downloaded. Retry the analysis.");
          return blob;
        }) : packetSchema.parse(claim.packet);
        await db.from("claim_records").update({ analysis_stage: 1 }).eq("id", row.id).eq("analysis_token", analysisToken);
        // The hospital's other claims, to spot a repeat submission of the same admission.
        const { data: siblings } = await db.from("claim_records").select("id,payload")
          .eq("hospital_user", user.id).neq("id", row.id).order("created_at", { ascending: false }).limit(300);
        const others = (siblings ?? []).map((item) => ({ id: item.id as string, status: (item.payload as Claim).status, packet: (item.payload as Claim).packet }));
        const analysis = analyze(packet, others);
        const cited = analysis.findings.filter((finding) => finding.clause);
        if (cited.length && packet.policyUin) {
          const { data, error } = await db.from("policy_clauses").select("section,page,excerpt")
            .eq("policy_uin", packet.policyUin).in("section", cited.map((finding) => finding.clause!));
          if (error) fail("Policy evidence could not be loaded. Retry the analysis.", 503);
          // Prefer the catalogued excerpt; clauses not yet in the catalog keep the rule engine's own quote and page.
          for (const finding of cited) {
            const source = data.find((item) => item.section === finding.clause);
            if (source) { finding.quote = source.excerpt; finding.page = source.page; }
          }
        }
        if (row.files.length && analysis.route === "Fast-track ready") {
          analysis.route = "Needs review";
          analysis.confidence = 80;
          analysis.estimate = null;
          analysis.findings.push({ kind: "Documents", title: "Verify extracted fields", detail: "Compare the extracted values with the source documents before sign-off.", confidence: 80 });
        }
        return json(await commit(db, row, user.id, { ...claim, packet, analysis,
          status: analysis.route === "Hospital action required" ? analysis.route : "Ready to submit",
          audit: [...claim.audit, audit("AI copilot", "Pre-check complete", analysis.route)] }, row.files, false));
      } catch (failure) {
        await db.from("claim_records").update({ analysis_token: null, analysis_started: null, analysis_stage: null }).eq("id", row.id).eq("analysis_token", analysisToken);
        if (failure instanceof RequestError) throw failure;
        fail(failure instanceof Error && !(failure instanceof z.ZodError) ? failure.message : "The packet is missing required fields.", 422);
      }
    }
    if (action.action === "submit") {
      if (claim.status !== "Ready to submit" || row.pending_extraction) fail("Run a successful pre-check first.", 409);
      return json(await commit(db, row, user.id, {
        ...claim, status: "Submitted", audit: [...claim.audit, audit("Hospital", "Submitted to insurer", "Awaiting reviewer decision")]
      }));
    }
    if (action.action === "review") {
      let next: Claim;
      try { next = decide(claim, action.decision, action.note, action.amount, action.reason, "Reviewer", action.citation); }
      catch (failure) { fail(failure instanceof Error ? failure.message : "Invalid decision.", 409); }
      return json(await commit(db, row, user.id, next));
    }
    return json({ error: "Unsupported action." }, 400);
  } catch (error) { return handle(error); }
}
