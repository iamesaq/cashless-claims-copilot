import type { Metadata } from "next";
import ClaimsEntry from "../claims-entry";

export const metadata: Metadata = { title: "Cashless Claims Copilot — Sign in" };

export default function LoginPage() {
  return <ClaimsEntry demoLogin />;
}
