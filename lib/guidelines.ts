/**
 * Reference length-of-stay ranges for uncomplicated adult admissions.
 *
 * These are typical ranges compiled for this prototype from common clinical practice. They are a screening aid,
 * not a payment rule: validate them against the insurer's or TPA's own clinical guideline (for example the average
 * length of stay published with a health benefit package) before relying on them.
 */
export type StayGuideline = {
  condition: string;
  icd10: string[];
  match: RegExp;
  typical: [number, number];
  reviewAbove: number;
  dayCare?: boolean;
  /** Documented complications that justify a longer stay. */
  exceptions: RegExp;
};

export const stayGuidelines: StayGuideline[] = [
  { condition: "Cataract surgery", icd10: ["H25", "H26"], match: /cataract|phaco/i, typical: [0, 1], reviewAbove: 1, dayCare: true, exceptions: /endophthalmitis|glaucoma|complicat/i },
  { condition: "Appendectomy", icd10: ["K35", "K36", "K37"], match: /append/i, typical: [1, 3], reviewAbove: 3, exceptions: /perforat|abscess|peritonitis|sepsis|ICU/i },
  { condition: "Cholecystectomy", icd10: ["K80", "K81"], match: /cholecyst|gall ?stone|gallbladder/i, typical: [1, 3], reviewAbove: 3, exceptions: /conver|CBD|pancreatitis|ICU/i },
  { condition: "Inguinal hernia repair", icd10: ["K40"], match: /hernia/i, typical: [1, 2], reviewAbove: 2, exceptions: /strangulat|obstruct|ICU/i },
  { condition: "Normal delivery", icd10: ["O80"], match: /normal delivery|vaginal delivery/i, typical: [1, 2], reviewAbove: 3, exceptions: /PPH|h(a)?emorrhage|eclampsia|NICU|ICU/i },
  { condition: "Caesarean section", icd10: ["O82"], match: /caesarean|cesarean|LSCS|c-section/i, typical: [3, 4], reviewAbove: 5, exceptions: /PPH|h(a)?emorrhage|eclampsia|infection|NICU|ICU/i },
  { condition: "Dengue fever", icd10: ["A90", "A91"], match: /dengue/i, typical: [3, 5], reviewAbove: 5, exceptions: /DHF|h(a)?emorrhagic|shock|ICU|hypotension|warning sign/i },
  { condition: "Typhoid fever", icd10: ["A01"], match: /typhoid|enteric fever/i, typical: [4, 7], reviewAbove: 7, exceptions: /perforat|encephalopathy|ICU/i },
  { condition: "Malaria", icd10: ["B50", "B51", "B54"], match: /malaria/i, typical: [3, 5], reviewAbove: 5, exceptions: /cerebral|severe|ICU/i },
  { condition: "Acute gastroenteritis", icd10: ["A09"], match: /gastroenteritis|diarrh/i, typical: [1, 3], reviewAbove: 3, exceptions: /shock|renal|severe dehydration|ICU/i },
  { condition: "Community-acquired pneumonia", icd10: ["J18"], match: /pneumonia/i, typical: [4, 6], reviewAbove: 7, exceptions: /ventilat|sepsis|empyema|ICU/i },
  { condition: "Acute myocardial infarction", icd10: ["I21"], match: /myocardial infarction|heart attack|\bN?STEMI\b/i, typical: [4, 7], reviewAbove: 7, exceptions: /cardiogenic shock|CABG|arrhythmia|heart failure/i },
  { condition: "Total knee replacement", icd10: ["M17"], match: /knee replacement|\bTKR\b|knee arthroplasty/i, typical: [3, 5], reviewAbove: 6, exceptions: /bilateral|infection|DVT|ICU/i },
  { condition: "Femur fracture fixation", icd10: ["S72"], match: /femur|hip fracture/i, typical: [4, 7], reviewAbove: 8, exceptions: /polytrauma|infection|ICU/i }
];

/** Prefer the ICD-10 code when present; otherwise match the diagnosis and procedure text. */
export function findStayGuideline(diagnosis: string, procedure?: string, icd10?: string) {
  const code = icd10?.trim().toUpperCase();
  return (code && stayGuidelines.find((row) => row.icd10.some((prefix) => code.startsWith(prefix))))
    || stayGuidelines.find((row) => row.match.test(diagnosis + " " + (procedure ?? "")));
}

export function stayNights(admission: string, discharge: string) {
  return Math.round((Date.parse(discharge) - Date.parse(admission)) / 86400000);
}
