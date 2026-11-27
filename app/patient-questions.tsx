"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Send, Volume2 } from "lucide-react";
import type { PatientClaim } from "@/lib/patient";
import { answerQuestion, copy, languages, type Language } from "@/lib/assistant";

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

type Message = { id: number; from: "patient" | "assistant"; text: string; language: Language };

export default function PatientQuestions({ claim }: { claim: PatientClaim }) {
  const [language, setLanguage] = useState<Language>("en");
  const [messages, setMessages] = useState<Message[]>([{ id: 0, from: "assistant", text: copy.en.greeting, language: "en" }]);
  const [question, setQuestion] = useState("");
  const [listening, setListening] = useState(false);
  const [warning, setWarning] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const text = copy[language];
  const speechLang = languages.find((item) => item.id === language)!.speech;

  useEffect(() => {
    const browser = window as VoiceWindow;
    setCanListen(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    const synth = window.speechSynthesis;
    setCanSpeak(Boolean(synth));
    const loadVoices = () => setVoices(synth?.getVoices() ?? []);
    loadVoices();
    synth?.addEventListener?.("voiceschanged", loadVoices);
    return () => { recognition.current?.abort(); synth?.cancel(); synth?.removeEventListener?.("voiceschanged", loadVoices); };
  }, []);

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages]);

  const voiceFor = (lang: Language) => {
    const code = languages.find((item) => item.id === lang)!.speech;
    return voices.find((item) => item.lang.replace("_", "-") === code) ?? voices.find((item) => item.lang.toLowerCase().startsWith(lang));
  };
  // Without a matching voice the browser would read Hindi or Tamil with an English voice, so offer no read-aloud then.
  const canRead = (lang: Language) => canSpeak && (lang === "en" || voices.length === 0 || !!voiceFor(lang));

  function speak(message: string, lang: Language) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = languages.find((item) => item.id === lang)!.speech;
    const voice = voiceFor(lang);
    if (voice) utterance.voice = voice;
    synth.cancel();
    synth.speak(utterance);
  }

  function ask(raw: string, byVoice = false) {
    const asked = raw.trim();
    if (!asked) return;
    const reply = answerQuestion(asked, language, claim);
    setMessages((current) => [...current,
      { id: nextId.current++, from: "patient", text: asked, language },
      { id: nextId.current++, from: "assistant", text: reply, language }]);
    setQuestion("");
    // A spoken question gets a spoken answer.
    if (byVoice && canRead(language)) speak(reply, language);
  }

  function listen() {
    const browser = window as VoiceWindow;
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Engine) return;
    const engine = new Engine();
    recognition.current = engine;
    engine.lang = speechLang;
    engine.interimResults = false;
    engine.maxAlternatives = 1;
    engine.onresult = (event) => ask(event.results[0][0].transcript, true);
    engine.onerror = (event) => setWarning(event?.error === "not-allowed" || event?.error === "service-not-allowed" ? text.micBlocked
      : event?.error === "no-speech" ? text.noSpeech : text.voiceFailed);
    engine.onend = () => setListening(false);
    setWarning("");
    try { engine.start(); setListening(true); } catch { setWarning(text.voiceFailed); setListening(false); }
  }

  function chooseLanguage(next: Language) {
    setLanguage(next);
    setWarning("");
    window.speechSynthesis?.cancel();
    setMessages((current) => [...current, { id: nextId.current++, from: "assistant", text: copy[next].greeting, language: next }]);
  }

  return <section className="panel chat" aria-labelledby="chat-title">
    <div className="chat-head">
      <div><h2 id="chat-title">Claim assistant</h2><small>Type or speak · English, हिन्दी, தமிழ்</small></div>
      <label className="chat-language"><span className="sr-only">Language</span>
        <select disabled={listening} value={language} onChange={(event) => chooseLanguage(event.target.value as Language)}>
          {languages.map((item) => <option key={item.id} value={item.id} lang={item.speech}>{item.label}</option>)}</select></label>
    </div>
    <div className="chat-log" role="log" aria-live="polite" ref={log}>
      {messages.map((message) => <div key={message.id} className={"msg msg-" + message.from} lang={languages.find((item) => item.id === message.language)!.speech}>
        <span className="sr-only">{message.from === "patient" ? copy[message.language].you : copy[message.language].assistant}: </span>
        <p>{message.text}</p>
        {message.from === "assistant" && message.id > 0 && canRead(message.language) && <button type="button" className="msg-speak" onClick={() => speak(message.text, message.language)}
          aria-label={copy[message.language].readAloud}><Volume2 size={14} aria-hidden="true"/>{copy[message.language].readAloud}</button>}
      </div>)}
    </div>
    {canSpeak && language !== "en" && voices.length > 0 && !voiceFor(language) && <p className="chat-note" lang={speechLang}>{text.noVoice}</p>}
    <div className="chips" role="group" aria-label="Suggested questions" lang={speechLang}>
      {text.chips.map((chip) => <button type="button" key={chip} className="chip" onClick={() => ask(chip)}>{chip}</button>)}
    </div>
    <form className="chat-input" onSubmit={(event) => { event.preventDefault(); ask(question); }}>
      <input lang={speechLang} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={text.placeholder} maxLength={300} aria-label={text.placeholder}/>
      {canListen && <button type="button" className={"secondary icon-button" + (listening ? " is-listening" : "")} onClick={listen} disabled={listening}
        aria-label={listening ? text.listening : text.listen} title={text.listen}><Mic size={17} aria-hidden="true"/></button>}
      <button className="primary icon-button" aria-label={text.send} title={text.send} disabled={!question.trim()}><Send size={17} aria-hidden="true"/></button>
    </form>
    {listening && <p className="chat-note" role="status" lang={speechLang}>{text.listening}</p>}
    {warning && <p className="chat-note" role="status" lang={speechLang}>{warning}</p>}
  </section>;
}
