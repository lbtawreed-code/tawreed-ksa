import type { Lang } from "@/lib/i18n";

export type Turn = { question: string; answer: string };
export type Missing = { label: string; options: string[] };
export type Suggestion = { question: string; changed: boolean; missing: Missing[] };

const MAX_WAIT_MS = 60_000; // HUMAIN can take longer than the Lebanon helper model

// Asks the question helper for a clearer wording. Nothing reaches the agent until the user sends it.
export async function refineQuestion(url: string, question: string, conversation: Turn[], signal: AbortSignal): Promise<Suggestion> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  signal.addEventListener("abort", abort);
  const timer = setTimeout(abort, MAX_WAIT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, conversation }),
      signal: stop.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.ok || typeof data.question !== "string") throw new Error(data?.error || "unavailable");
    return { question: data.question, changed: !!data.changed, missing: Array.isArray(data.missing) ? data.missing : [] };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

// Adds the details the user filled in, word for word, below the question.
export function composeQuestion(question: string, missing: Missing[], details: Record<string, string>, heading: string): string {
  const lines = missing.filter((m) => details[m.label]?.trim()).map((m) => `- ${m.label}: ${details[m.label].trim()}`);
  return lines.length ? `${question.trim()}\n\n${heading}\n${lines.join("\n")}` : question.trim();
}

const MONEY_LABEL = /value|amount|budget|price|cost|currency|قيمة|القيمه|مبلغ|سعر|كلفة|تكلفة|ميزانية|موازنة|عملة|valeur|montant|prix|coût|devise/i;
const AMOUNT = /[\d٠-٩]|مليون|ملايين|مليار|ألف|آلاف|million|billion|thousand|milliard|\bmille\b/i;
const CURRENCY = /[$€£¥]|ل\.?\s?ل|\bL\.?\s?L\b|ليرة|ليرات|دولار|يورو|(?:^|\s)ين(?:\s|$)|جنيه|درهم|ريال|دينار|فرنك|يوان|(?:^|[^a-z])(?:LBP|USD|EUR|GBP|JPY|CHF|CNY|AED|SAR|KWD|QAR|EGP|TRY|CAD|AUD)|dollars?|euros?|pounds?|livres?|\byens?\b|francs?/i;

// An amount with no currency can't be compared with the legal ceilings.
export function needsCurrency(label: string, value: string): boolean {
  return MONEY_LABEL.test(label) && AMOUNT.test(value) && !/[%٪]/.test(value) && !CURRENCY.test(value);
}

// The last exchanges of the chat, so a follow-up can be reworded to stand on its own.
export function recentTurns(messages: { sender: "user" | "bot"; text: string }[], count = 2): Turn[] {
  const turns: Turn[] = [];
  for (let i = 0; i < messages.length - 1; i++) {
    if (messages[i].sender === "user" && messages[i + 1].sender === "bot") {
      turns.push({ question: messages[i].text, answer: messages[i + 1].text.slice(0, 2500) });
    }
  }
  return turns.slice(-count);
}

export const helperText: Record<Lang, {
  button: string; short: string; title: string; loading: string; suggested: string; clear: string; missing: string; missingHint: string;
  heading: string; type: string; ask: string; original: string; close: string; failed: string;
  whichCurrency: string; currencies: string[];
}> = {
  en: {
    button: "Improve my question", short: "Improve", title: "Improve my question", loading: "Reading your question…",
    suggested: "Suggested wording. You can edit it.", clear: "Your question is already clear.",
    missing: "Details that could change the answer", missingHint: "Optional. Fill in what you know.",
    heading: "Additional details:", type: "Type your answer", ask: "Ask this question", original: "Ask it as I wrote it", close: "Close",
    failed: "The helper isn't available right now. You can still send your question as it is.",
    whichCurrency: "Which currency?", currencies: ["SAR", "USD", "EUR"],
  },
  ar: {
    button: "تحسين سؤالي", short: "تحسين", title: "تحسين سؤالي", loading: "جارٍ قراءة سؤالك…",
    suggested: "صياغة مقترحة، ويمكنك تعديلها.", clear: "سؤالك واضح.",
    missing: "تفاصيل قد تغيّر الإجابة", missingHint: "اختيارية. املأ ما تعرفه منها.",
    heading: "تفاصيل إضافية:", type: "اكتب إجابتك", ask: "إرسال هذا السؤال", original: "إرسال السؤال كما كتبته", close: "إغلاق",
    failed: "المساعدة في الصياغة غير متاحة حالياً. يمكنك إرسال سؤالك كما هو.",
    whichCurrency: "بأي عملة؟", currencies: ["ريال سعودي", "دولار أميركي", "يورو"],
  },
  fr: {
    button: "Améliorer ma question", short: "Améliorer", title: "Améliorer ma question", loading: "Lecture de votre question…",
    suggested: "Formulation proposée. Vous pouvez la modifier.", clear: "Votre question est déjà claire.",
    missing: "Précisions susceptibles de changer la réponse", missingHint: "Facultatif. Indiquez ce que vous savez.",
    heading: "Précisions :", type: "Votre réponse", ask: "Poser cette question", original: "Envoyer ma version", close: "Fermer",
    failed: "L'aide à la rédaction n'est pas disponible pour le moment. Vous pouvez envoyer votre question telle quelle.",
    whichCurrency: "Dans quelle devise ?", currencies: ["SAR", "USD", "EUR"],
  },
};
