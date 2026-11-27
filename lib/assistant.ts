import { rupees, type DocumentKind } from "./claims.ts";
import type { PatientClaim } from "./patient.ts";

/**
 * The patient claim assistant: understands questions in English, Hindi or Tamil (including romanized
 * spellings) and answers from the patient's own claim in the selected language. No data leaves the browser.
 */
export type Language = "en" | "hi" | "ta";
export const languages: { id: Language; label: string; speech: string }[] = [
  { id: "en", label: "English", speech: "en-IN" },
  { id: "hi", label: "हिन्दी", speech: "hi-IN" },
  { id: "ta", label: "தமிழ்", speech: "ta-IN" }
];

export type Copy = {
  greeting: string; help: string; chips: [string, string, string, string];
  approved: string; rejected: string; withHospital: string; withInsurer: string;
  missing: (items: string) => string; nothingMissing: string; insurerAsked: (note: string) => string;
  costPending: string; costFinal: (covered: string, owed: string) => string; costEstimate: (covered: string, owed: string) => string;
  nextHospital: string; nextInsurer: string; nextFinal: string;
  note: (text: string) => string; noNote: string; and: string;
  placeholder: string; send: string; listen: string; listening: string; readAloud: string; you: string; assistant: string;
  noVoice: string; micBlocked: string; noSpeech: string; voiceFailed: string;
  documents: Record<DocumentKind, string>;
};

export const copy: Record<Language, Copy> = {
  en: {
    greeting: "Hi! Ask me about your claim: its status, what you owe, what’s missing, or what happens next.",
    help: "I can tell you your claim status, what you owe, which documents are missing, and what happens next.",
    chips: ["Claim status", "What do I owe?", "What’s missing?", "What happens next?"],
    approved: "Your claim has been approved.", rejected: "Your insurer declined the claim.",
    withHospital: "Your hospital is preparing information for the insurer.", withInsurer: "Your insurer is reviewing the claim.",
    missing: (items) => "Your hospital still needs to send: " + items + ".", nothingMissing: "No documents are missing right now.",
    insurerAsked: (note) => "The insurer asked for: " + note,
    costPending: "Your share will be known after the review.",
    costFinal: (covered, owed) => "Insurance approved " + covered + ". Your share is " + owed + ".",
    costEstimate: (covered, owed) => "Insurance is expected to cover " + covered + ". Your estimated share is " + owed + ".",
    nextHospital: "Your hospital needs to complete the claim and send it to the insurer. You don’t need to do anything right now.",
    nextInsurer: "The insurer is checking the claim. The decision will appear on this page.",
    nextFinal: "A decision has been made. See the cost breakdown above.",
    note: (text) => "The insurer’s note: " + text, noNote: "There is no note from the insurer yet.", and: " and ",
    placeholder: "Type your question…", send: "Send", listen: "Ask by voice", listening: "Listening…", readAloud: "Read aloud", you: "You", assistant: "Assistant",
    noVoice: "This browser has no English voice for reading aloud.",
    micBlocked: "Allow microphone access in your browser to ask by voice.",
    noSpeech: "Didn’t catch that. Try again or type your question.",
    voiceFailed: "Voice input is unavailable. Type your question below.",
    documents: {
      "Policy copy": "policy copy", "Signed pre-auth form": "signed pre-authorization form", "Admission advice": "doctor’s admission note",
      "Investigation reports": "test reports", "Photo ID": "photo ID", "Signed discharge summary": "signed discharge summary",
      "Itemized bill": "itemized bill", "Payment receipts": "payment receipts", "Pharmacy invoice": "pharmacy bill",
      "Implant invoice": "implant invoice", "Prescription": "prescription"
    }
  },
  hi: {
    greeting: "नमस्ते! अपने दावे के बारे में पूछें: उसकी स्थिति, आपको कितना देना है, क्या बाकी है, या आगे क्या होगा।",
    help: "मैं आपके दावे की स्थिति, आपके खर्च, बाकी दस्तावेज़ों और अगले कदम के बारे में बता सकता हूँ।",
    chips: ["दावे की स्थिति", "मुझे कितना देना है?", "क्या बाकी है?", "आगे क्या होगा?"],
    approved: "आपका दावा मंज़ूर हो गया है।", rejected: "बीमाकर्ता ने आपका दावा अस्वीकार किया है।",
    withHospital: "आपका अस्पताल बीमाकर्ता के लिए जानकारी तैयार कर रहा है।", withInsurer: "आपका दावा बीमाकर्ता की समीक्षा में है।",
    missing: (items) => "अस्पताल को अभी ये दस्तावेज़ भेजने हैं: " + items + "।", nothingMissing: "अभी कोई दस्तावेज़ बाकी नहीं है।",
    insurerAsked: (note) => "बीमाकर्ता ने यह माँगा है: " + note,
    costPending: "आपका हिस्सा समीक्षा के बाद तय होगा।",
    costFinal: (covered, owed) => "बीमा ने " + covered + " मंज़ूर किए हैं। आपका हिस्सा " + owed + " है।",
    costEstimate: (covered, owed) => "बीमा से लगभग " + covered + " मिलने की उम्मीद है। आपका अनुमानित हिस्सा " + owed + " है।",
    nextHospital: "अस्पताल को दावा पूरा करके बीमाकर्ता को भेजना है। आपको अभी कुछ करने की ज़रूरत नहीं है।",
    nextInsurer: "बीमाकर्ता दावे की जाँच कर रहा है। फ़ैसला इसी पेज पर दिखेगा।",
    nextFinal: "फ़ैसला हो चुका है। ऊपर खर्च का विवरण देखें।",
    note: (text) => "बीमाकर्ता की टिप्पणी: " + text, noNote: "बीमाकर्ता की ओर से अभी कोई टिप्पणी नहीं है।", and: " और ",
    placeholder: "अपना प्रश्न लिखें…", send: "भेजें", listen: "बोलकर पूछें", listening: "सुन रहे हैं…", readAloud: "सुनें", you: "आप", assistant: "सहायक",
    noVoice: "इस ब्राउज़र में हिन्दी आवाज़ उपलब्ध नहीं है।",
    micBlocked: "बोलकर पूछने के लिए ब्राउज़र में माइक्रोफ़ोन की अनुमति दें।",
    noSpeech: "आपकी आवाज़ सुनाई नहीं दी। फिर से कोशिश करें या टाइप करें।",
    voiceFailed: "कृपया अपना प्रश्न टाइप करें।",
    documents: {
      "Policy copy": "पॉलिसी की प्रति", "Signed pre-auth form": "हस्ताक्षरित प्री-ऑथराइज़ेशन फ़ॉर्म", "Admission advice": "डॉक्टर का भर्ती नोट",
      "Investigation reports": "जाँच रिपोर्ट", "Photo ID": "फ़ोटो पहचान पत्र", "Signed discharge summary": "हस्ताक्षरित डिस्चार्ज सारांश",
      "Itemized bill": "विस्तृत बिल", "Payment receipts": "भुगतान की रसीदें", "Pharmacy invoice": "फ़ार्मेसी बिल",
      "Implant invoice": "इम्प्लांट का बिल", "Prescription": "डॉक्टर का पर्चा"
    }
  },
  ta: {
    greeting: "வணக்கம்! உங்கள் கோரிக்கையைப் பற்றிக் கேளுங்கள்: அதன் நிலை, நீங்கள் செலுத்த வேண்டிய தொகை, என்ன ஆவணம் இல்லை, அடுத்து என்ன நடக்கும்.",
    help: "உங்கள் கோரிக்கையின் நிலை, நீங்கள் செலுத்த வேண்டிய தொகை, தேவையான ஆவணங்கள், அடுத்த படி ஆகியவற்றைப் பற்றி நான் சொல்ல முடியும்.",
    chips: ["கோரிக்கையின் நிலை", "நான் எவ்வளவு செலுத்த வேண்டும்?", "என்ன ஆவணம் இல்லை?", "அடுத்து என்ன?"],
    approved: "உங்கள் கோரிக்கை அங்கீகரிக்கப்பட்டது.", rejected: "காப்பீட்டு நிறுவனம் உங்கள் கோரிக்கையை நிராகரித்துள்ளது.",
    withHospital: "உங்கள் மருத்துவமனை காப்பீட்டு நிறுவனத்துக்கான தகவல்களைத் தயார் செய்கிறது.", withInsurer: "உங்கள் கோரிக்கை காப்பீட்டு நிறுவனத்தின் மதிப்பாய்வில் உள்ளது.",
    missing: (items) => "மருத்துவமனை இன்னும் அனுப்ப வேண்டிய ஆவணங்கள்: " + items + ".", nothingMissing: "இப்போது எந்த ஆவணமும் நிலுவையில் இல்லை.",
    insurerAsked: (note) => "காப்பீட்டு நிறுவனம் கேட்டது: " + note,
    costPending: "நீங்கள் செலுத்த வேண்டிய தொகை மதிப்பாய்வுக்குப் பிறகு தெரியவரும்.",
    costFinal: (covered, owed) => "காப்பீடு " + covered + " அங்கீகரித்துள்ளது. நீங்கள் செலுத்த வேண்டிய தொகை " + owed + ".",
    costEstimate: (covered, owed) => "காப்பீடு சுமார் " + covered + " வழங்கும் என எதிர்பார்க்கப்படுகிறது. நீங்கள் செலுத்த வேண்டிய மதிப்பிடப்பட்ட தொகை " + owed + ".",
    nextHospital: "மருத்துவமனை கோரிக்கையை முடித்து காப்பீட்டு நிறுவனத்துக்கு அனுப்ப வேண்டும். இப்போது நீங்கள் எதுவும் செய்ய வேண்டியதில்லை.",
    nextInsurer: "காப்பீட்டு நிறுவனம் கோரிக்கையைச் சரிபார்க்கிறது. முடிவு இந்தப் பக்கத்தில் தெரியும்.",
    nextFinal: "முடிவு எடுக்கப்பட்டுவிட்டது. மேலே உள்ள செலவு விவரத்தைப் பாருங்கள்.",
    note: (text) => "காப்பீட்டு நிறுவனத்தின் குறிப்பு: " + text, noNote: "காப்பீட்டு நிறுவனத்திடமிருந்து இன்னும் குறிப்பு எதுவும் இல்லை.", and: " மற்றும் ",
    placeholder: "உங்கள் கேள்வியை எழுதுங்கள்…", send: "அனுப்பு", listen: "குரலில் கேளுங்கள்", listening: "கேட்கிறது…", readAloud: "சத்தமாகப் படி", you: "நீங்கள்", assistant: "உதவியாளர்",
    noVoice: "இந்த உலாவியில் தமிழ் குரல் இல்லை.",
    micBlocked: "குரலில் கேட்க, உலாவியில் மைக்ரோஃபோன் அனுமதியை வழங்குங்கள்.",
    noSpeech: "உங்கள் குரல் கேட்கவில்லை. மீண்டும் முயலுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.",
    voiceFailed: "குரல் உள்ளீடு கிடைக்கவில்லை. உங்கள் கேள்வியைக் கீழே தட்டச்சு செய்யுங்கள்.",
    documents: {
      "Policy copy": "பாலிசி நகல்", "Signed pre-auth form": "கையொப்பமிட்ட முன் அங்கீகாரப் படிவம்", "Admission advice": "மருத்துவரின் சேர்க்கைப் பரிந்துரை",
      "Investigation reports": "பரிசோதனை அறிக்கைகள்", "Photo ID": "புகைப்பட அடையாள அட்டை", "Signed discharge summary": "கையொப்பமிட்ட டிஸ்சார்ஜ் சுருக்கம்",
      "Itemized bill": "விவர பில்", "Payment receipts": "பணம் செலுத்திய ரசீதுகள்", "Pharmacy invoice": "மருந்தக பில்",
      "Implant invoice": "இம்ப்ளாண்ட் பில்", "Prescription": "மருந்துச் சீட்டு"
    }
  }
};

// Questions are understood in any of the three languages (including romanized Hindi and Tamil);
// answers come back in the language selected.
const intents = {
  status: /status|claim|approv|reject|stuck|where|update|स्थिति|दावा|दावे|मंज़ूर|कहाँ|kahan|நிலை|கோரிக்கை|அங்கீகார|நிராகரி|nilai/i,
  missing: /missing|document|paper|pending|need|required|baaki|baki|dastavez|kagaz|बाकी|दस्तावेज़|दस्तावेज|कागज़|ज़रूरी|चाहिए|ஆவண|காகித|தேவை|நிலுவை|aavanam|thevai/i,
  cost: /cost|bill|pay|amount|share|cover|owe|money|price|paisa|kitna|खर्च|राशि|पैस|कितन|देना|செலவு|பணம்|தொகை|கட்டணம்|எவ்வளவு|செலுத்த|evvalavu|panam|kattan|thogai/i,
  next: /next|now what|happen|when|how long|wait|delay|aage|kab|आगे|कब|समय|इंतज़ार|அடுத்து|எப்போது|நேரம்|காத்திரு|தாமதம்|adutt?hu|eppo/i,
  reason: /why|reason|declin|query|note|kyon|क्यों|कारण|अस्वीकार|ஏன்|காரணம்|குறிப்பு/i,
  greeting: /^\s*(hi|hello|hey|namaste|vanakkam)\b|नमस्ते|வணக்கம்/i
};

export function answerQuestion(question: string, language: Language, claim: PatientClaim) {
  const text = copy[language];
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const parts: string[] = [];
  const asks = (intent: keyof typeof intents) => intents[intent].test(question);
  if (asks("status")) parts.push(claim.status === "Approved" ? text.approved : claim.status === "Rejected" ? text.rejected
    : claim.next.owner === "Hospital" ? text.withHospital : text.withInsurer);
  if (asks("missing")) {
    const names = claim.missing.map((kind) => text.documents[kind] ?? kind);
    parts.push(names.length ? text.missing(names.length > 1 ? names.slice(0, -1).join(", ") + text.and + names.at(-1) : names[0]) : text.nothingMissing);
    if (claim.status === "Queried" && claim.reason) parts.push(text.insurerAsked(claim.reason));
  }
  if (asks("cost")) {
    const covered = claim.approved ?? claim.estimate;
    parts.push(covered === null ? text.costPending
      : (final ? text.costFinal : text.costEstimate)(rupees(covered), rupees(Math.max(0, claim.declared - covered))));
  }
  if (asks("next")) parts.push(final ? text.nextFinal : claim.next.owner === "Hospital" ? text.nextHospital : text.nextInsurer);
  if (asks("reason") && !(claim.status === "Queried" && asks("missing"))) parts.push(claim.reason ? text.note(claim.reason) : text.noNote);
  if (parts.length) return parts.join(" ");
  return asks("greeting") ? text.greeting : text.help;
}
