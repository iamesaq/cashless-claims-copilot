"use client";

import { useState } from "react";
import Link from "next/link";
import { AtSign, Eye, EyeOff, Gavel, LockKeyhole, ShieldCheck, Zap } from "lucide-react";
import styles from "./login-screen.module.css";

type LoginProps = {
  onSignIn?: (email: string, password: string) => Promise<void>;
  ready?: boolean;
  busy?: boolean;
  error?: string;
  judgeRoles?: string[];
  onJudge?: (role: string) => Promise<void>;
};

const roleLabels: Record<string, string> = { hospital: "Hospital Desk", reviewer: "Reviewer Workbench", patient: "Patient Portal" };

export default function LoginScreen({ onSignIn, ready = true, busy = false, error, judgeRoles = [], onJudge }: LoginProps) {
  const [visible, setVisible] = useState(false);
  const demo = !onSignIn;

  return <div className={styles.screen}>
    <header className={styles.header}>
      <div className={styles.bar}>
        <div className={styles.brand}>
          <span className={styles.logo}><ShieldCheck size={23} aria-hidden="true"/></span>
          <div><strong>Cashless Claims Copilot</strong><small>Clinical &amp; TPA Operations</small></div>
        </div>
        <span className={styles.access}><LockKeyhole size={14} aria-hidden="true"/>Account access</span>
      </div>
    </header>

    <main className={styles.stage}>
      <aside className={styles.precheck}>
        <span><Zap size={19} aria-hidden="true"/></span>
        <div><strong>Claim pre-check</strong><p>Check documents and billing before submission</p></div>
      </aside>
      <aside className={styles.review}>
        <span><Gavel size={19} aria-hidden="true"/></span>
        <div><strong>Human review</strong><p>Reviewer sign-off on claim decisions</p></div>
      </aside>

      <section className={styles.card} aria-labelledby="sign-in-title">
        <div>
          <span className={styles.badge}><ShieldCheck size={15} aria-hidden="true"/> Clinical access</span>
          <h1 id="sign-in-title">Sign in to Claims Copilot</h1>
          <p className={styles.intro}>Coordinate cashless pre-authorizations, discharge clearances, and claim reviews across your care network.</p>
        </div>
        {demo ? <div className={styles.form}>
          {/* Without account storage configured there is nothing to sign in to, so go straight to the workspace. */}
          <Link className={styles.continue} href="/">Continue to Workspace</Link>
        </div> : <form className={styles.form} onSubmit={(event) => {
          event.preventDefault();
          if (!onSignIn || busy || !ready) return;
          const credentials = new FormData(event.currentTarget);
          void onSignIn(String(credentials.get("email")).trim(), String(credentials.get("password")));
        }}>
          <label htmlFor="login-email">Work email</label>
          <div className={styles.field}>
            <AtSign size={18} aria-hidden="true"/>
            <input id="login-email" name="email" type="email" autoComplete="username" placeholder="coordinator@hospital.in" disabled={busy} required/>
          </div>
          <label htmlFor="login-password">Password</label>
          <div className={styles.field}>
            <LockKeyhole size={18} aria-hidden="true"/>
            <input id="login-password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" disabled={busy} required/>
            <button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-controls="login-password"
              disabled={busy} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button className={styles.continue} disabled={!ready || busy} type="submit">
            {busy ? "Signing in…" : "Continue to Workspace"}
          </button>
        </form>}
        {onJudge && judgeRoles.length > 0 && <div className={styles.form} role="group" aria-label="Judge access">
          <label>Judge access · no account needed</label>
          {judgeRoles.map((role) => <button key={role} type="button" className={styles.continue} disabled={!ready || busy}
            onClick={() => void onJudge(role)}>Open {roleLabels[role] ?? role}</button>)}
        </div>}
      </section>
    </main>

    <footer className={styles.footer}>
      <div className={styles.bar}>
        <span><i aria-hidden="true"/>Cashless Claims Copilot</span>
        <span>Hospital · Reviewer · Patient</span>
      </div>
    </footer>
  </div>;
}
