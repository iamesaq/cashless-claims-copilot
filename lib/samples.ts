import { mandatoryKinds as documentKinds, type Claim, type Packet } from "./claims.ts";

const base: Packet = {
  policyUin: "ZERO-COPAY-PLAN", type: "DISCHARGE", preAuthApproved: true, documents: [...documentKinds], admission: "2026-11-12", discharge: "2026-11-14",
  policyStart: "2026-01-01", policyEnd: "2026-12-31", network: true, accidental: false, priorCoverage: false,
  patient: "Anika Rao", hospital: "Sample City Hospital", policyNumber: "SCH-2026-0101", age: 42,
  diagnosis: "Laparoscopic appendectomy", declared: 4800000, sumInsured: 50000000,
  roomDaily: 400000, lines: [{ name: "Appendectomy package", date: "2026-11-12", amount: 4800000 }]
};

// Each scenario has its own patient so the duplicate-claim check only fires where intended (CLM-017).
function sample(id: string, name: string, patient: string, packet: Partial<Packet>): Claim {
  return { id, name, packet: { ...base, patient, ...packet }, status: "Draft", audit: [] };
}

export const samples = [
  sample("CLM-001", "Clean appendectomy claim", "Anika Rao", {}),
  sample("CLM-002", "Missing discharge summary", "Ravi Kumar", { documents: documentKinds.filter((doc) => doc !== "Signed discharge summary") }),
  sample("CLM-003", "Duplicate lab charges", "Meena Iyer", { declared: 5140000, lines: [
    { name: "Surgical package", date: "2026-11-12", amount: 4460000 },
    { name: "Lab panel", date: "2026-11-13", amount: 340000 },
    { name: "Lab panel", date: "2026-11-13", amount: 340000 }
  ] }),
  sample("CLM-004", "Non-payable items", "Arjun Nair", { policyUin: "HDFHLIP20175V011920", lines: [
    { name: "Hospital services", date: "2026-11-12", amount: 3980000 },
    { name: "Attendant charges", date: "2026-11-12", amount: 820000 }
  ] }),
  sample("CLM-005", "Room-rent sub-limit", "Fatima Sheikh", { policyUin: "HDFHLIP20175V011920", roomDaily: 800000, declared: 15500000, lines: [
    { name: "Room and nursing • 2 days", date: "2026-11-12", amount: 1600000 },
    { name: "Surgery and related services", date: "2026-11-12", amount: 13900000 }
  ] }),
  sample("CLM-006", "Initial waiting period", "Suresh Babu", { policyUin: "HDFHLIP20175V011920", type: "PRE_AUTH", documents: documentKinds.slice(0, 5), policyStart: "2026-10-25", diagnosis: "Fever", discharge: undefined, lines: [] }),
  sample("CLM-007", "Cataract waiting period", "Lakshmi Devi", { policyUin: "HDFHLIP20175V011920", type: "PRE_AUTH", diagnosis: "Cataract", policyStart: "2025-09-12" }),
  sample("CLM-008", "Dengue stay above guideline", "Priya Menon", { diagnosis: "Dengue fever", icd10: "A90", discharge: "2026-11-19" }),
  sample("CLM-009", "Extended dengue stay with documented complication", "Karthik Raman", { diagnosis: "Dengue fever", icd10: "A91", discharge: "2026-11-19", course: "DHF with ICU monitoring for hypotension" }),
  sample("CLM-010", "Transcribed admission advice", "Neha Gupta", { type: "PRE_AUTH", sources: [{ field: "diagnosis", document: "Admission advice (checked transcript)", page: 1 }] }),
  sample("CLM-011", "Patient and date mismatch", "Sanjay Verma", { billPatient: "Sanjiv Verma", billAdmission: "2026-11-13" }),
  sample("CLM-012", "ICU billing discrepancy", "Deepa Pillai", { course: "Managed in general ward only", lines: [
    { name: "ICU bed", date: "2026-11-12", amount: 2400000 }, { name: "Treatment", date: "2026-11-12", amount: 2400000 }
  ] }),
  sample("CLM-013", "Non-network hospital", "Rahul Singh", { type: "PRE_AUTH", network: false }),
  sample("CLM-014", "Cosmetic procedure", "Kavya Reddy", { type: "PRE_AUTH", policyUin: "HDFHLIP20175V011920", diagnosis: "Elective cosmetic rhinoplasty" }),
  sample("CLM-015", "Co-pay and non-payable charges", "Mohammed Irfan", { policyUin: "HDFHLIP20175V011920", lines: [
    { name: "Hospital services", date: "2026-11-12", amount: 4350000 },
    { name: "Attendant charges", date: "2026-11-12", amount: 450000 }
  ] }),
  sample("CLM-016", "Emergency admission, reports to follow", "Vikram Joshi", { type: "PRE_AUTH", emergency: true, accidental: true, diagnosis: "Road traffic accident · femur fracture",
    documents: ["Signed pre-auth form", "Admission advice", "Photo ID"], discharge: undefined, lines: [] }),
  // Same patient, admission, hospital and stage as CLM-002: flagged as a possible repeat submission when both exist.
  sample("CLM-017", "Repeat submission of CLM-002", "Ravi Kumar", {}),
  sample("CLM-018", "Non-payable consumables", "Divya Krishnan", { policyUin: "HDFHLIP20175V011920", lines: [
    { name: "Hospital services", date: "2026-11-12", amount: 4700000 },
    { name: "Gloves and masks", date: "2026-11-12", amount: 50000 },
    { name: "Laundry charges", date: "2026-11-13", amount: 30000 },
    { name: "Television charges", date: "2026-11-13", amount: 20000 }
  ] })
].sort((left, right) => left.id.localeCompare(right.id));
