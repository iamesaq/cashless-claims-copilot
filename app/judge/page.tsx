import type { Metadata } from "next";
import Workspace from "../workspace";

export const metadata: Metadata = { title: "Cashless Claims Copilot — Judge access" };

// Judge access: the full workspace without an account. Hospital, Reviewer and Patient are switched from the top bar,
// and claims live in this browser only, so it never touches the hosted database.
export default function JudgePage() {
  return <Workspace hosted={false}/>;
}
