import { journey, type Claim } from "./claims.ts";

export function patientView(claim: Claim) {
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const withHospital = !final && claim.status !== "Submitted";
  const next = journey(claim);
  return {
    id: claim.id,
    status: claim.status,
    declared: claim.packet.declared,
    estimate: claim.analysis?.estimate ?? null,
    approved: claim.approved,
    reason: final || claim.status === "Queried" ? claim.patientReason : undefined,
    next: {
      owner: next.owner,
      reason: final ? "The insurer issued a decision." : withHospital ? "Your hospital is preparing the requested information." : "Your insurer is checking the claim.",
      action: final ? "Check your cost breakdown below." : "You don’t need to do anything right now."
    }
  };
}

export type PatientClaim = ReturnType<typeof patientView>;
