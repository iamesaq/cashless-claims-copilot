import { journey, requiredDocuments, type Claim, type DocumentKind } from "./claims.ts";

/** Patients see a claim once the hospital has run a pre-check or submitted it. */
export function visibleToPatient(claim: Claim) {
  return !!claim.analysis || claim.audit.some((entry) => entry.action === "Submitted to insurer");
}

export function patientView(claim: Claim) {
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const withHospital = !final && claim.status !== "Submitted";
  const next = journey(claim);
  // Only document names leave this function: no clinical notes, reviewer rationale or audit details.
  const missing: DocumentKind[] = final ? [] : requiredDocuments(claim.packet).filter((kind) => !claim.packet.documents.includes(kind));
  return {
    id: claim.id,
    status: claim.status,
    declared: claim.packet.declared,
    estimate: claim.analysis?.estimate ?? null,
    approved: claim.approved,
    missing,
    reason: final || claim.status === "Queried" ? claim.patientReason : undefined,
    next: {
      owner: next.owner,
      reason: final ? "The insurer issued a decision." : withHospital ? "Your hospital is preparing the requested information." : "Your insurer is checking the claim.",
      action: final ? "Check your cost breakdown below." : "You don’t need to do anything right now."
    }
  };
}

export type PatientClaim = ReturnType<typeof patientView>;
