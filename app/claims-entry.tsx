import LoginScreen from "./login-screen";
import Workspace from "./workspace";

export default function ClaimsEntry({ demoLogin = false }: { demoLogin?: boolean }) {
  // NEXT_PUBLIC_* values are inlined at build time, so they must be referenced literally.
  const named = {
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    DEMO_REVIEWER_USER_ID: process.env.DEMO_REVIEWER_USER_ID,
    DEMO_PATIENT_USER_ID: process.env.DEMO_PATIENT_USER_ID
  };
  const settings = Object.values(named);
  if (settings.some(Boolean) && !settings.every(Boolean)) {
    const missing = Object.entries(named).filter(([, value]) => !value).map(([key]) => key);
    return <main className="sign-in"><section className="panel"><h1>Hosted setup incomplete</h1>
      <p>Configure the Supabase connection and the assigned demo reviewer and patient accounts, then rebuild the application.</p>
      <p>Missing: <code>{missing.join(", ")}</code></p>
      <p className="muted">To run the browser-only demo instead, remove all five of these variables and redeploy.</p></section></main>;
  }
  const hosted = settings.every(Boolean);
  if (!hosted && demoLogin) return <LoginScreen />;
  return <Workspace hosted={hosted} />;
}
