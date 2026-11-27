"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowUpRight, Check, CircleAlert, ClipboardCheck, ClipboardList, Clock3, FileText, FolderOpen, HeartPulse, Hospital, Inbox, ListChecks, MessageSquare, ShieldCheck, UploadCloud, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { analyze, audit, conditionQuestions, decide, decisions, documentKinds, documentPlan, editableStatuses, journey, packetSchema, policyUrl, respondToQuery, rupees, setCondition, stages, type Claim, type ConditionKey, type Decision, type DocumentKind, type DocumentRequirement } from "@/lib/claims";
import { samples } from "@/lib/samples";
import { readBill } from "@/lib/csv";
import { patientView, type PatientClaim } from "@/lib/patient";
import PatientQuestions from "./patient-questions";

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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
  const [docKind, setDocKind] = useState<typeof documentKinds[number]>("Signed discharge summary");
  const [claimType, setClaimType] = useState<Claim["packet"]["type"]>("DISCHARGE");
  const [queryReply, setQueryReply] = useState("");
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
  const patientClaims = hosted ? patients : claims.filter((item) => item.audit.some((entry) => entry.action === "Submitted to insurer")).map(patientView);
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
  const fileInput = useRef<HTMLInputElement>(null);
  const canPrecheck = selected && ["Draft", "Ready to submit", "Hospital action required"].includes(selected.status);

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
      const analysis = analyze(item.packet);
      save({ ...item, analysis, status: analysis.route === "Hospital action required" ? analysis.route : "Ready to submit",
        audit: [...item.audit, audit("AI copilot", "Pre-check complete", analysis.route)] });
    });
  }

  function submit(item: Claim) {
    void run("Submitting claim", async () => save(hosted
      ? await request<Claim>(access, { action: "submit", id: item.id })
      : { ...item, status: "Submitted", audit: [...item.audit, audit("Hospital", "Submitted to insurer", "Awaiting reviewer decision")] }));
  }

  function upload(file: File) {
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
        if (!client) throw new Error("PDF and image extraction is available when Supabase and Gemini are configured. Try a sample or structured JSON here.");
        const ticket = await request<{ path: string; token: string }>(access, { action: "upload", name: file.name });
        const { error: failure } = await client.storage.from("claim-documents").uploadToSignedUrl(ticket.path, ticket.token, file);
        if (failure) throw new Error(failure.message);
        save(await request<Claim>(access, { action: "register", id: selected?.id, path: ticket.path, name: file.name, kind: docKind, type: selected?.packet.type ?? claimType }));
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
    setDocKind(kind);
    fileInput.current?.click();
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

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    await run("Signing in", async () => {
      const { error: failure } = await client.auth.signInWithPassword({ email, password });
      if (failure) throw new Error(failure.message);
      setPassword("");
    });
  }

  return <>
    <header className="app-header">
      <div className="topbar">
        <div className="brand"><div className="brand-icon"><ShieldCheck size={21}/></div><span>Cashless Claims Copilot</span><span className="demo-mark" title="Use synthetic data only">Demo mode</span></div>
        {!hosted && <nav className="role-nav" aria-label="Demo perspectives">{roles.map((item) =>
          <button className={role === item ? "nav-active" : ""} key={item} onClick={() => chooseRole(item)} aria-current={role === item ? "page" : undefined}>{item}</button>)}</nav>}
        <div className="header-tools">
          {hosted && access && <button className="quiet" onClick={() => { setClaims([]); setPatients([]); setId(""); setDecision(null); setShowAudit(false); void client?.auth.signOut(); }}>Sign out</button>}
          <span className="profile-icon" title={role}><UserRound size={17} aria-hidden="true"/></span>
        </div>
      </div>
      {info && role !== roles[2] && <div className="header-context" aria-label="Claim context">
        <div><b>Who has the claim?</b><span>{info.owner}</span></div>
        <div><b>What needs to happen next?</b><span>{info.next}</span></div>
        <div><b>{claim?.status === "Hospital action required" || claim?.status === "Queried" ? "Why is it waiting?" : "Claim status"}</b><span>{info.reason}</span></div>
      </div>}
    </header>
    {hosted && !access ? <main className="sign-in">
      <section className="panel"><h1>Sign in</h1><p className="muted">Use an assigned hospital, reviewer, or patient demo account.</p>
      <form className="stack" onSubmit={login}>
        <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={!ready || !!busy}>{busy || "Sign in"}</button>
      </form></section>
    </main> : hosted && !roleLoaded ? <main className="page" aria-live="polite">{error || "Loading assigned claims…"}</main> : <div className={info && role !== roles[2] ? "app-frame has-context" : "app-frame"}>
    <aside className="sidebar">
      {role === roles[2] ? <nav className="side-links" aria-label="Patient portal sections">
        <a className="side-active" href="#claim-status"><HeartPulse size={19}/> Claim status</a>
        {activePatient && <><a href="#claim-timeline"><Clock3 size={19}/> Claim timeline</a>
          <a href="#claim-costs"><Wallet size={19}/> Cost breakdown</a>
          <a href="#claim-help"><MessageSquare size={19}/> Claim questions</a></>}
      </nav> : <nav className="side-links" aria-label="Workbench views">
        {deskViews.map(({ id: view, label, icon: Icon }) =>
          <button className={deskView === view ? "side-active" : ""} key={view} onClick={() => chooseDeskView(view)}
            aria-pressed={deskView === view} disabled={!!busy}><Icon size={19} aria-hidden="true"/>{label}</button>)}
        <a href={policyUrl} target="_blank" rel="noreferrer"><ShieldCheck size={19} aria-hidden="true"/> Policy wording</a>
        {claim && <button onClick={() => setShowAudit(true)}><Wallet size={19} aria-hidden="true"/> Settlements &amp; Audit</button>}
      </nav>}
      {role !== roles[2] && <div className="sidebar-note"><span className="status-dot" aria-hidden="true"/>
        <div><strong>Claims Copilot</strong><small>{hosted ? "Signed-in claim workspace" : "Synthetic claims workspace"}</small></div>
      </div>}
    </aside>
    <main className={role === roles[2] ? "page patient-page" : "page"}>
      <div className={role === roles[0] ? "sr-only" : "page-title"}>
        <div><h1>{role}</h1><p>{role === roles[0] ? "Prepare and submit cashless hospitalization claims." :
          role === roles[1] ? "Review claim evidence and record a decision." : "Track your cashless hospital claim."}</p></div>
        {claim && role === roles[1] && <button className="secondary" onClick={() => setShowAudit(true)}><ClipboardCheck size={16}/> Audit trail</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {role === roles[0] && <>
        {claim && info && <Journey info={info} status={claim.status} minutes={minutes}/>}
        <div className="panel toolbar">
          <label className="claim-control"><FileText size={18} aria-hidden="true"/> Claims<select value={selected?.id ?? ""} onChange={(event) => setId(event.target.value)} disabled={!!busy}>
            <option value="">{deskView === "query" ? "No query selected" : "New claim"}</option>
            {deskClaims.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.packet.patient || item.name}</option>)}
          </select></label>
          <label>Load sample claim<select value="" onChange={(event) => loadSample(event.target.value)} disabled={!!busy}>
            <option value="">Choose a scenario</option>{samples.map((item) => <option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}
          </select></label>
          <div className="stage-toggle" role="group" aria-label="Claim type">
            <button aria-pressed={currentType === "PRE_AUTH" && deskView !== "query"} disabled={!!busy} onClick={() => chooseDeskView("PRE_AUTH")}>Pre-authorization</button>
            <button aria-pressed={currentType === "DISCHARGE" && deskView !== "query"} disabled={!!busy} onClick={() => chooseDeskView("DISCHARGE")}>Final discharge</button>
          </div>
          <button className="primary precheck" onClick={() => { if (canPrecheck) precheck(selected); }} disabled={!!busy || !canPrecheck}>
            <ShieldCheck size={18}/>{busy || (failedPrecheck && failedPrecheck === selected?.id ? "Retry pre-check" : "Run pre-check")}
          </button>
        </div>
        {deskView === "query" && !selected ? <section className="panel empty-queue"><Inbox size={24}/><h2>No open insurer queries</h2>
          <p className="muted">Claims that need a hospital response appear here.</p></section> : <>
        <div className="hospital-grid">
          <section className="panel packet-panel"><PanelTitle icon={FolderOpen} title="Adjudication Packet"
            detail={<span className={"badge " + (attached === required.length ? "green" : "amber")}>{attached} / {required.length} required attached</span>}/>
            {hosted && <label>Document type<select value={docKind} onChange={(event) => setDocKind(event.target.value as typeof docKind)}>{documentKinds.map((kind) => <option key={kind}>{kind}</option>)}</select></label>}
            <label className="upload" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault();
              if (busy) return;
              if (event.dataTransfer.files.length > 1) { setError("Add one file at a time."); return; }
              const file = event.dataTransfer.files[0]; if (file) upload(file);
            }}>
              <span className="upload-icon"><UploadCloud size={25}/></span>
              <strong>Click to upload or drag &amp; drop</strong>
              <span>{hosted ? "Claim forms, clinical documents and bills" : "Synthetic claim packet or itemized bill"}</span>
              <span className="file-types"><span>JSON</span><span>CSV</span>{hosted && <><span>PDF</span><span>JPG / PNG</span></>}<span>20 MB max</span></span>
              <input ref={fileInput} type="file" aria-label="Add a document" disabled={!!busy}
                accept={hosted ? ".pdf,.png,.jpg,.jpeg,.json,.csv" : ".json,.csv"}
                onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) upload(file); event.currentTarget.value = ""; }} />
            </label>
            <div className="packet-list">
              {selected?.uploads?.map((file) => <DocumentRow key={file.kind} name={file.name} detail={file.kind} />)}
              {selected?.packet.documents.filter((kind) => !selected.uploads?.some((file) => file.kind === kind)).map((item) =>
                <DocumentRow key={item} name={item}/>)}
            </div>
            {selected && !hosted && <a className="source-link export-link" download={selected.id + ".json"}
              href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(selected.packet, null, 2))}>Export packet JSON</a>}
          </section>
          <section className="panel diagnostics"><PanelTitle icon={Activity} title="Copilot AI Diagnostics"
            detail={<Badge value={progress >= 0 ? "Running" : selected?.analysis ? "Complete" : "Idle"}/>}/>
            <ol className="steps diagnostic-steps" aria-live="polite">{stages.map((stage, index) => {
              const skipped = progress < 0 && selected?.analysis?.route === "Hospital action required" && index >= 2;
              const done = !skipped && (progress > index || (progress < 0 && !!selected?.analysis));
              return <li key={stage}><span className={"step-dot " + (done ? "step-done" : progress === index ? "step-live" : "")}>{done ? <Check size={16}/> : index + 1}</span>
                <div><strong>{stage}</strong><small>{skipped ? "Waiting for hospital correction" : done ? "Complete" : progress === index ? "Running" : "Queued"}</small></div></li>;
            })}</ol>
            {selected && <div className="diagnostic-summary">
              <div className="finding-heading"><strong>Copilot policy diagnostic</strong>
                {selected.analysis && <span className="badge green">{selected.analysis.confidence}% confidence</span>}</div>
              {selected.analysis && selected.packet.diagnosis && <p>Diagnosis · <strong>{selected.packet.diagnosis}</strong>
                {selected.packet.icd10 && " (" + selected.packet.icd10 + ")"}</p>}
              <p>{selected.analysis
                ? (selected.analysis.findings.length ? "Review the findings in Handoff Readiness." : "No issues were flagged in this pre-check.")
                : "Policy findings appear after you run the pre-check."}</p>
            </div>}
          </section>
          <section className="panel readiness"><PanelTitle icon={ClipboardCheck} title="Handoff Readiness"
            detail={selected?.analysis && <Badge value={selected.analysis.route}/>}/>
            {selected?.analysis ? <>
              {selected.analysis.findings.length ? selected.analysis.findings.map((finding, index) => <div className="notice" key={index}><strong><CircleAlert size={15}/>{finding.title}</strong><p>{finding.detail}</p></div>) : <p className="muted">Required documents are present and the claim is ready for reviewer sign-off.</p>}
              {selected.status === "Queried" && <form className="stack" onSubmit={(event) => {
                event.preventDefault();
                void run("Sending response", async () => save(hosted ?
                  await request<Claim>(access, { action: "respond", id: selected.id, response: queryReply }) :
                  respondToQuery(selected, queryReply)));
              }}>
                <p className="notice">{selected.query}</p>
                <label>Hospital response<textarea value={queryReply} onChange={(event) => setQueryReply(event.target.value)} maxLength={1000} required/></label>
                <button className="secondary" disabled={!!busy || !queryReply.trim()}>Save query response</button>
              </form>}
            </> : <p className="muted">Run the pre-check to see which items need attention.</p>}
            <DocumentChecklist plan={plan} stage={currentType} claim={selected} documents={documents}
              canEdit={canEditConditions} onAnswer={answerCondition} onUpload={hosted && !busy ? uploadFor : undefined}/>
            {selected && <dl className="data-list handoff-amount">
              <dt>{currentType === "PRE_AUTH" ? "Requested pre-auth amount" : "Claimed amount"}</dt><dd>{rupees(selected.packet.declared)}</dd>
              <dt>Estimated payable</dt><dd>{selected.analysis?.estimate == null ? "Pending" : rupees(selected.analysis.estimate)}</dd>
            </dl>}
            <button className="primary full" disabled={!!busy || selected?.status !== "Ready to submit"} onClick={() => { if (selected) submit(selected); }}>Submit to insurer</button>
          </section>
        </div>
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
            <div className="tabs" aria-label="Claim evidence">{["Policy", "Billing", "Documents", "Extracted data"].map((value) => <button key={value} className={tab === value ? "tab-active" : ""} aria-pressed={tab === value} onClick={() => setTab(value)}>{value}</button>)}</div>
            {tab === "Extracted data" ? <ExtractedData claim={claim} open={hosted ? openSource : undefined}/> :
              claim.analysis?.findings.some((finding) => finding.kind === tab) ?
              claim.analysis.findings.filter((finding) => finding.kind === tab).map((finding, index) => <article className="finding" key={index}>
                <div className="finding-heading"><h3>{finding.title}</h3><span className="confidence">{finding.confidence}% check confidence</span></div>
                <p>{finding.detail}</p>{finding.evidence && <p className="muted">Evidence · {finding.evidence}</p>}
                {finding.proposed !== undefined && <p>Amount flagged · {rupees(finding.proposed)}</p>}
                {finding.clause && <blockquote>{finding.quote}<a href={policyUrl + "#page=" + finding.page} target="_blank" rel="noreferrer">{finding.clause} · p. {finding.page}<ArrowUpRight size={14}/></a></blockquote>}
              </article>) : <p className="muted">No findings in this category.</p>}
          </section>
          {claim.status === "Submitted" && <div className="panel decision-bar">{decisions.map((item) => <button className={item === "Approve" ? "primary" : "secondary"} key={item} disabled={!!busy} onClick={() => {
            setDecision(item); setReviewTarget({ id: claim.id, revision: claim.revision ?? 0 });
            setNote(""); setReason(""); setAmount(""); setCitation(""); setError("");
          }}>{item}</button>)}</div>}
        </div> : <section className="panel"><h2>No claim selected</h2><p className="muted">Claims appear here once the hospital submits them.</p></section>}
      </div>}
      {role === roles[2] && (activePatient ? <Patient claim={activePatient} list={patientClaims} select={setId}/> : <section className="panel" id="claim-status"><h2>No claim assigned</h2><p className="muted">Your claim will appear here once it is submitted.</p></section>)}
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

function PanelTitle({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail?: ReactNode }) {
  return <div className="panel-title"><span className="panel-icon"><Icon size={19} aria-hidden="true"/></span><h2>{title}</h2>{detail}</div>;
}

function DocumentChecklist({ plan, stage, claim, documents, canEdit, onAnswer, onUpload }: {
  plan: DocumentRequirement[]; stage: Claim["packet"]["type"]; claim?: Claim; documents: Set<string>; canEdit: boolean;
  onAnswer: (claim: Claim, key: ConditionKey, value: boolean) => void; onUpload?: (kind: DocumentKind) => void;
}) {
  const group = (level: DocumentRequirement["level"]) => plan.filter((item) => item.level === level);
  const questions = (Object.keys(conditionQuestions) as ConditionKey[]).filter((key) => conditionQuestions[key].stage === stage);
  const status = (item: DocumentRequirement) => {
    const verified = claim?.packet.documents.includes(item.kind);
    if (verified) return <span className="check-present"><Check size={13} aria-hidden="true"/>Attached</span>;
    if (documents.has(item.kind)) return <span className="check-pending">Pending check</span>;
    if (item.level !== "required") return <span className="check-muted">{item.level === "conditional" ? "If needed" : item.level === "on-file" ? "On file" : "Later"}</span>;
    return onUpload ? <button type="button" className="check-missing" onClick={() => onUpload(item.kind)} aria-label={"Upload " + item.kind}>
      <UploadCloud size={13} aria-hidden="true"/>Missing · upload</button> : <span className="check-missing">Missing</span>;
  };
  const list = (items: DocumentRequirement[], muted = false) => <ul className={"checklist" + (muted ? " checklist-muted" : "")}>
    {items.map((item) => <li key={item.kind}><span className="check-name">{item.kind}<small>{item.note}</small></span>{status(item)}</li>)}
  </ul>;
  const onFile = group("on-file"), later = group("later"), conditional = group("conditional");
  return <div className="doc-checklist">
    {claim && questions.length > 0 && <fieldset className="conditions" disabled={!canEdit}>
      <legend className="checklist-title">About this admission</legend>
      {questions.map((key) => <div className="condition" key={key}>
        <span>{conditionQuestions[key].question}</span>
        <div className="yes-no" role="group" aria-label={conditionQuestions[key].question}>
          {[true, false].map((value) => <button type="button" key={String(value)} aria-pressed={(claim.packet[key] ?? false) === value}
            onClick={() => onAnswer(claim, key, value)}>{value ? "Yes" : "No"}</button>)}
        </div>
      </div>)}
    </fieldset>}
    <h3 className="checklist-title">Required for {stage === "PRE_AUTH" ? "pre-authorization" : "final settlement"}</h3>
    {list(group("required"))}
    {conditional.length > 0 && <><h3 className="checklist-title">If applicable</h3>{list(conditional)}</>}
    {(onFile.length > 0 || later.length > 0) && <details className="checklist-later">
      <summary>{onFile.length ? "Already on file from pre-auth (" + onFile.length + ")" : "Due at discharge (" + later.length + ")"}</summary>
      {list([...onFile, ...later], true)}
    </details>}
  </div>;
}

function DocumentRow({ name, detail }: { name: string; detail?: string }) {
  return <div className="document-row">
    <span className="document-icon"><FileText size={16} aria-hidden="true"/></span>
    <span className="document-name"><strong>{name}</strong>{detail && <small>{detail}</small>}</span>
    <span className="badge green"><Check size={13} aria-hidden="true"/> Attached</span>
  </div>;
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
    ["Admission", p.admission], ["Discharge", p.discharge], ["Clinical course", p.course]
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
    <div className="journey-item"><span className="journey-icon owner-icon"><span className="status-dot"/></span>
      <div><small>Who has the claim?</small><strong>{info.owner}</strong></div></div>
    <div className="journey-item"><span className="journey-icon next-icon"><Inbox size={19}/></span>
      <div><small>Next step</small><strong>{info.next}</strong></div></div>
    <div className="journey-item"><span className="journey-icon"><Clock3 size={19}/></span>
      <div><small>{["Draft", "Ready to submit", "Approved", "Rejected"].includes(status) ? "Status detail" : "Delay reason"}</small><strong>{info.reason}</strong></div></div>
    <div className="journey-item"><div><small>Time in stage</small><strong>{minutes ? minutes + " min" : "Under 1 min"}</strong></div></div>
  </section>;
}

function Patient({ claim, list, select }: { claim: PatientClaim; list: PatientClaim[]; select: (id: string) => void }) {
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const queried = claim.status === "Queried";
  const payable = claim.approved ?? claim.estimate;
  const statusLine = claim.status === "Approved" ? "Your claim has been approved" : claim.status === "Rejected" ? "Your claim was declined" :
    queried ? "The insurer has asked your hospital for more information" : claim.next.reason;
  const progress = final ? 3 : claim.next.owner === "Hospital" ? 1 : 2;
  return <div className="stack">
    {list.length > 1 && <label>Claim<select value={claim.id} onChange={(event) => select(event.target.value)}>{list.map((item) => <option key={item.id}>{item.id}</option>)}</select></label>}
    <section className="panel patient-status" id="claim-status"><Badge value={claim.status === "Submitted" ? "In review" : claim.status}/><h2>{statusLine}</h2>
      {claim.reason && <p>{claim.reason}</p>}<p>{claim.next.action}</p>
      <div className="patient-meta"><span>Claim {claim.id}</span><span>{claim.next.owner === "Completed" ? "Review complete" : "With " + claim.next.owner.toLowerCase()}</span></div>
    </section>
    <section className="panel" id="claim-timeline"><h2>Claim timeline</h2><ol className="steps patient-steps">
      {["Submitted", "Document check", "Insurer review", "Decision"].map((stage, index) => <li key={stage} aria-current={index === progress ? "step" : undefined}><span className={"step-dot " + (index < progress || final ? "step-done" : index === progress ? "step-live" : "")}>{index < progress || final ? "✓" : index + 1}</span>{stage}</li>)}
    </ol></section>
    <section className="panel" id="claim-costs"><h2>{final ? "Final costs" : "Estimated costs"}</h2>
      {payable !== null && <div className="cost-bar" aria-hidden="true"><div style={{ width: (claim.declared ? Math.min(100, payable / claim.declared * 100) : 0) + "%" }}/></div>}
      <dl className="data-list"><dt>Hospital bill</dt><dd>{rupees(claim.declared)}</dd><dt>{final ? "Approved by insurance" : "Estimated insurance cover"}</dt><dd>{payable === null ? "Pending review" : rupees(payable)}</dd><dt>{final ? "Your share" : "Your estimated share"}</dt><dd>{payable === null ? "Pending review" : rupees(claim.declared - payable)}</dd></dl>
    </section>
    <div id="claim-help"><PatientQuestions key={claim.id} claim={claim}/></div>
  </div>;
}
