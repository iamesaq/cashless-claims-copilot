"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Volume2 } from "lucide-react";
import { rupees } from "@/lib/claims";
import type { PatientClaim } from "@/lib/patient";

type Recognition = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
type VoiceWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

type Language = "en" | "hi" | "ta";
const languages: { id: Language; label: string; speech: string }[] = [
  { id: "en", label: "English", speech: "en-IN" },
  { id: "hi", label: "हिन्दी", speech: "hi-IN" },
  { id: "ta", label: "தமிழ்", speech: "ta-IN" }
];

// All patient-facing text, per language. Amounts are inserted with rupees().
const copy: Record<Language, {
  question: string; placeholder: string; ask: string; listen: string; listening: string; readAloud: string;
  noVoice: string; micBlocked: string; noSpeech: string; voiceFailed: string;
  sharePending: string; share: (amount: string) => string; estimatedShare: (amount: string) => string;
  approved: string; rejected: string; waitingHospital: string; inReview: string; help: string;
}> = {
  en: {
    question: "Your question", placeholder: "How much do I have to pay?", ask: "Ask", listen: "Ask by voice", listening: "Listening…", readAloud: "Read aloud",
    noVoice: "This browser has no English voice for reading aloud.",
    micBlocked: "Allow microphone access in your browser to ask by voice.",
    noSpeech: "Didn’t catch that. Try again or type your question.",
    voiceFailed: "Voice input is unavailable. Type your question below.",
    sharePending: "Your share is pending review.",
    share: (amount) => "Your share is " + amount + ".", estimatedShare: (amount) => "Your estimated share is " + amount + ".",
    approved: "", rejected: "", waitingHospital: "", inReview: "",
    help: "Ask about your claim status or your share of the bill."
  },
  hi: {
    question: "आपका प्रश्न", placeholder: "मुझे कितना देना है?", ask: "पूछें", listen: "बोलकर पूछें", listening: "सुन रहे हैं…", readAloud: "सुनें",
    noVoice: "इस ब्राउज़र में हिन्दी आवाज़ उपलब्ध नहीं है।",
    micBlocked: "बोलकर पूछने के लिए ब्राउज़र में माइक्रोफ़ोन की अनुमति दें।",
    noSpeech: "आपकी आवाज़ सुनाई नहीं दी। फिर से कोशिश करें या टाइप करें।",
    voiceFailed: "कृपया अपना प्रश्न टाइप करें।",
    sharePending: "आपका हिस्सा समीक्षा के बाद तय होगा।",
    share: (amount) => "आपका हिस्सा " + amount + " है।", estimatedShare: (amount) => "आपका अनुमानित हिस्सा " + amount + " है।",
    approved: "आपका दावा मंज़ूर हो गया है।", rejected: "बीमाकर्ता ने आपका दावा अस्वीकार किया है।",
    waitingHospital: "अस्पताल से जानकारी की प्रतीक्षा है।", inReview: "आपका दावा बीमाकर्ता की समीक्षा में है।",
    help: "आप दावे की स्थिति या अपने खर्च के बारे में पूछ सकते हैं।"
  },
  ta: {
    question: "உங்கள் கேள்வி", placeholder: "நான் எவ்வளவு செலுத்த வேண்டும்?", ask: "கேளுங்கள்", listen: "குரலில் கேளுங்கள்", listening: "கேட்கிறது…", readAloud: "சத்தமாகப் படி",
    noVoice: "இந்த உலாவியில் தமிழ் குரல் இல்லை.",
    micBlocked: "குரலில் கேட்க, உலாவியில் மைக்ரோஃபோன் அனுமதியை வழங்குங்கள்.",
    noSpeech: "உங்கள் குரல் கேட்கவில்லை. மீண்டும் முயலுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.",
    voiceFailed: "குரல் உள்ளீடு கிடைக்கவில்லை. உங்கள் கேள்வியைக் கீழே தட்டச்சு செய்யுங்கள்.",
    sharePending: "நீங்கள் செலுத்த வேண்டிய தொகை மதிப்பாய்வுக்குப் பிறகு தெரியவரும்.",
    share: (amount) => "நீங்கள் செலுத்த வேண்டிய தொகை " + amount + ".",
    estimatedShare: (amount) => "நீங்கள் செலுத்த வேண்டிய மதிப்பிடப்பட்ட தொகை " + amount + ".",
    approved: "உங்கள் கோரிக்கை அங்கீகரிக்கப்பட்டது.", rejected: "காப்பீட்டு நிறுவனம் உங்கள் கோரிக்கையை நிராகரித்துள்ளது.",
    waitingHospital: "மருத்துவமனையிடமிருந்து தகவலுக்காகக் காத்திருக்கிறது.", inReview: "உங்கள் கோரிக்கை காப்பீட்டு நிறுவனத்தின் மதிப்பாய்வில் உள்ளது.",
    help: "உங்கள் கோரிக்கையின் நிலை அல்லது நீங்கள் செலுத்த வேண்டிய தொகை பற்றிக் கேளுங்கள்."
  }
};

// Keywords in English, Hindi and Tamil, including common romanized spellings (Hinglish and Tanglish).
const costWords = /cost|bill|pay|amount|share|cover|owe|money|paisa|kitna|खर्च|राशि|पैस|कितन|बिल|செலவு|பணம்|தொகை|கட்டணம்|எவ்வளவு|பில்|செலுத்த|evvalavu|panam|kattanam|thogai/i;
const statusWords = /status|claim|wait|delay|where|when|stuck|discharge|approve|kahan|kab|दाव|कहाँ|कब|स्थिति|நிலை|கோரிக்கை|க்ளைம்|எப்போது|எங்கே|தாமதம்|டிஸ்சார்ஜ்|அங்கீகார|nilai|eppo|enga/i;

export default function PatientQuestions({ claim }: { claim: PatientClaim }) {
  const [language, setLanguage] = useState<Language>("en");
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [listening, setListening] = useState(false);
  const [warning, setWarning] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const text = copy[language];
  const speechLang = languages.find((item) => item.id === language)!.speech;

  useEffect(() => {
    const browser = window as VoiceWindow;
    setCanListen(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    const synth = window.speechSynthesis;
    setCanSpeak(Boolean(synth));
    // Voices load asynchronously in most browsers.
    const loadVoices = () => setVoices(synth?.getVoices() ?? []);
    loadVoices();
    synth?.addEventListener?.("voiceschanged", loadVoices);
    return () => { recognition.current?.abort(); synth?.cancel(); synth?.removeEventListener?.("voiceschanged", loadVoices); };
  }, []);

  const cost = claim.approved ?? claim.estimate;
  const owed = cost === null ? null : rupees(claim.declared - cost);
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const money = owed === null ? text.sharePending : final ? text.share(owed) : text.estimatedShare(owed);
  const status = language === "en" ? claim.next.reason
    : claim.status === "Approved" ? text.approved : claim.status === "Rejected" ? text.rejected
    : claim.next.owner === "Hospital" ? text.waitingHospital : text.inReview;
  const asksCost = costWords.test(asked);
  const asksStatus = statusWords.test(asked);
  const answer = asksCost || asksStatus ? [asksStatus ? status : "", asksCost ? money : "", claim.reason ?? ""].filter(Boolean).join(" ") : text.help;
  // Prefer an exact regional voice (ta-IN), then any voice in that language (ta).
  const voice = voices.find((item) => item.lang.replace("_", "-") === speechLang) ?? voices.find((item) => item.lang.toLowerCase().startsWith(language));

  function listen() {
    const browser = window as VoiceWindow;
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Engine) return;
    const engine = new Engine();
    recognition.current = engine;
    engine.lang = speechLang;
    engine.interimResults = false;
    engine.maxAlternatives = 1;
    engine.onresult = (event) => { const heard = event.results[0][0].transcript; setQuestion(heard); setAsked(heard); };
    engine.onerror = (event) => setWarning(event?.error === "not-allowed" || event?.error === "service-not-allowed" ? text.micBlocked
      : event?.error === "no-speech" ? text.noSpeech : text.voiceFailed);
    engine.onend = () => setListening(false);
    setWarning("");
    try { engine.start(); setListening(true); } catch { setWarning(text.voiceFailed); setListening(false); }
  }

  function speak() {
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.lang = speechLang;
    if (voice) utterance.voice = voice;
    synth.cancel();
    synth.speak(utterance);
  }

  // Without a matching voice the browser would read Tamil or Hindi text with an English voice, so say so instead.
  const voiceMissing = language !== "en" && voices.length > 0 && !voice;

  return <section className="panel stack"><h2>Ask about your claim</h2>
    <label>Language<select disabled={listening} value={language} onChange={(event) => { setLanguage(event.target.value as Language); setWarning(""); }}>
      {languages.map((item) => <option key={item.id} value={item.id} lang={item.speech}>{item.label}</option>)}</select></label>
    <form className="stack" onSubmit={(event) => { event.preventDefault(); setAsked(question.trim()); }}>
      <label lang={speechLang}>{text.question}<input lang={speechLang} value={question} onChange={(event) => setQuestion(event.target.value)}
        placeholder={text.placeholder} maxLength={300} required /></label>
      <div className="dialog-actions">{canListen && <button type="button" className="secondary" onClick={listen} disabled={listening}>
        <Mic size={16} aria-hidden="true"/>{listening ? text.listening : text.listen}</button>}
        <button className="primary">{text.ask}</button></div>
    </form>
    {warning && <p role="status" lang={speechLang}>{warning}</p>}
    {asked && <div aria-live="polite" lang={speechLang}><p>{answer}</p>
      {canSpeak && (voiceMissing
        ? <p className="muted">{text.noVoice}</p>
        : <button className="quiet" onClick={speak}><Volume2 size={16} aria-hidden="true"/>{text.readAloud}</button>)}</div>}
  </section>;
}
