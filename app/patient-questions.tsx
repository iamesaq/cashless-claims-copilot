"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Volume2 } from "lucide-react";
import { rupees } from "@/lib/claims";
import type { PatientClaim } from "@/lib/patient";

type Recognition = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: ((event: { results: { transcript: string }[][] }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};
type VoiceWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export default function PatientQuestions({ claim }: { claim: PatientClaim }) {
  const [hindi, setHindi] = useState(false);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [listening, setListening] = useState(false);
  const [warning, setWarning] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const [canListen, setCanListen] = useState(false);
  useEffect(() => {
    const browser = window as VoiceWindow;
    setCanListen(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    return () => { recognition.current?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  const cost = claim.approved ?? claim.estimate;
  const owed = cost === null ? null : rupees(claim.declared - cost);
  const final = claim.status === "Approved" || claim.status === "Rejected";
  const money = owed === null ? (hindi ? "आपका हिस्सा समीक्षा के बाद तय होगा।" : "Your share is pending review.") :
    hindi ? (final ? "आपका हिस्सा " : "आपका अनुमानित हिस्सा ") + owed + " है।" :
    (final ? "Your share is " : "Your estimated share is ") + owed + ".";
  const status = hindi ? (claim.status === "Approved" ? "आपका दावा मंज़ूर हो गया है।" :
    claim.status === "Rejected" ? "बीमाकर्ता ने आपका दावा अस्वीकार किया है।" :
    claim.next.owner === "Hospital" ? "अस्पताल से जानकारी की प्रतीक्षा है।" : "आपका दावा बीमाकर्ता की समीक्षा में है।") : claim.next.reason;
  const asksCost = /cost|bill|pay|amount|share|cover|owe|paisa|kitna|खर्च|राशि|पैस|कितन/i.test(asked);
  const asksStatus = /status|claim|wait|delay|where|when|stuck|discharge|kahan|kab|दाव|कहाँ|कब|स्थिति/i.test(asked);
  const answer = asksCost || asksStatus ? [asksStatus ? status : "", asksCost ? money : "", claim.reason ?? ""].filter(Boolean).join(" ") :
    (hindi ? "आप दावे की स्थिति या अपने खर्च के बारे में पूछ सकते हैं।" : "Ask about your claim status or your share of the bill.");
  function listen() {
    const browser = window as VoiceWindow;
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Engine) return;
    const engine = new Engine();
    recognition.current = engine;
    engine.lang = hindi ? "hi-IN" : "en-IN";
    engine.onresult = (event) => { const text = event.results[0][0].transcript; setQuestion(text); setAsked(text); };
    engine.onerror = () => setWarning(hindi ? "कृपया अपना प्रश्न टाइप करें।" : "Voice input is unavailable. Type your question below.");
    engine.onend = () => setListening(false);
    setWarning("");
    try { engine.start(); setListening(true); } catch { engine.onerror(); }
  }
  return <section className="panel stack"><h2>Ask about your claim</h2>
    <label>Language<select disabled={listening} value={hindi ? "hi" : "en"} onChange={(event) => { setHindi(event.target.value === "hi"); setWarning(""); }}>
      <option value="en">English</option><option value="hi">हिन्दी</option></select></label>
    <form className="stack" onSubmit={(event) => { event.preventDefault(); setAsked(question.trim()); }}>
      <label>{hindi ? "आपका प्रश्न" : "Your question"}<input value={question} onChange={(event) => setQuestion(event.target.value)}
        placeholder={hindi ? "मुझे कितना देना है?" : "How much do I have to pay?"} maxLength={300} required /></label>
      <div className="dialog-actions">{canListen && <button type="button" className="secondary" onClick={listen} disabled={listening}><Mic size={16}/>{listening ? "Listening…" : "Use microphone"}</button>}
        <button className="primary">{hindi ? "पूछें" : "Ask"}</button></div>
    </form>
    {warning && <p role="status">{warning}</p>}
    {asked && <div aria-live="polite"><p>{answer}</p>{typeof window !== "undefined" && window.speechSynthesis && <button className="quiet" onClick={() => {
      const utterance = new SpeechSynthesisUtterance(answer); utterance.lang = hindi ? "hi-IN" : "en-IN";
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance);
    }}><Volume2 size={16}/>{hindi ? "सुनें" : "Read aloud"}</button>}</div>}
  </section>;
}
