"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, Check, CircleAlert, CircleCheck, CircleDashed, ClipboardCheck, ClipboardList, Clock3, FileText, HeartPulse, Hospital, Inbox, KeyRound, ListChecks, LogOut, Menu, MessageSquare, Minus, ShieldCheck, Trash2, Upload, Wallet, X } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { analyze, attachDocument, audit, conditionQuestions, decide, decisions, documentEditableStatuses, documentPlan, findingKinds, editableStatuses, journey, removeDocument, packetSchema, policyUrl, respondToQuery, rupees, setCondition, stages, type Claim, type ConditionKey, type Decision, type DocumentKind, type DocumentRequirement } from "@/lib/claims";
import { samples } from "@/lib/samples";
import { readBill } from "@/lib/csv";
import { patientView, visibleToPatient, type PatientClaim } from "@/lib/patient";
import PatientQuestions from "./patient-questions";
import LoginScreen from "./login-screen";

const roles = ["Hospital Desk", "Reviewer Workbench", "Patient Portal"] as const;
type Role = typeof roles[number];
const localKey = "cashless-claims-demo-v1";
const defaultClaim = samples[1];
const deskViews = [
  { id: "all", label: "Active Workbench", icon: ListChecks },
  { id: "PRE_AUTH", label: "Pre-Authorizations", icon: ClipboardList },
  { id: "DISCHARGE", label: "Discharge & Enhancements", icon: Hospital },
  { id: "query", label: "Query & RFI Queue", icon: Inbox }
] as const;
type DeskView = typeof deskViews[number]["id"];

function matchesView(claim: Claim, view: DeskView) {
  return view === "all" || (view === "query" ? claim.status === "Queried" : claim.packet.type === view);
}


export default function Workspace({ hosted }: { hosted: boolean }) {
  const [client] = useState(() => hosted ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!) : null);
  const [role, setRole] = useState<Role>(roles[0]);
  const [claims, setClaims] = useState<Claim[]>(hosted ? [] : [defaultClaim]);
  const [patients, setPatients] = useState<PatientClaim[]>([]);
  const [id, setId] = useState(hosted ? "" : defaultClaim.id);
  const [access, setAccess] = useState("");
  const signedInUser = useRef<string | null>(null);
  const [roleLoaded, setRoleLoaded] = useState(!hosted);
  const [ready, setReady] = useState(false);
  const [judgeRoles, setJudgeRoles] = useState<string[]>([]);
  useEffect(() => {
    if (!hosted) return;
    fetch("/api/judge", { cache: "no-store" }).then((response) => response.json()).then((data) => setJudgeRoles(data.roles ?? [])).catch(() => setJudgeRoles([]));
  }, [hosted]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState(-1);
  const [failedPrecheck, setFailedPrecheck] = useState("");
  const [filter, setFilter] = useState("All");
  const [deskView, setDeskView] = useState<DeskView>("all");
  const [tab, setTab] = useState("Policy");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{id: string; revision: number} | null>(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [citation, setCitation] = useState("");
  const [amount, setAmount] = useState("");
  const [showAudit, setShowAudit] = useState(false);
  const [claimType, setClaimType] = useState<Claim["packet"]["type"]>("DISCHARGE");
  const [queryReply, setQueryReply] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [menuOpen]);
  useEffect(() => { setQueryReply(""); }, [id]);

  async function request<T>(token: string, body?: object, query = ""): Promise<T> {
    const user = signedInUser.current;
    const target = body && "id" in body ? claims.find((item) => item.id === body.id) : undefined;
    const response = await fetch("/api/claims" + query, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify({ expectedRevision: target?.revision ?? 0, ...body }) : undefined
    });
    const data = await response.json();
    if (signedInUser.current !== user) throw new Error("Your session has changed. Reload the current claim.");
    if (!response.ok) throw new Error(data.error ?? "The server could not complete the request.");
    return data;
  }

  useEffect(() => {
    if (!client) {
      try {
        const saved = localStorage.getItem(localKey);
        if (saved) {
          const stored = JSON.parse(saved) as Claim[];
          if (Array.isArray(stored) && stored.length) { setClaims(stored); setId(stored[0].id); }
        }
      } catch { /* A clean sample still works when storage is unavailable. */ }
      setReady(true);
      return;
    }
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user.id ?? null;
      if (signedInUser.current !== nextUser) {
        signedInUser.current = nextUser;
        setClaims([]); setPatients([]); setId(""); setDecision(null); setShowAudit(false); setError(""); setRoleLoaded(false);
      }
      setAccess(session?.access_token ?? "");
      setUserEmail(session?.user.email ?? "");
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, [client]);

  useEffect(() => {
    if (!hosted && ready) {
      try { localStorage.setItem(localKey, JSON.stringify(claims)); } catch { /* Storage is optional for the local demo. */ }
    }
  }, [claims, hosted, ready]);

  useEffect(() => {
    if (!access) return;
    let current = true;
    let initialized = false;
    const refresh = () => request<{ role: Role; claims: Claim[]; patients: PatientClaim[] }>(access).then((data) => {
      if (!current) return;
      setRole(data.role);
      setRoleLoaded(true);
      setClaims(data.claims);
      setPatients(data.patients);
      const preserveNew = initialized;
      initialized = true;
      setId((selected) => (!selected && preserveNew) || [...data.claims, ...data.patients].some((item) => item.id === selected)
        ? selected : (data.claims[0]?.id ?? data.patients[0]?.id ?? ""));
    }).catch((failure: Error) => { if (current) setError(failure.message); });
    void refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 10000);
    return () => { current = false; window.clearInterval(timer); };
  }, [access]);

  const queue = claims.filter((item) => ["Submitted", "Queried", "Approved", "Rejected"].includes(item.status));
  const deskClaims = claims.filter((item) => matchesView(item, deskView));
  const visible = queue.filter((item) => matchesView(item, deskView) && (filter === "All" || item.analysis?.route === filter));
  const selected = deskClaims.find((item) => item.id === id);
  const claim = role === roles[1] ? visible.find((item) => item.id === id) ?? visible[0] : selected;
  const patientClaims = hosted ? patients : claims.filter(visibleToPatient).map(patientView);
  const activePatient = patientClaims.find((item) => item.id === id) ?? patientClaims[0];
  const info = claim && journey(claim);
  const lastEvent = claim?.audit.at(-1)?.at;
  const minutes = lastEvent ? Math.max(0, Math.floor((Date.now() - Date.parse(lastEvent)) / 60000)) : 0;
  const currentType = selected?.packet.type ?? claimType;
  const plan = documentPlan(selected?.packet ?? { type: currentType });
  const required = plan.filter((item) => item.level === "required").map((item) => item.kind);
  const documents = new Set([...(selected?.packet.documents ?? []), ...(selected?.uploads?.map((file) => file.kind) ?? [])]);
  const attached = required.filter((kind) => documents.has(kind)).length;
  const canEditConditions = !!selected && editableStatuses.includes(selected.status) && !busy;
  const docInput = useRef<HTMLInputElement>(null);
  const packetInput = useRef<HTMLInputElement>(null);
  const kindRef = useRef<DocumentKind | null>(null);
  const canPrecheck = selected && ["Draft", "Ready to submit", "Hospital action required"].includes(selected.status);
  // Hosted: a first upload can start a new claim. Locally, files attach to the selected claim.
  const canUpload = !busy && (selected ? documentEditableStatuses.includes(selected.status) : hosted);
  // One primary action that follows the claim: run the pre-check, then submit.
  const claimReady = selected?.status === "Ready to submit";
  const missingCount = required.length - attached;
  const primaryLabel = busy === "Submitting claim" ? "Submitting…" : busy === "Running pre-check" ? "Running pre-check…"
    : claimReady ? "Submit to insurer" : selected && failedPrecheck === selected.id ? "Retry pre-check" : selected?.analysis ? "Re-run pre-check" : "Run pre-check";
  const primaryDisabled = !!busy || (claimReady ? false : !canPrecheck);
  const primaryAction = () => { if (!selected) return; if (claimReady) submit(selected); else if (canPrecheck) precheck(selected); };
  const hint = !selected ? "Upload a document or load a sample to begin."
    : selected.status === "Hospital action required" ? "Fix the items above, then re-run the pre-check."
    : selected.status === "Queried" ? "Answer the insurer’s query above, then re-run the pre-check."
    : ["Submitted", "Approved", "Rejected"].includes(selected.status) ? "This claim has been sent to the insurer."
    : claimReady ? "Pre-check complete. Review the results, then submit to the insurer."
    : !selected.analysis && missingCount > 0 ? missingCount + " required document" + (missingCount === 1 ? "" : "s") + " still missing. You can run the pre-check anyway to see everything that needs attention."
    : "";

  function save(item: Claim) {
    setClaims((prev) => prev.some((old) => old.id === item.id)
      ? prev.map((old) => old.id === item.id ? item : old) : [...prev, item]);
    setId(item.id);
    if (role === roles[0] && !matchesView(item, deskView)) setDeskView("all");
  }

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try { await action(); } catch (failure) { setError(failure instanceof Error ? failure.message : "The request failed."); }
    finally { setBusy(""); setProgress(-1); }
  }

  function chooseRole(next: Role) { setError(""); setDecision(null); setShowAudit(false); setFilter("All"); setDeskView("all"); setRole(next); }

  function chooseDeskView(next: DeskView) {
    setDeskView(next);
    setFilter("All");
    setTab("Policy");
    setError("");
    const candidates = role === roles[1] ? queue : claims;
    setId((current) => {
      if (candidates.some((item) => item.id === current && matchesView(item, next))) return current;
      return candidates.find((item) => matchesView(item, next))?.id ?? "";
    });
    if (next === "PRE_AUTH" || next === "DISCHARGE") setClaimType(next);
  }

  function loadSample(sampleId: string) {
    const item = samples.find((sample) => sample.id === sampleId);
    if (!item) return;
    setDeskView("all");
    const existing = claims.find((entry) => entry.id === sampleId);
    if (existing) { setId(existing.id); return; }
    void run("Loading sample", async () => save(hosted ? await request<Claim>(access, { action: "sample", sampleId }) : item));
  }

  function precheck(item: Claim) {
    setFailedPrecheck("");
    void run("Running pre-check", async () => {
      if (hosted) {
        setProgress(0);
        let active = true;
        const poll = window.setInterval(() => {
          void request<{ stage: number | null }>(access, undefined, "?id=" + encodeURIComponent(item.id))
            .then(({ stage }) => { if (active && stage !== null) setProgress(stage); }).catch(() => {});
        }, 1200);
        try { save(await request<Claim>(access, { action: "analyze", id: item.id })); }
        catch (failure) { setFailedPrecheck(item.id); throw failure; }
        finally { active = false; window.clearInterval(poll); }
        return;
      }
      for (let step = 0; step < stages.length; step++) {
        setProgress(step);
        await new Promise((resolve) => setTimeout(resolve, 210));
      }
      const analysis = analyze(item.packet, claims.filter((other) => other.id !== item.id));
      save({ ...item, analysis, status: analysis.route === "Hospital action required" ? analysis.route : "Ready to submit",
        audit: [...item.audit, audit("AI copilot", "Pre-check complete", analysis.route)] });
    });
  }

  function submit(item: Claim) {
    void run("Submitting claim", async () => save(hosted
      ? await request<Claim>(access, { action: "submit", id: item.id })
      : { ...item, status: "Submitted", audit: [...item.audit, audit("Hospital", "Submitted to insurer", "Awaiting reviewer decision")] }));
  }

  function upload(file: File, kind?: DocumentKind) {
    void run("Uploading " + file.name, async () => {
      if (!/\.(json|csv|pdf|png|jpe?g)$/i.test(file.name) || file.size === 0 || file.size > 20 * 1024 * 1024) throw new Error("Choose a PDF, PNG, JPG, JSON, or CSV up to 20 MB.");
      if (selected && !["Draft", "Ready to submit", "Hospital action required", "Queried"].includes(selected.status)) throw new Error("Select a draft or start a new claim.");
      let packet = selected?.packet;
      const title = selected?.name ?? file.name.replace(/\.[^.]+$/, "");
      if (/\.json$/i.test(file.name)) packet = packetSchema.parse(JSON.parse(await file.text()));
      else if (/\.csv$/i.test(file.name)) {
        if (!packet) throw new Error("Load a sample or upload a claim JSON before adding a bill CSV.");
        packet = packetSchema.parse({ ...packet, lines: readBill(await file.text()), documents: Array.from(new Set([...packet.documents, "Itemized bill"])) });
      } else {
        if (!kind) throw new Error("Use the Upload button on a document row so the app knows which document this is.");
        if (!client) {
          // No hosted storage or extraction: attach the file to the claim as provided.
          if (!selected) throw new Error("Choose a claim or import a claim packet before attaching documents.");
          save(attachDocument(selected, kind, file.name));
          return;
        }
        const ticket = await request<{ path: string; token: string }>(access, { action: "upload", name: file.name });
        const { error: failure } = await client.storage.from("claim-documents").uploadToSignedUrl(ticket.path, ticket.token, file);
        if (failure) throw new Error(failure.message);
        save(await request<Claim>(access, { action: "register", id: selected?.id, path: ticket.path, name: file.name, kind, type: selected?.packet.type ?? claimType }));
        return;
      }
      if (!packet) return;
      if (hosted) {
        save(await request<Claim>(access, { action: "packet", id: selected?.id, packet, title }));
        return;
      }
      save({ id: selected?.id ?? "CLM-" + crypto.randomUUID().slice(0, 6).toUpperCase(), name: title, packet, status: "Draft",
        audit: [...(selected?.audit ?? []), audit("Hospital", "Packet updated", file.name)] });
    });
  }

  function answerCondition(item: Claim, key: ConditionKey, value: boolean) {
    void run("Updating admission details", async () => save(hosted
      ? await request<Claim>(access, { action: "condition", id: item.id, key, value })
      : setCondition(item, key, value)));
  }

  function uploadFor(kind: DocumentKind) {
    kindRef.current = kind;
    docInput.current?.click();
  }

  function removeDoc(kind: DocumentKind) {
    if (!selected) return;
    const item = selected;
    void run("Removing " + kind.toLowerCase(), async () => save(hosted
      ? await request<Claim>(access, { action: "remove", id: item.id, kind })
      : removeDocument(item, kind)));
  }

  async function changePassword(password: string) {
    if (!client) return "Password changes need a signed-in account.";
    const { error: failure } = await client.auth.updateUser({ password });
    return failure ? failure.message : null;
  }

  function signOut() {
    setClaims([]); setPatients([]); setId(""); setDecision(null); setShowAudit(false);
    void client?.auth.signOut();
  }

  function dropOn(kind: DocumentKind, files: FileList) {
    if (busy) return;
    if (files.length > 1) { setError("Drop one file at a time."); return; }
    if (files[0]) upload(files[0], kind);
  }

  function openSource(claimId: string, document: string, page: number) {
    const viewer = window.open("about:blank", "_blank");
    if (!viewer) { setError("Allow pop-ups to open the source document."); return; }
    viewer.opener = null;
    void run("Opening source", async () => {
      try {
        const data = await request<{ url: string }>(access, undefined,
          "?" + new URLSearchParams({ id: claimId, document }));
        viewer.location.href = data.url + "#page=" + page;
      } catch (failure) { viewer.close(); throw failure; }
    });
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!claim || !decision) return;
    if (!reviewTarget || reviewTarget.id !== claim.id || reviewTarget.revision !== (claim.revision ?? 0)) {
      setDecision(null);
      setError("This claim changed while the decision was open. Review the current evidence before confirming.");
      return;
    }
    void run("Saving decision", async () => {
      const paise = Math.round(Number(amount) * 100);
      save(hosted ? await request<Claim>(access, { action: "review", id: claim.id, decision, note, amount: paise, reason, citation })
        : decide(claim, decision, note, paise, reason, "Reviewer", citation));
      setDecision(null);
    });
  }

  async function login(email: string, password: string) {
    if (!client) return;
    await run("Signing in", async () => {
      const { error: failure } = await client.auth.signInWithPassword({ email, password });
      if (failure) throw new Error(failure.message);
    });
  }

  async function judgeLogin(chosen: string) {
    if (!client) return;
    await run("Signing in", async () => {
      const response = await fetch("/api/judge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: chosen }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Judge sign-in failed.");
      const { error: failure } = await client.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
      if (failure) throw new Error(failure.message);
    });
  }

  if (hosted && !access) return <LoginScreen onSignIn={login} ready={ready} busy={!!busy} error={error} judgeRoles={judgeRoles} onJudge={judgeLogin}/>;

  return <>
    <header className="app-header">
      <div className="topbar">
        <button type="button" className="menu-toggle" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="app-nav"
          onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} aria-hidden="true"/> : <Menu size={20} aria-hidden="true"/>}</button>
        <div className="brand"><ShieldCheck size={20} aria-hidden="true"/><span>Cashless Claims Copilot</span></div>
        {!hosted && <nav className="role-nav" aria-label="Switch role">{roles.map((item) =>
          <button className={role === item ? "nav-active" : ""} key={item} onClick={() => chooseRole(item)} aria-current={role === item ? "page" : undefined}>{item}</button>)}</nav>}
        <ProfileMenu email={userEmail} role={role} hosted={hosted} onSignOut={signOut} onChangePassword={() => setShowPassword(true)}/>
      </div>
    </header>
    {hosted && !roleLoaded ? <main className="page" aria-live="polite">{error || "Loading assigned claims…"}</main> : <div className="app-frame">
    {/* On phones this becomes a drawer opened from the menu button; choosing an item closes it. */}
    <aside id="app-nav" className={"sidebar" + (menuOpen ? " open" : "")}
      onClick={(event) => { if ((event.target as HTMLElement).closest("a, button")) setMenuOpen(false); }}>
      {!hosted && <div className="drawer-roles" role="group" aria-label="Switch role">{roles.map((item) =>
        <button key={item} onClick={() => chooseRole(item)} aria-current={role === item ? "page" : undefined}>{item}</button>)}</div>}
      {role === roles[2] ? <nav className="side-links" aria-label="Patient portal sections">
        <a className="side-active" href="#claim-status"><HeartPulse size={19}/> Claim status</a>
        {activePatient && <><a href="#claim-timeline"><Clock3 size={19}/> Claim timeline</a>
          <a href="#claim-costs"><Wallet size={19}/> Cost breakdown</a>
          <a href="#claim-help"><MessageSquare size={19}/> Claim assistant</a></>}
      </nav> : <nav className="side-links" aria-label="Workbench views">
        {deskViews.map(({ id: view, label, icon: Icon }) =>
          <button className={deskView === view ? "side-active" : ""} key={view} onClick={() => chooseDeskView(view)}
            aria-pressed={deskView === view} disabled={!!busy}><Icon size={19} aria-hidden="true"/>{label}</button>)}
        <a href={policyUrl} target="_blank" rel="noreferrer"><ShieldCheck size={19} aria-hidden="true"/> Policy wording</a>
        {claim && <button onClick={() => setShowAudit(true)}><Wallet size={19} aria-hidden="true"/> Settlements &amp; Audit</button>}
      </nav>}
      <div className="sidebar-foot">
        <span className="who">{role}</span>
        {hosted
          ? <button className="side-signout" onClick={signOut}><LogOut size={18} aria-hidden="true"/> Sign out</button>
          : <a className="side-signout" href="/login"><LogOut size={18} aria-hidden="true"/> Sign out</a>}
      </div>
    </aside>
    {menuOpen && <div className="drawer-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)}/>}
    <main className="page">
      <div className={role === roles[0] ? "sr-only" : "page-title"}>
        <div><h1>{role}</h1><p>{role === roles[0] ? "Prepare and submit cashless hospitalization claims." :
          role === roles[1] ? "Review claim evidence and record a decision." : "Track your cashless hospital claim."}</p></div>
        {claim && role === roles[1] && <button className="secondary" onClick={() => setShowAudit(true)}><ClipboardCheck size={16}/> Audit trail</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {role === roles[0] && <>
        {claim && info && <Journey info={info} status={claim.status} minutes={minutes}/>}
        <div className="toolbar" role="group" aria-label="Claim selection">
          <label className="claim-control">Claim
            <select value={selected?.id ?? ""} onChange={(event) => setId(event.target.value)} disabled={!!busy}>
              <option value="">{deskView === "query" ? "No query selected" : "New claim"}</option>
              {deskClaims.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.packet.patient || item.name}</option>)}
            </select>
          </label>
          <label>Sample scenario
            <select value="" onChange={(event) => loadSample(event.target.value)} disabled={!!busy}>
              <option value="">Load a sample…</option>{samples.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}
            </select>
          </label>
          <div className="stage-field"><span id="stage-label">Stage</span>
            <div className="stage-toggle" role="group" aria-labelledby="stage-label">
              <button aria-pressed={currentType === "PRE_AUTH" && deskView !== "query"} disabled={!!busy} onClick={() => chooseDeskView("PRE_AUTH")}>Pre-authorization</button>
              <button aria-pressed={currentType === "DISCHARGE" && deskView !== "query"} disabled={!!busy} onClick={() => chooseDeskView("DISCHARGE")}>Final discharge</button>
            </div>
          </div>
        </div>
        {deskView === "query" && !selected ? <section className="panel empty-queue"><Inbox size={24}/><h2>No open insurer queries</h2>
          <p className="muted">Claims that need a hospital response appear here.</p></section> : <>
        <div className="hospital-grid">
          <section className="panel readiness" aria-labelledby="readiness-title">
            <div className="panel-head">
              <div>
                <h2 id="readiness-title">Handoff readiness</h2>
                <p className="panel-sub" role="status">{busy ? busy + "…" : selected
                  ? attached + " of " + required.length + " required documents attached" : "Add the required documents to start a claim"}</p>
              </div>
              {selected?.analysis && <Badge value={selected.analysis.route}/>}
            </div>
            <DocumentChecklist plan={plan} stage={currentType} claim={selected} documents={documents}
              attached={attached} total={required.length} hosted={hosted}
              canEdit={canEditConditions} canUpload={canUpload}
              onAnswer={answerCondition} onPick={uploadFor} onDropFiles={dropOn} onRemove={removeDoc}
              onImport={() => packetInput.current?.click()}
              exportHref={selected && !hosted ? "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(selected.packet, null, 2)) : undefined}
              exportName={selected ? selected.id + ".json" : undefined}/>
            {selected?.analysis && <section className="findings" aria-label="Pre-check results">
              <h3>Pre-check results</h3>
              {selected.analysis.findings.length
                ? <ul>{selected.analysis.findings.map((finding, index) => <li className="finding-item" key={index}>
                    <CircleAlert size={16} aria-hidden="true"/><div><strong>{finding.title}</strong><p>{finding.detail}</p></div></li>)}</ul>
                : <p className="muted">Required documents are present and the claim is ready for reviewer sign-off.</p>}
            </section>}
            {selected?.status === "Queried" && <form className="stack findings" onSubmit={(event) => {
              event.preventDefault();
              void run("Sending response", async () => save(hosted ?
                await request<Claim>(access, { action: "respond", id: selected.id, response: queryReply }) :
                respondToQuery(selected, queryReply)));
            }}>
              <h3>Insurer query</h3>
              <p className="notice">{selected.query}</p>
              <label>Hospital response<textarea value={queryReply} onChange={(event) => setQueryReply(event.target.value)} maxLength={1000} required/></label>
              <div><button className="secondary" disabled={!!busy || !queryReply.trim()}>Save query response</button></div>
            </form>}
            <div className="readiness-footer">
              {selected && <dl className="amounts">
                <div><dt>{currentType === "PRE_AUTH" ? "Requested pre-auth amount" : "Claimed amount"}</dt><dd>{rupees(selected.packet.declared)}</dd></div>
                <div><dt>Estimated payable</dt><dd>{selected.analysis?.estimate == null ? "Pending" : rupees(selected.analysis.estimate)}</dd></div>
              </dl>}
              <div className="cta">
                {hint && <p className="cta-hint" aria-live="polite">{hint}</p>}
                <div className="cta-buttons">
                  {claimReady && selected && <button className="secondary" disabled={!!busy} onClick={() => precheck(selected)}>Re-run pre-check</button>}
                  <button className="primary" disabled={primaryDisabled} onClick={primaryAction}>{primaryLabel}</button>
                </div>
              </div>
            </div>
          </section>
          <aside className="panel diagnostics" aria-labelledby="diagnostics-title">
            <div className="panel-head"><h2 id="diagnostics-title">Pre-check progress</h2>
              <Badge value={progress >= 0 ? "Running" : selected?.analysis ? "Complete" : "Idle"}/></div>
            <ol className="steps diagnostic-steps" aria-live="polite">{stages.map((stage, index) => {
              const skipped = progress < 0 && selected?.analysis?.route === "Hospital action required" && index >= 2;
              const done = !skipped && (progress > index || (progress < 0 && !!selected?.analysis));
              return <li key={stage}><span className={"step-dot " + (done ? "step-done" : progress === index ? "step-live" : "")}>{done ? <Check size={14} aria-hidden="true"/> : index + 1}</span>
                <div><strong>{stage}</strong><small>{skipped ? "Waiting for hospital correction" : done ? "Complete" : progress === index ? "Running" : "Queued"}</small></div></li>;
            })}</ol>
            {selected && <div className="diagnostic-summary">
              <div className="finding-heading"><strong>Policy check</strong>
                {selected.analysis && <span className="confidence">{selected.analysis.confidence}% confidence</span>}</div>
              {selected.analysis && selected.packet.diagnosis && <p>Diagnosis · <strong>{selected.packet.diagnosis}</strong>
                {selected.packet.icd10 && " (" + selected.packet.icd10 + ")"}</p>}
              <p className="muted">{selected.analysis
                ? (selected.analysis.findings.length ? "Review the results in the readiness panel." : "No issues were flagged in this pre-check.")
                : "Policy findings appear after you run the pre-check."}</p>
            </div>}
          </aside>
        </div>
        <input ref={docInput} type="file" hidden aria-label="Choose a document to upload" accept=".pdf,.png,.jpg,.jpeg"
          onChange={(event) => { const file = event.currentTarget.files?.[0]; const kind = kindRef.current; if (file && kind) upload(file, kind); event.currentTarget.value = ""; }}/>
        <input ref={packetInput} type="file" hidden aria-label="Import a claim packet" accept=".json,.csv"
          onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) upload(file); event.currentTarget.value = ""; }}/>
        {selected && <footer className="claim-footer"><span><FileText size={16}/> {selected.id} · {selected.name}</span>
          {selected.packet.hospital && <span><Hospital size={16}/> {selected.packet.hospital}</span>}
          {selected.packet.policyNumber && <span><ShieldCheck size={16}/> Policy {selected.packet.policyNumber}</span>}</footer>}
      </>}</>}
      {role === roles[1] && <div className="review-grid">
        <aside className="panel queue"><h2>Claim queue</h2>
          <label>Route<select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All</option><option>Fast-track ready</option><option>Needs review</option></select></label>
          {visible.map((item) => <button key={item.id} className={"queue-item " + (claim?.id === item.id ? "selected" : "")} onClick={() => { setId(item.id); setDecision(null); setTab("Policy"); }}>
            <strong>{item.id}</strong><span>{item.name}</span><Badge value={item.status === "Submitted" ? item.analysis?.route ?? item.status : item.status}/>
            {item.analysis && <small>{item.analysis.confidence}% check confidence</small>}
          </button>)}
          {!visible.length && <p className="muted">No claims match this queue.</p>}
        </aside>
        {claim && info ? <div className="stack review-main">
          <section className="panel claim-heading"><div><small>{claim.id} · {claim.packet.type === "DISCHARGE" ? "Final discharge" : "Pre-authorization"}</small><h2>{claim.name}</h2></div>
            <Badge value={claim.status === "Submitted" ? claim.analysis?.route ?? claim.status : claim.status}/></section>
          <Journey info={info} status={claim.status} minutes={minutes}/>
          <section className="panel metrics">
            <div><small>Claimed</small><strong>{rupees(claim.packet.declared)}</strong></div>
            <div><small>AI-estimated payable</small><strong>{claim.analysis?.estimate != null ? rupees(claim.analysis.estimate) : "Review needed"}</strong></div>
            <div><small>Approved amount</small><strong>{claim.approved === undefined ? "Pending" : rupees(claim.approved)}</strong></div>
          </section>
          <section className="panel">
            <div className="tabs" aria-label="Claim evidence">{[...findingKinds, "Extracted data"].map((value) => <button key={value} className={tab === value ? "tab-active" : ""} aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</button>)}</div>
            {tab === "Extracted data" ? <ExtractedData claim={claim} open={hosted ? openSource : undefined}/> :
              claim.analysis?.findings.some((finding) => finding.kind === tab) ?
              claim.analysis.findings.filter((finding) => finding.kind === tab).map((finding, index) => <article className="finding" key={index}>
                <div className="finding-heading"><h3>{finding.title}</h3><span className="confidence">{finding.confidence}% check confidence</span></div>
                <p>{finding.detail}</p>{finding.evidence && <p className="muted">Evidence · {finding.evidence}</p>}
                {finding.proposed !== undefined && <p>Amount flagged · {rupees(finding.proposed)}</p>}
                {finding.clause && <blockquote>{finding.quote}<a href={policyUrl + "#page=" + finding.page} target="_blank" rel="noreferrer">{finding.clause} · p. {finding.page}<ArrowUpRight size={14}/></a></blockquote>}
                {finding.reference && <blockquote className="guideline">{finding.reference}</blockquote>}
              </article>) : <p className="muted">No findings in this category.</p>}
          </section>
          {claim.status === "Submitted" && <div className="panel decision-bar">{decisions.map((item) => <button className={item === "Approve" ? "primary" : "secondary"} key={item} disabled={!!busy} onClick={() => {
            setDecision(item); setReviewTarget({ id: claim.id, revision: claim.revision ?? 0 });
            setNote(""); setReason(""); setAmount(""); setCitation(""); setError("");
          }}>{item}</button>)}</div>}
        </div> : <section className="panel"><h2>No claim selected</h2><p className="muted">Claims appear here once the hospital submits them.</p></section>}
      </div>}
      {role === roles[2] && (activePatient ? <Patient claim={activePatient} list={patientClaims} select={setId}/> : <section className="panel empty-queue" id="claim-status"><HeartPulse size={24} aria-hidden="true"/><h2>No claim yet</h2><p className="muted">Your claim appears here once your hospital starts it.</p></section>)}
    </main></div>}
    {decision && claim && <Modal labelledBy="decision-title" onDismiss={() => { if (!busy) setDecision(null); }}>
      <h2 id="decision-title">{decision} · {claim.id}</h2>
      <form className="stack" onSubmit={confirm}>
        {decision === "Partial approve" && <label>Approved amount (₹)<input type="number" step="0.01" min="0.01" max={(claim.packet.declared - 1) / 100} value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>}
        <label>Reviewer rationale<textarea autoFocus value={note} onChange={(event) => setNote(event.target.value)} required maxLength={1000}/></label>
        {decision === "Reject" && <label>Policy evidence<select value={citation} required onChange={(event) => setCitation(event.target.value)}>
          <option value="">Select a cited clause</option>
          {Array.from(new Set(claim.analysis?.findings.map((item) => item.clause).filter(Boolean))).map((value) => <option key={value} value={value}>{value}</option>)}
        </select></label>}
        <label>{decision === "Raise query" ? "Requested item" : "Patient-facing explanation"}<textarea value={reason} onChange={(event) => setReason(event.target.value)} required={decision !== "Approve"} maxLength={500}/></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={!!busy} onClick={() => { setDecision(null); setError(""); }}>Cancel</button><button className="primary" disabled={!!busy}>{busy || "Confirm decision"}</button></div>
      </form>
    </Modal>}
    {showPassword && <Modal labelledBy="password-title" onDismiss={() => setShowPassword(false)}>
      <ChangePassword onSave={changePassword} onClose={() => setShowPassword(false)}/>
    </Modal>}
    {showAudit && claim && <Modal labelledBy="audit-title" onDismiss={() => setShowAudit(false)}>
      <div className="finding-heading"><h2 id="audit-title">Audit trail · {claim.id}</h2><button className="secondary" autoFocus onClick={() => setShowAudit(false)}>Close</button></div>
      {claim.approved !== undefined && <dl className="data-list handoff-amount">
        <dt>Claimed amount</dt><dd>{rupees(claim.packet.declared)}</dd>
        <dt>Approved amount</dt><dd>{rupees(claim.approved)}</dd>
      </dl>}
      {!claim.audit.length && <p className="muted">No events recorded yet.</p>}
      {claim.audit.slice().reverse().map((event, index) => <article className="audit" key={index}><strong>{event.action}</strong><small>{event.actor} · {new Date(event.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</small><p>{event.detail}</p></article>)}
    </Modal>}
  </>;
}

type ChecklistProps = {
  plan: DocumentRequirement[]; stage: Claim["packet"]["type"]; claim?: Claim; documents: Set<string>;
  attached: number; total: number; hosted: boolean; canEdit: boolean; canUpload: boolean;
  onAnswer: (claim: Claim, key: ConditionKey, value: boolean) => void;
  onPick: (kind: DocumentKind) => void; onDropFiles: (kind: DocumentKind, files: FileList) => void;
  onRemove: (kind: DocumentKind) => void; onImport: () => void; exportHref?: string; exportName?: string;
};

function DocumentChecklist(props: ChecklistProps) {
  const { plan, stage, claim, documents } = props;
  const group = (level: DocumentRequirement["level"]) => plan.filter((item) => item.level === level);
  const questions = (Object.keys(conditionQuestions) as ConditionKey[]).filter((key) => conditionQuestions[key].stage === stage);
  const row = (item: DocumentRequirement) => <DocRow key={item.kind} item={item} claim={claim} known={documents.has(item.kind)}
    canUpload={props.canUpload} onPick={props.onPick} onDropFiles={props.onDropFiles} onRemove={props.onRemove}/>;
  const conditional = group("conditional"), onFile = group("on-file"), later = group("later");
  return <div className="docs">
    <div className="docs-toolbar">
      <div className="progress" role="progressbar" aria-label="Required documents attached" aria-valuemin={0} aria-valuemax={props.total} aria-valuenow={props.attached}>
        <span style={{ width: (props.total ? props.attached / props.total * 100 : 0) + "%" }}/>
      </div>
      <div className="docs-tools">
        <button type="button" className="quiet" onClick={props.onImport}><FileText size={15} aria-hidden="true"/>Import packet</button>
        {props.exportHref && <a className="source-link" href={props.exportHref} download={props.exportName}>Export JSON</a>}
      </div>
    </div>
    <p className="docs-help">Upload a PDF, JPG or PNG for each document, or drop the file on its row. 20 MB max.
      {props.canUpload && " Wrong file? Remove it and upload again before you submit."}</p>
    {claim && questions.length > 0 && <fieldset className="conditions" disabled={!props.canEdit}>
      <legend>About this admission</legend>
      <div className="condition-grid">{questions.map((key) => <div className="condition" key={key}>
        <span>{conditionQuestions[key].question}</span>
        <div className="yes-no" role="group" aria-label={conditionQuestions[key].question}>
          {[true, false].map((value) => <button type="button" key={String(value)} aria-pressed={(claim.packet[key] ?? false) === value}
            onClick={() => props.onAnswer(claim, key, value)}>{value ? "Yes" : "No"}</button>)}
        </div>
      </div>)}</div>
    </fieldset>}
    <h3 className="group-title">Required for {stage === "PRE_AUTH" ? "pre-authorization" : "final settlement"}</h3>
    <ul className="doc-list">{group("required").map(row)}</ul>
    {conditional.length > 0 && <><h3 className="group-title">If applicable</h3><ul className="doc-list">{conditional.map(row)}</ul></>}
    {(onFile.length > 0 || later.length > 0) && <details className="docs-later">
      <summary>{onFile.length ? "Already on file from pre-auth (" + onFile.length + ")" : "Due at discharge (" + later.length + ")"}</summary>
      <ul className="doc-list">{[...onFile, ...later].map(row)}</ul>
    </details>}
  </div>;
}

const docStateLabel = { attached: "Attached", uploaded: "Uploaded", missing: "Missing", optional: "If needed", "on-file": "On file", later: "Later" } as const;

function DocRow({ item, claim, known, canUpload, onPick, onDropFiles, onRemove }: {
  item: DocumentRequirement; claim?: Claim; known: boolean; canUpload: boolean;
  onPick: (kind: DocumentKind) => void; onDropFiles: (kind: DocumentKind, files: FileList) => void; onRemove: (kind: DocumentKind) => void;
}) {
  const [over, setOver] = useState(false);
  const file = claim?.uploads?.find((entry) => entry.kind === item.kind);
  const verified = !!claim?.packet.documents.includes(item.kind);
  const state = verified ? "attached" : known ? "uploaded" : item.level === "required" ? "missing"
    : item.level === "conditional" ? "optional" : item.level === "on-file" ? "on-file" : "later";
  const accepts = canUpload && (state === "missing" || state === "optional" || state === "uploaded" || state === "attached");
  const Icon = state === "attached" ? CircleCheck : state === "uploaded" ? Clock3 : state === "missing" ? CircleDashed : Minus;
  const detail = state === "uploaded" ? (file?.name ?? item.kind) + " · checked when you run the pre-check" : file?.name ?? item.note;
  return <li className={"doc-row doc-" + state + (over ? " doc-over" : "")}
    onDragOver={accepts ? (event) => { event.preventDefault(); setOver(true); } : undefined}
    onDragLeave={accepts ? () => setOver(false) : undefined}
    onDrop={accepts ? (event) => { event.preventDefault(); setOver(false); onDropFiles(item.kind, event.dataTransfer.files); } : undefined}>
    <span className="doc-icon" aria-hidden="true"><Icon size={18}/></span>
    <div className="doc-text"><strong>{item.kind}</strong><small>{detail}</small></div>
    <div className="doc-status">
      {state === "missing" && accepts
        // A missing required document gets the upload action itself in place of the word "Missing".
        ? <button type="button" className="secondary doc-upload doc-upload-needed" onClick={() => onPick(item.kind)} aria-label={"Upload " + item.kind + " (missing)"}>
            <Upload size={14} aria-hidden="true"/>Upload</button>
        : <>
          <span className="doc-state-text">{docStateLabel[state]}</span>
          {file && accepts && <button type="button" className="quiet doc-upload doc-remove" onClick={() => onRemove(item.kind)} aria-label={"Remove " + file.name}>
            <Trash2 size={14} aria-hidden="true"/>Remove</button>}
          {accepts && <button type="button" className="quiet doc-upload" onClick={() => onPick(item.kind)}
            aria-label={(state === "optional" ? "Upload " : "Replace ") + item.kind}>
            <Upload size={14} aria-hidden="true"/>{state === "optional" ? "Upload" : "Replace"}</button>}
        </>}
    </div>
  </li>;
}

function ProfileMenu({ email, role, hosted, onSignOut, onChangePassword }: {
  email: string; role: string; hosted: boolean; onSignOut: () => void; onChangePassword: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  const initial = (email || role).charAt(0).toUpperCase();
  return <div className="profile" ref={ref}>
    <button type="button" className="profile-button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)}>
      <span className="avatar" aria-hidden="true">{initial}</span>
    </button>
    {open && <div className="profile-menu" role="menu" aria-label="Account">
      <div className="profile-head"><span className="avatar" aria-hidden="true">{initial}</span>
        <div><strong>{email || "Local workspace"}</strong><small>{role}</small></div></div>
      {hosted && <button type="button" role="menuitem" onClick={() => { setOpen(false); onChangePassword(); }}>
        <KeyRound size={16} aria-hidden="true"/> Change password</button>}
      {hosted
        ? <button type="button" role="menuitem" className="danger" onClick={() => { setOpen(false); onSignOut(); }}><LogOut size={16} aria-hidden="true"/> Sign out</button>
        : <a role="menuitem" className="danger" href="/login"><LogOut size={16} aria-hidden="true"/> Sign out</a>}
    </div>}
  </div>;
}

function ChangePassword({ onSave, onClose }: { onSave: (password: string) => Promise<string | null>; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const problem = password && password.length < 8 ? "Use at least 8 characters."
    : confirmation && password !== confirmation ? "The passwords do not match." : "";
  if (message?.ok) return <div className="stack">
    <h2 id="password-title">Password changed</h2>
    <p>{message.text}</p>
    <div className="dialog-actions"><button className="primary" autoFocus onClick={onClose}>Done</button></div>
  </div>;
  return <form className="stack" onSubmit={async (event) => {
    event.preventDefault();
    if (problem || !password || password !== confirmation) return;
    setSaving(true);
    const failure = await onSave(password);
    setSaving(false);
    setMessage(failure ? { ok: false, text: failure } : { ok: true, text: "Use your new password the next time you sign in." });
  }}>
    <h2 id="password-title">Change password</h2>
    <label>New password<input type="password" autoComplete="new-password" autoFocus value={password} minLength={8} required
      onChange={(event) => setPassword(event.target.value)}/></label>
    <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmation} required
      onChange={(event) => setConfirmation(event.target.value)}/></label>
    {(problem || message) && <p className="error" role="alert">{problem || message?.text}</p>}
    <div className="dialog-actions">
      <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancel</button>
      <button className="primary" disabled={saving || !!problem || !password || password !== confirmation}>{saving ? "Saving…" : "Change password"}</button>
    </div>
  </form>;
}

function Modal({ labelledBy, onDismiss, children }: { labelledBy: string; onDismiss: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="panel dialog" aria-labelledby={labelledBy} onCancel={(event) => {
    event.preventDefault(); onDismiss();
  }}>{children}</dialog>;
}

function ExtractedData({ claim, open }: { claim: Claim; open?: (id: string, file: string, page: number) => void }) {
  const p = claim.packet;
  const rows = [
    ["Patient", p.patient], ["Age", p.age], ["Hospital", p.hospital], ["Insurer", p.insurer],
    ["Policy number", p.policyNumber], ["Policy wording", p.policyUin],
    ["Diagnosis", p.diagnosis], ["Procedure", p.procedure], ["ICD-10", p.icd10],
    ["Admission", p.admission], ["Discharge", p.discharge], ["Clinical course", p.course],
    ["Prescribed medicines", p.medicines?.length ? p.medicines.join("; ") : undefined]
  ];
  return <div className="stack">
    <dl className="data-list">{rows.filter(([, value]) => value !== undefined).map(([key, value]) =>
      <Fragment key={key}><dt>{key}</dt><dd>{value}</dd></Fragment>)}</dl>
    {p.lines.length > 0 && <table className="bill-table"><caption>Itemized bill</caption>
      <thead><tr><th>Line</th><th>Service</th><th>Date</th><th>Amount</th></tr></thead>
      <tbody>{p.lines.map((line, index) => <tr key={index}><td>{index + 1}</td><td>{line.name}</td><td>{line.date}</td><td>{rupees(line.amount)}</td></tr>)}</tbody>
    </table>}
    {p.sources?.map((source, index) => <p key={index}>{source.field} · {open && claim.uploads?.some((f) => f.name === source.document)
      ? <button className="source-link" onClick={() => open(claim.id, source.document, source.page)}>{source.document}, p. {source.page}</button>
      : source.document + ", p. " + source.page}</p>)}
    {open && claim.uploads?.map((file) => <button className="secondary" key={file.kind} onClick={() => open(claim.id, file.name, 1)}>
      <FileText size={16}/>{file.name}
    </button>)}
  </div>;
}

function Badge({ value }: { value: string }) {
  const tone = ["Approved", "Complete", "Fast-track ready", "Ready to submit"].includes(value) ? "green" :
    value === "Rejected" ? "red" : ["Draft", "Idle", "Running"].includes(value) ? "neutral" : "amber";
  return <span className={"badge " + tone}>{value}</span>;
}

function Journey({ info, status, minutes }: { info: ReturnType<typeof journey>; status: string; minutes: number }) {
  return <section className="journey" aria-label="Claim journey">
    <div><small>With</small><strong>{info.owner}</strong></div>
    <div><small>Next step</small><strong>{info.next}</strong></div>
    <div><small>{["Draft", "Ready to submit", "Approved", "Rejected"].includes(status) ? "Status" : "Waiting because"}</small><strong>{info.reason}</strong></div>
    <div><small>Time in stage</small><strong>{minutes ? minutes + " min" : "Under 1 min"}</strong></div>
  </section>;
}

const patientSteps = [
  { title: "Hospital prepares the claim", detail: "Documents and pre-check" },
  { title: "Insurer reviews", detail: "Policy and bill check" },
  { title: "Decision", detail: "Approved amount and your share" }
];

function Patient({ claim, list, select }: { claim: PatientClaim; list: PatientClaim[]; select: (id: string) => void }) {
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const queried = claim.status === "Queried";
  const payable = claim.approved ?? claim.estimate;
  const share = payable === null ? null : Math.max(0, claim.declared - payable);
  const statusLabel = claim.status === "Submitted" ? "In review" : claim.status;
  const headline = claim.status === "Approved" ? "Your claim has been approved" : claim.status === "Rejected" ? "Your claim was declined"
    : queried ? "The insurer asked your hospital for more information" : claim.next.reason.replace(/\.$/, "");
  // 0: with the hospital, 1: with the insurer, 3: decided.
  const stage = final ? 3 : claim.next.owner === "Hospital" ? 0 : 1;
  return <>
    {list.length > 1 && <div className="toolbar" role="group" aria-label="Claim selection">
      <label className="claim-control">Claim<select value={claim.id} onChange={(event) => select(event.target.value)}>
        {list.map((item) => <option key={item.id} value={item.id}>{item.id}</option>)}</select></label>
    </div>}
    <section className="journey" aria-label="Claim summary">
      <div><small>Claim</small><strong>{claim.id}</strong></div>
      <div><small>Status</small><strong>{statusLabel}</strong></div>
      <div><small>With</small><strong>{claim.next.owner === "Completed" ? "Decision issued" : claim.next.owner}</strong></div>
      <div><small>{final ? "Your share" : "Your estimated share"}</small><strong>{share === null ? "Pending review" : rupees(share)}</strong></div>
    </section>
    <div className="patient-grid">
      <div className="stack">
        <section className="panel" id="claim-status" aria-labelledby="status-title">
          <div className="panel-head">
            <div><h2 id="status-title">{headline}</h2><p className="panel-sub">{claim.next.action}</p></div>
            <Badge value={statusLabel}/>
          </div>
          {claim.reason && <div className="note-block"><strong>{queried ? "What the insurer asked for" : "Note from your insurer"}</strong><p>{claim.reason}</p></div>}
          {claim.missing.length > 0 ? <>
            <h3 className="group-title">Waiting for {claim.missing.length === 1 ? "this document" : "these documents"}</h3>
            <ul className="doc-list">{claim.missing.map((kind) => <li key={kind} className="doc-row doc-uploaded">
              <span className="doc-icon" aria-hidden="true"><Clock3 size={18}/></span>
              <div className="doc-text"><strong>{kind}</strong><small>Your hospital will send this to the insurer</small></div>
              <div className="doc-status"><span className="doc-state-text">With hospital</span></div>
            </li>)}</ul>
          </> : !final && <p className="muted">No documents are missing. You don’t need to send anything.</p>}
        </section>
        <div id="claim-help"><PatientQuestions key={claim.id} claim={claim}/></div>
      </div>
      <aside className="stack patient-side">
        <section className="panel" id="claim-timeline" aria-labelledby="progress-title">
          <div className="panel-head"><h2 id="progress-title">Claim progress</h2></div>
          <ol className="steps diagnostic-steps">{patientSteps.map((step, index) => {
            const done = index < stage || final;
            const live = !final && index === stage;
            return <li key={step.title} aria-current={live ? "step" : undefined}>
              <span className={"step-dot " + (done ? "step-done" : live ? "step-live" : "")}>{done ? <Check size={14} aria-hidden="true"/> : index + 1}</span>
              <div><strong>{step.title}</strong><small>{done ? "Complete" : live ? "In progress" : step.detail}</small></div>
            </li>;
          })}</ol>
        </section>
        <section className="panel" id="claim-costs" aria-labelledby="costs-title">
          <div className="panel-head"><h2 id="costs-title">{final ? "Final costs" : "Estimated costs"}</h2></div>
          {payable !== null && <>
            <div className="cost-bar" aria-hidden="true"><div style={{ width: (claim.declared ? Math.min(100, payable / claim.declared * 100) : 0) + "%" }}/></div>
            <div className="cost-legend" aria-hidden="true"><span className="cost-covered">Insurance</span><span className="cost-share">You</span></div>
          </>}
          <dl className="data-list">
            <dt>Hospital bill</dt><dd>{rupees(claim.declared)}</dd>
            <dt>{final ? "Approved by insurance" : "Estimated insurance cover"}</dt><dd>{payable === null ? "Pending review" : rupees(payable)}</dd>
            <dt>{final ? "Your share" : "Your estimated share"}</dt><dd>{share === null ? "Pending review" : rupees(share)}</dd>
          </dl>
        </section>
      </aside>
    </div>
  </>;
}
