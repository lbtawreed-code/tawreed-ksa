import { useCallback, useEffect, useRef, useState } from "react";
import { Send, House, Sparkles, Mic, Square, FileText, RefreshCw, AlertTriangle, MessageSquarePlus, Trash2, WandSparkles, Copy, Check } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import mascotFace from "@/assets/etimad-mascot.png";
import tawreedLogo from "@/assets/etimad.png";
import mofLogo from "@/assets/mof.jpg";
import logoAr from "@/assets/etimad.png";
import { dict, type Lang } from "@/lib/i18n";
import { Card } from "@/components/ui/card";
import { QuestionHelper } from "@/components/QuestionHelper";
import { helperText, recentTurns } from "@/lib/refine";

import { AskError, failureOf, failureText, reasonOf } from "@/lib/failure";

const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const WEBHOOK_URL = isLocal
  ? "http://localhost:5680/webhook/tawreed-ksa-chat"
  : "https://n8n.lbtawreed.online/webhook/tawreed-ksa-chat";
const STATUS_URL = WEBHOOK_URL.replace(/tawreed-ksa-chat$/, "tawreed-ksa-status");
const REFINE_URL = WEBHOOK_URL.replace(/tawreed-ksa-chat$/, "tawreed-ksa-refine");
const POLL_MS = 3000;
// The agent reads only the last KEPT_QUESTIONS answered questions of a conversation as context.
// Keep this equal to the LIMIT of the "Earlier Chat Messages" node in the TAWREED KSA workflow.
const KEPT_QUESTIONS = 6;

const contextNotice = {
  ar: {
    title: "تنبيه: سياق المحادثة محدود",
    body: (from: number, to: number, kept: number) =>
      `يأخذ توريد في الحسبان آخر ${kept} أسئلة فقط من هذه المحادثة. سؤالك التالي لن يأخذ في الحسبان ${from === to ? `السؤال ${from}` : `الأسئلة من ${from} إلى ${to}`}:`,
    hint: "لكي تبقى جميع الوقائع محسوبة، ابدأ محادثة جديدة وأعد ذكر الوقائع الأساسية في سؤالك.",
    newChat: "محادثة جديدة",
  },
  en: {
    title: "Note: limited conversation context",
    body: (from: number, to: number, kept: number) =>
      `Tawreed takes into account only the last ${kept} questions of this conversation. Your next question will no longer consider ${from === to ? `question ${from}` : `questions ${from} to ${to}`}:`,
    hint: "To keep all the facts in view, start a new conversation and restate the key facts in your question.",
    newChat: "New conversation",
  },
  fr: {
    title: "Attention : contexte de conversation limité",
    body: (from: number, to: number, kept: number) =>
      `Tawreed ne tient compte que des ${kept} dernières questions de cette conversation. Votre prochaine question ne tiendra plus compte ${from === to ? `de la question ${from}` : `des questions ${from} à ${to}`} :`,
    hint: "Pour garder tous les faits, commencez une nouvelle conversation et rappelez les faits essentiels dans votre question.",
    newChat: "Nouvelle conversation",
  },
};
const MAX_WAIT_MS = 18 * 60 * 1000;

// Asks the agent in async mode: n8n replies at once with a jobId, then the answer is
// fetched from the status webhook. This keeps every request under Cloudflare's
// 100-second limit. If the workflow answers directly (no jobId), that answer is used.
async function askAgent(body: FormData): Promise<any> {
  body.set("async", "1");
  const res = await fetch(WEBHOOK_URL, { method: "POST", body }).catch(() => { throw new AskError("offline"); });
  if (!res.ok) throw new AskError("unavailable");
  const first = await res.json();
  if (!first?.jobId) return first;
  const deadline = Date.now() + MAX_WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    let job: any;
    try {
      const st = await fetch(`${STATUS_URL}?job=${encodeURIComponent(first.jobId)}`, { cache: "no-store" });
      if (!st.ok) continue;
      job = await st.json();
    } catch {
      continue; // transient network error: keep polling
    }
    if (job?.status === "done") return job.result ?? {};
    if (job?.status === "error" || job?.status === "not_found") throw new AskError(failureOf(String(job?.error ?? "")));
  }
  throw new AskError("timeout");
}

type Doc = { name: string; url: string };
type Msg = {
  id: string;
  sender: "user" | "bot";
  text: string;
  docs?: Doc[];
  retry?: () => void;
};

export function ChatInterface({ lang, onHome }: { lang: Lang; onHome: () => void }) {
  const t = dict[lang];
  const sessionId = useRef("session-" + Date.now());
  const [messages, setMessages] = useState<Msg[]>([]);
  // Questions the agent has answered in this conversation, oldest first: the agent's context.
  const [answered, setAnswered] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [helping, setHelping] = useState(false);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const messagesEnd = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages([{ id: "init", sender: "bot", text: t.welcomeMsg }]);
  }, [lang, t.welcomeMsg]);

  useEffect(() => {
    // Scroll only the message list: scrollIntoView also moved the outer frame and slid the feed under the header.
    const feed = feedRef.current;
    if (feed) feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  async function send(text: string) {
    const val = text.trim();
    if (!val || sending) return;
    const userMsg: Msg = { id: crypto.randomUUID(), sender: "user", text: val };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setHelping(false);
    setSending(true);

    try {
      const formData = new FormData();
      formData.append("chatInput", val);
      formData.append("sessionId", sessionId.current);
      formData.append("language", lang);
      formData.append("languageName", lang === "ar" ? "Arabic" : lang === "fr" ? "French" : "English");
      formData.append(
        "languageInstruction",
        `Reply ONLY in ${lang === "ar" ? "Arabic (العربية)" : lang === "fr" ? "French (Français)" : "English"}. Do not switch languages.`
      );

      const data = await askAgent(formData);
      if (!String(data?.output || data?.response || "").trim()) throw new AskError("empty");
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          sender: "bot",
          text: data.output || data.response || "...",
          docs: data.documents || [],
        },
      ]);
      setAnswered((a) => [...a, val]);
    } catch (err) {
      setMessages((m) => [...m, { id: crypto.randomUUID(), sender: "bot", text: failureText[lang][reasonOf(err)] }]);
    } finally {
      setSending(false);
    }
  }

  async function sendAudio(blob: Blob, isRetry = false) {
    if (!isRetry) {
      setMessages((m) => [...m, { id: crypto.randomUUID(), sender: "user", text: "🎤 Voice message" }]);
    }
    setSending(true);

    // Rebuild FormData cleanly on each execution path to avoid cumulative mutations
    const formData = new FormData();
    formData.append("file0", blob, "audio.webm");
    formData.append("sessionId", sessionId.current);
    formData.append("language", lang);

    try {
      const data = await askAgent(formData);
      if (!String(data?.output || data?.response || "").trim()) throw new AskError("empty");
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          sender: "bot",
          text: data.output || data.response || "...",
          docs: data.documents || [],
        },
      ]);
      setAnswered((a) => [...a, "🎤 Voice message"]);
    } catch (err) {
      console.error("[voice] upload failed", err);
      setMessages((m) => [
        ...m,
        { id: crypto.randomUUID(), sender: "bot", text: failureText[lang][reasonOf(err)], retry: () => sendAudio(blob, true) },
      ]);
    } finally {
      setSending(false);
    }
  }

  async function startRecording() {
    if (recording || sending) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      
      mr.ondataavailable = (e) => { 
        if (e.data.size > 0) audioChunksRef.current.push(e.data); 
      };
      
      mr.onstop = () => {
        const finalMime = mr.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        
        // Safe track teardown processing after the buffers are clear
        stream.getTracks().forEach((tr) => tr.stop());
        if (blob.size > 0) sendAudio(blob);
      };
      
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch (err) {
      console.error("mic error", err);
      setMessages((m) => [...m, { id: crypto.randomUUID(), sender: "bot", text: "Microphone access denied." }]);
    }
  }

  // While the question helper is open, the send button and Enter send its text with the details.
  const helperDraft = useRef<string | null>(null);
  const setHelperDraft = useCallback((text: string | null) => { helperDraft.current = text; }, []);
  const sendCurrent = () => send((helping && helperDraft.current) || input);

  function newConversation() {
    sessionId.current = "session-" + Date.now();
    setAnswered([]);
    setHelping(false);
    setInput("");
    setMessages([{ id: "init", sender: "bot", text: t.welcomeMsg }]);
  }

  // Questions the next one will no longer see (1-based): all but the last KEPT_QUESTIONS answered.
  const dropTo = answered.length - KEPT_QUESTIONS;
  const notice = contextNotice[lang as keyof typeof contextNotice] ?? contextNotice.en;

  function stopRecording() {
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== "inactive") mr.stop();
    setRecording(false);
  }

  return (
    <div className="relative flex min-h-screen h-[100dvh] flex-col overflow-hidden gradient-chat" dir={lang === "ar" ? "rtl" : "ltr"}>
      {/* The orbs sit in their own clipped layer: outside it they made the frame scrollable, and focusing the input slid the feed under the header. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="orb" style={{ width: 320, height: 320, background: "hsl(var(--etimad-light-green))", top: -80, right: -80, opacity: 0.15 }} />
        <div className="orb" style={{ width: 260, height: 260, background: "hsl(var(--etimad-teal))", bottom: -60, left: -60, opacity: 0.15, animationDelay: "3s" }} />
      </div>

      {/* Watermark background layout */}
      <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center opacity-[0.06]">
        <img src={mofLogo} alt="" className="w-[80%] h-[80%] object-contain" />
      </div>

      {/* Header Elements */}
      <div className="sticky top-0 z-30 shrink-0 border-b border-white/40 bg-white/60 backdrop-blur-xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="max-w-4xl mx-auto px-4 md:px-6 h-16 md:h-20 flex items-center justify-between gap-3">
          <button
            onClick={onHome}
            className="group relative h-11 w-11 rounded-2xl flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 shadow-soft hover:shadow-glow overflow-hidden"
            style={{ background: "linear-gradient(135deg, hsl(var(--etimad-light-green)), hsl(var(--etimad-dark-green)))" }}
            aria-label="Home"
          >
            <span className="absolute inset-0 bg-white/0 group-hover:bg-white/10 transition" />
            <House size={20} className="text-white relative z-10 group-hover:-translate-y-0.5 transition-transform" strokeWidth={2.4} />
          </button>
          <div className="flex items-center gap-2">
            <img src={mofLogo} alt="Etimad" className="h-9 object-contain" />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={newConversation}
              disabled={sending}
              aria-label={lang === "ar" ? "مسح المحادثة" : lang === "fr" ? "Effacer" : "Clear"}
              title={lang === "ar" ? "مسح المحادثة" : lang === "fr" ? "Effacer la conversation" : "Clear conversation"}
              className="h-10 w-10 rounded-xl flex items-center justify-center bg-white/80 border border-white shadow-soft hover:shadow-glow active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ color: "hsl(var(--etimad-dark-green))" }}
            >
              <Trash2 size={17} />
            </button>
            <div className="h-10 w-10 rounded-xl overflow-hidden ring-2 ring-white shadow-soft">
              <img src={tawreedLogo} alt="Tawreed" className="w-full h-full object-contain" />
            </div>
          </div>
        </div>
      </div>

      {/* Message Feed Viewport */}
      <div ref={feedRef} className="relative z-10 flex-1 overflow-y-auto" style={{ paddingTop: 16, paddingBottom: 32 }}>
        <div className="max-w-4xl mx-auto px-4 md:px-6 flex flex-col space-y-8">
          {messages.map((m) => (
            <MessageBubble key={m.id} msg={m} lang={lang} onSuggest={send} />
          ))}
          {sending && (
            <div className={`flex ${lang === "ar" ? "justify-end" : "justify-start"} fade-in`}>
              <div className="flex items-end gap-3 max-w-[85%]">
                <img src={mascotFace} alt="" className="h-9 w-9 rounded-full ring-2 ring-white object-cover shadow-md flex-shrink-0" />
                <div className="glass-panel border border-gray-200 rounded-lg rounded-bl-sm px-5 py-4 shadow-soft">
                  <span className="typing-dot" />
                  <span className="typing-dot mx-1" />
                  <span className="typing-dot" />
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEnd} />
        </div>
      </div>

      {/* Input Panel Actions Container */}
      <div className="relative z-10 mt-auto w-full shrink-0">
        {messages.length <= 1 && (
          <div className="max-w-4xl w-full mx-auto px-4 md:px-6 pb-3 fade-in">
            <div className="text-[11px] uppercase tracking-[0.2em] font-bold mb-3 px-1 flex items-center gap-2" style={{ color: "hsl(var(--etimad-dark-green) / 0.5)" }}>
              <Sparkles size={12} style={{ color: "hsl(var(--etimad-light-green))" }} />
              {lang === "ar" ? "اقتراحات" : lang === "fr" ? "Suggestions" : "Try asking"}
            </div>
            <div className="flex flex-wrap gap-2.5">
              {t.suggestions.map((s, i) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  style={{ animationDelay: `${i * 60}ms`, color: "hsl(var(--etimad-dark-green))" }}
                  className="fade-in group text-xs md:text-sm px-4 py-2.5 rounded-2xl bg-white/85 hover:bg-white border border-white shadow-soft backdrop-blur-md transition-all duration-300 hover:shadow-glow"
                >
                  <Sparkles size={14} className="flex-shrink-0 group-hover:rotate-12 group-hover:scale-110 transition-transform" style={{ color: "hsl(var(--etimad-light-green))" }} />
                  <span>{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {dropTo > 0 && !sending && (
          <div className="max-w-4xl w-full mx-auto px-4 md:px-6 pb-3 fade-in" role="alert">
            <div className="rounded-2xl border border-amber-300 bg-amber-50/95 px-4 py-3 shadow-soft text-amber-900 text-xs md:text-sm">
              <div className="flex items-center gap-2 font-bold mb-1">
                <AlertTriangle size={16} className="shrink-0" />
                {notice.title}
              </div>
              <p className="leading-relaxed">{notice.body(1, dropTo, KEPT_QUESTIONS)}</p>
              <ul className="list-disc ps-6 my-1.5 space-y-0.5">
                {answered.slice(0, dropTo).map((q, i) => (
                  <li key={i} className="truncate" title={q}>
                    {i + 1}. {q.length > 90 ? q.slice(0, 90) + "…" : q}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                <span className="leading-relaxed">{notice.hint}</span>
                <button
                  onClick={newConversation}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-amber-300 px-3 py-1.5 font-semibold hover:bg-amber-100 transition"
                >
                  <MessageSquarePlus size={14} />
                  {notice.newChat}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="w-full border-t border-white/40 bg-gradient-to-t from-white/95 via-white/90 to-white/70 backdrop-blur-2xl">
          {helping && (
            <div className="max-w-4xl mx-auto px-4 md:px-6">
              <QuestionHelper
                url={REFINE_URL}
                question={input}
                conversation={recentTurns(messages)}
                lang={lang}
                onSend={send}
                onDraft={setHelperDraft}
                onClose={() => setHelping(false)}
              />
            </div>
          )}
          <div className="max-w-4xl mx-auto px-4 md:px-6 pt-3 pb-2 flex items-center gap-2.5">
            <input
              value={input}
              onChange={(e) => { setInput(e.target.value); setHelping(false); }}
              onKeyDown={(e) => e.key === "Enter" && sendCurrent()}
              placeholder={t.placeholder}
              className="flex-1 min-w-0 h-12 px-5 rounded-2xl border-2 border-white bg-white/90 outline-none focus:bg-white transition-all duration-300 text-sm md:text-base placeholder:text-muted-foreground"
            />

            <button
              onClick={() => setHelping(true)}
              disabled={sending || !input.trim() || recording || helping}
              aria-label={helperText[lang].button}
              title={helperText[lang].button}
              dir={lang === "ar" ? "rtl" : "ltr"}
              className="h-12 shrink-0 rounded-2xl border-2 bg-white/90 border-white shadow-soft hover:shadow-glow active:scale-95 flex items-center justify-center gap-1.5 md:gap-2 px-2.5 md:px-3 text-sm font-medium transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ color: "hsl(var(--etimad-light-green))" }}
            >
              <WandSparkles size={20} className="shrink-0" />
              <span className="md:hidden text-xs">{helperText[lang].short}</span>
              <span className="hidden md:inline">{helperText[lang].button}</span>
            </button>

            <button
              onClick={recording ? stopRecording : startRecording}
              disabled={sending && !recording}
              aria-label={recording ? "Stop recording" : "Start recording"}
              className={`relative h-12 w-12 shrink-0 rounded-2xl border-2 flex items-center justify-center transition-all duration-300 ${
                recording
                  ? "bg-destructive border-destructive text-destructive-foreground scale-105"
                  : "bg-white/90 border-white shadow-soft hover:shadow-glow active:scale-95"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
              style={!recording ? { color: "hsl(var(--etimad-light-green))" } : undefined}
            >
              {recording && <span className="pulse-ring" />}
              {recording ? <Square size={18} fill="currentColor" /> : <Mic size={20} />}
            </button>

            <button
              onClick={sendCurrent}
              disabled={sending || !input.trim() || recording}
              aria-label={t.send}
              className="h-12 w-12 shrink-0 rounded-2xl border-2 bg-white/90 border-white shadow-soft hover:shadow-glow active:scale-95 flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ color: "hsl(var(--etimad-light-green))" }}
            >
              <Send size={20} className={lang === "ar" ? "rotate-180" : ""} />
            </button>
          </div>
          <div
            className="max-w-4xl mx-auto px-4 md:px-6 pb-2 pt-1 text-center text-[10px] md:text-xs leading-tight font-semibold"
            style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))", color: "hsl(var(--etimad-dark-green) / 0.65)" }}
          >
            {lang === "ar"
              ? "توريد قد يخطئ، القوانين والأنظمة هي المرجع"
              : lang === "fr"
              ? "Tawreed peut se tromper, les lois et règlements font foi"
              : "Tawreed can make mistakes. Laws and regulations are the reference."}
          </div>
        </div>
      </div>
    </div>
  );
}

const copyLabels: Record<Lang, { copy: string; copied: string }> = {
  ar: { copy: "نسخ", copied: "تم النسخ!" },
  fr: { copy: "Copier", copied: "Copié !" },
  en: { copy: "Copy", copied: "Copied!" },
};

// Copies the answer with its formatting (HTML) and as plain text.
function CopyAnswerButton({ contentRef, lang }: { contentRef: React.RefObject<HTMLDivElement | null>; lang: Lang }) {
  const [copied, setCopied] = useState(false);
  const labels = copyLabels[lang] || copyLabels.en;
  const handleCopy = useCallback(async () => {
    const element = contentRef.current;
    if (!element) return;
    const plainText = element.innerText;
    try {
      const isRtl = window.getComputedStyle(element).direction === "rtl";
      const html = `<div dir="${isRtl ? "rtl" : "ltr"}" style="text-align: ${isRtl ? "right" : "left"}; font-family: sans-serif;">${element.innerHTML}</div>`;
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([plainText], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
    } catch {
      try {
        await navigator.clipboard.writeText(plainText);
      } catch {
        // Last resort where the clipboard API is not allowed: select the answer and copy the selection.
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(element);
        selection?.removeAllRanges();
        selection?.addRange(range);
        const ok = document.execCommand("copy");
        selection?.removeAllRanges();
        if (!ok) return;
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [contentRef]);

  return (
    <button
      onClick={handleCopy}
      title={copied ? labels.copied : labels.copy}
      aria-label={labels.copy}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border shadow-soft backdrop-blur transition-all duration-200 ${
        copied ? "bg-green-50 border-green-200 text-green-700" : "bg-white/90 border-white hover:shadow-glow"
      }`}
      style={copied ? undefined : { color: "hsl(var(--etimad-dark-green))" }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      <span className="hidden sm:inline">{copied ? labels.copied : labels.copy}</span>
    </button>
  );
}

function MessageBubble({ msg, lang, onSuggest }: { msg: Msg; lang: Lang; onSuggest: (text: string) => void }) {
  const isUser = msg.sender === "user";
  const contentRef = useRef<HTMLDivElement>(null);
  const align = isUser
    ? lang === "ar" ? "justify-start" : "justify-end"
    : lang === "ar" ? "justify-end" : "justify-start";

  const darkGreen = "hsl(var(--etimad-dark-green))";
  const mdComponents = {
    a: ({ node, href, ...props }: any) => {
      const isDrive = typeof href === "string" && /(^https?:\/\/)?(www\.)?drive\.google\.com/i.test(href);
      return (
        <a
          {...props}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          {...(isDrive ? { referrerPolicy: "no-referrer" as const } : {})}
          className="font-bold underline"
          style={{ color: darkGreen }}
        />
      );
    },
    h1: ({ node, ...props }: any) => <h1 {...props} className="font-bold mt-3 mb-2 text-lg" style={{ color: darkGreen }} />,
    h2: ({ node, ...props }: any) => <h2 {...props} className="font-bold mt-3 mb-2 text-base" style={{ color: darkGreen }} />,
    h3: ({ node, ...props }: any) => <h3 {...props} className="font-bold mt-2 mb-1.5 text-sm" style={{ color: darkGreen }} />,
    strong: ({ node, ...props }: any) => <strong {...props} className="font-bold" style={{ color: darkGreen }} />,
    ul: ({ node, ...props }: any) => <ul {...props} className="list-disc ps-6 my-2 space-y-1.5" />,
    ol: ({ node, ...props }: any) => <ol {...props} className="list-decimal ps-6 my-2 space-y-1.5" />,
    li: ({ node, ...props }: any) => <li {...props} className="leading-relaxed" />,
    p: ({ node, ...props }: any) => <p {...props} className="my-2 leading-relaxed" />,
  };

  if (isUser) {
    return (
      <div className={`flex ${align} fade-in`}>
        <div className="max-w-[85%] gradient-primary text-primary-foreground rounded-3xl px-5 py-3 shadow-elegant">
          <p className="text-sm md:text-base whitespace-pre-wrap leading-relaxed">{msg.text}</p>
        </div>
      </div>
    );
  }

  const docs = (msg.docs || []).filter((d) => d.name && d.url && d.url !== "undefined");
  const showCopy = !msg.retry && msg.id !== "init" && String(msg.text || "").trim().length > 0;

  return (
    <div className={`flex ${align} fade-in`}>
      <div className="flex items-end gap-3 max-w-[90%] w-full">
        <img src={mascotFace} alt="" className="h-9 w-9 rounded-full ring-2 ring-white object-cover shadow-md flex-shrink-0" />
        <Card className="relative flex-1 min-w-0 glass-panel border border-gray-200 rounded-lg rounded-bl-sm px-5 py-4 shadow-soft">
          {showCopy && (
            /* Stays at the top of the visible part of the answer while it is scrolled. */
            <div className="sticky top-2 z-20 h-0 flex justify-end pointer-events-none">
              <div className="pointer-events-auto -mt-1">
                <CopyAnswerButton contentRef={contentRef} lang={lang} />
              </div>
            </div>
          )}
          <div ref={contentRef} dir={lang === "ar" ? "rtl" : "ltr"} className={`chat-prose prose prose-sm max-w-none text-foreground/90 leading-relaxed flex flex-col ${showCopy ? (lang === "ar" ? "pl-10 sm:pl-24" : "pr-10 sm:pr-24") : ""}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
              {msg.text}
            </ReactMarkdown>
          </div>
          {docs.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {docs.map((d) => (
                <a
                  key={d.url}
                  href={d.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-white border border-border hover:shadow-soft transition underline"
                  style={{ color: "hsl(var(--etimad-dark-green))", borderColor: "hsl(var(--etimad-dark-green) / 0.3)" }}
                >
                  <FileText size={13} />
                  {d.name}
                </a>
              ))}
            </div>
          )}
          {msg.retry && (
            <button onClick={msg.retry} className="mt-3 text-xs font-semibold underline flex items-center gap-1" style={{ color: "hsl(var(--etimad-light-green))" }}>
              <RefreshCw size={12} /> {lang === "ar" ? "إعادة المحاولة" : lang === "fr" ? "Réessayer" : "Retry"}
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}
