import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Judge access: signs in to a pre-made account for the chosen role, so reviewers of the project skip the login form.
// It is off unless JUDGE_ACCESS=on, and each role needs JUDGE_<ROLE>_EMAIL and JUDGE_<ROLE>_PASSWORD.
const roles = ["hospital", "reviewer", "patient"] as const;
type Role = typeof roles[number];

function credentials(role: Role) {
  const key = role.toUpperCase();
  const email = process.env["JUDGE_" + key + "_EMAIL"];
  const password = process.env["JUDGE_" + key + "_PASSWORD"];
  return process.env.JUDGE_ACCESS === "on" && email && password ? { email, password } : null;
}

export async function GET() {
  return NextResponse.json({ roles: roles.filter((role) => credentials(role)) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { role?: string };
  const role = roles.find((item) => item === body.role);
  const login = role && credentials(role);
  if (!login) return NextResponse.json({ error: "Judge access is not available for this role." }, { status: 404 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Hosted setup is incomplete." }, { status: 500 });
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).auth.signInWithPassword(login);
  if (error || !data.session) return NextResponse.json({ error: "Judge sign-in failed. Check the judge account settings." }, { status: 502 });
  return NextResponse.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }, { headers: { "Cache-Control": "no-store" } });
}
