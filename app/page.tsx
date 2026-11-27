import Workspace from "./workspace";

export default function Home() {
  const settings = [process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, process.env.DEMO_REVIEWER_USER_ID, process.env.DEMO_PATIENT_USER_ID];
  if (settings.some(Boolean) && !settings.every(Boolean)) {
    return <main className="sign-in"><section className="panel"><h1>Hosted setup incomplete</h1>
      <p>Configure the Supabase connection and the assigned demo reviewer and patient accounts, then rebuild the application.</p></section></main>;
  }
  return <Workspace hosted={settings.every(Boolean)} />;
}
