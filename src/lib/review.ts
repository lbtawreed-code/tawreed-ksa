import type { Lang } from "@/lib/i18n";

const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const REVIEW_URL = isLocal
  ? "http://localhost:5680/webhook/tawreed-ksa-review"
  : "https://n8n.lbtawreed.online/webhook/tawreed-ksa-review";

// Kept for this browser tab only: closing the tab signs the reviewer out.
const TOKEN_KEY = "tawreed-ksa.review.token";
export const getToken = () => sessionStorage.getItem(TOKEN_KEY) ?? "";
export const setToken = (t: string) => (t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY));

export class ReviewError extends Error {
  constructor(public code: string, public by?: string) {
    super(code);
  }
}

export async function reviewApi<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  let data: any;
  try {
    const res = await fetch(REVIEW_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, action, token: getToken() }),
    });
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    throw new ReviewError("server");
  }
  if (!data?.ok) throw new ReviewError(data?.error ?? "server", data?.by);
  return data as T;
}

// Why a finalised answer is not being given out.
export type Pause = "not_reusable" | "law_changed" | "old_rate";

export type Status = "pending" | "in_review" | "final" | "rejected";

export type QueueItem = {
  id: string;
  created_at: string;
  question: string;
  human_status: Status;
  reviewed_by: string | null;
  high_risk: boolean;
  to_check: number;
  high_actions: number;
  attention: boolean;
  turns: number;
  paused: Pause | null;
};

export type Claim = {
  id: string;
  text: string;
  ok: boolean;
  issues: string[];
  cites: { title: string; article: string; quote: string }[];
};

export type Finding = {
  id: number;
  claim_id: string | null;
  error_type: string;
  severity: string;
  cause: string;
  description: string;
  correct_reference: string | null;
  reported_by: string;
};

export type ActionItem = {
  id: number;
  source: string;
  priority: string;
  issue: string;
  reason: string | null;
  what_to_verify: string | null;
  status: string;
};

// Another question asked in the same chat. "given" means an approved answer was given again.
export type Turn = {
  id: string;
  kind: "answer" | "given";
  place: "before" | "after";
  question: string;
  answer: string | null;
  status: Status;
  at: string;
  corrected: boolean;
};

export type Answer = {
  id: string;
  execution_id: string;
  created_at: string;
  question: string;
  language: string | null;
  draft_answer: string;
  classification: string | null;
  review_draft: string | null;
  final_answer: string | null;
  human_status: Status;
  reviewed_by: string | null;
  reviewer_comment: string | null;
  missing_articles: string | null;
  law_changed: string | null;
  paused: Pause | null;
  conversation: Turn[];
  uses: { question: string; matched: "same" | "similar"; used_at: string }[];
  claims: Claim[];
  actions: ActionItem[];
  findings: Finding[];
};

// Compares an answer's text with a statement, ignoring Markdown marks and spacing.
export const plain = (s: string) => s.replace(/[*_`#|\\]/g, "").replace(/\s+/g, " ").trim();

// The statements found in one paragraph, list item or table cell of the answer.
export function claimsIn(text: string, claims: Claim[]): Claim[] {
  const t = plain(text);
  return claims.filter((c) => {
    const key = plain(c.text).slice(0, 40);
    return key.length >= 12 && t.includes(key);
  });
}

// Statements the second check added to the first draft are numbered r1, r2…
export const isAdded = (claimId: string) => /^r\d/.test(claimId);

export const isRtl = (s: string) => /[؀-ۿ]/.test(s.slice(0, 200));

export const ERROR_TYPES = [
  "invented_rule", "wrong_article", "quote_does_not_support", "wrong_interpretation", "missing_article",
  "incomplete_answer", "outdated_text", "wrong_calculation", "language_or_format", "false_alarm", "other",
] as const;
export const SEVERITIES = ["high", "medium", "low"] as const;
export const CAUSES = ["unknown", "retrieval", "prompt", "checker", "source_text", "rendering"] as const;

const en = {
  title: "TAWREED KSA — Answer review",
  username: "Username", password: "Password", signIn: "Sign in", signOut: "Sign out",
  waiting: "Waiting for review", finalTab: "Finalised answers", rejectedTab: "Rejected", refresh: "Refresh",
  emptyWaiting: "No answers are waiting for review.", emptyFinal: "No answers have been finalised yet.", emptyRejected: "No answers have been rejected.",
  toCheck: (n: number) => `${n} to check`, highActions: (n: number) => `${n} high-priority`, highRisk: "High risk",
  classification: "Preliminary classification",
  classes: {
    informational: "Informational answer", permitted_in_principle: "Permitted in principle", permitted_subject_to_conditions: "Permitted in principle, subject to conditions",
    not_sufficiently_established: "Not sufficiently established", potentially_non_compliant: "Potentially non-compliant", prohibited: "Prohibited",
  } as Record<string, string>,
  back: "Back to the list", question: "Question", draft: "Draft answer",
  draftHint: "Select a statement number to see the legal text behind it. Numbers with a warning sign need checking.",
  added: "Added by the second check, not in the first draft",
  statement: "Statement", pick: "Select a statement number in the answer to see the legal text it relies on.",
  onlyFlagged: "To check",
  citedText: "Legal text cited", noCite: "No legal text is cited for this statement.",
  okNote: "The quote was found in the source. Check that the conclusion follows from it.",
  number: (n: string) => `The number ${n} does not appear as digits in the cited text. It may be written in words.`,
  issueOther: (c: string) => `Automatic check: ${c}`, needsCheck: "The automatic check could not confirm this statement.",
  missing: "Articles mentioned but not supplied to the assistant", missingHint: "Check whether the answer needed them.",
  followUp: "Points to verify", done: "Done", dismiss: "Not needed", reopenItem: "Reopen",
  findings: "Errors recorded", noFindings: "No errors recorded.", record: "Record an error", onStatement: "About the selected statement",
  onAnswer: "About the whole answer", type: "Type", severity: "Severity", cause: "Cause", describe: "What is wrong",
  reference: "Correct reference (optional)", save: "Save", cancel: "Cancel", remove: "Remove",
  final: "Final answer", edit: "Edit", preview: "Preview", saveDraft: "Save my edits", saved: "Edits saved",
  comment: "Comment (needed to reject)", finalise: "Approve as final", reject: "Reject",
  confirmFinal: "Approve this text as the final answer?", confirmFinalHint: "It will be recorded under your name.",
  reuse: "Give this answer when the same question is asked again",
  reuseAsk: "This question was asked during a conversation. Does it make sense on its own?",
  reuseYes: "Yes. Give this answer when the same question is asked again", reuseNo: "No, it is a follow-up. Do not reuse it",
  turns: (n: number) => `Conversation: ${n} questions`,
  before: "Earlier in this conversation", after: "Later in this conversation", openTurn: "Open for review", openFinal: "Open",
  given: "Approved answer, given again", corrected: "A reviewer has corrected this answer. If the follow-up came before the correction, check that it still holds.",
  uses: "Given to users", usesNone: "Not given again yet.", same: "Same question", similar: "Similar question",
  lawChanged: "The law has changed since this draft", lawChangedHint: "Check these articles again before approving.",
  pause: {
    not_reusable: "Not given to users: the reviewer chose not to reuse it.",
    law_changed: "No longer given to users: an article it cites has changed. Reopen and review it.",
    old_rate: "No longer given to users: its exchange rate is more than 7 days old.",
  } as Record<string, string>,
  pauseShort: { not_reusable: "Not reused", law_changed: "Law changed", old_rate: "Old exchange rate" } as Record<string, string>,
  confirmLeave: "You have unsaved edits. Leave without saving?", approved: "Final answer recorded", rejectedOk: "Answer rejected",
  reopen: "Reopen for review", decidedBy: (n: string) => `Decided by ${n}`,
  status: { pending: "New", in_review: "In review", final: "Final", rejected: "Rejected" } as Record<string, string>,
  priority: { high: "High", medium: "Medium", low: "Low" } as Record<string, string>,
  types: {
    invented_rule: "Invented rule", wrong_article: "Wrong article", quote_does_not_support: "Quote does not support it",
    wrong_interpretation: "Wrong interpretation", missing_article: "Missing article", incomplete_answer: "Incomplete answer",
    outdated_text: "Outdated text", wrong_calculation: "Wrong calculation", language_or_format: "Language or format",
    false_alarm: "False alarm", other: "Other",
  } as Record<string, string>,
  causes: {
    unknown: "Not known", retrieval: "Article not found by search", prompt: "Assistant's instructions", checker: "Automatic check",
    source_text: "Law text in the database", rendering: "Display",
  } as Record<string, string>,
  errors: {
    server: "The server could not be reached. Try again.", bad_login: "The username or password is incorrect.",
    locked: "Too many attempts. Try again in 10 minutes.", signed_out: "Your session has ended. Sign in again.",
    already_decided: "A colleague has already decided this answer.", comment_needed: "Write a comment explaining the rejection.",
    text_needed: "Write the text first.", not_yours: "Only the person who recorded this can remove it.",
  } as Record<string, string>,
};
export type Labels = typeof en;

const ar: Labels = {
  title: "توريد السعودية — مراجعة الإجابات",
  username: "اسم المستخدم", password: "كلمة المرور", signIn: "تسجيل الدخول", signOut: "تسجيل الخروج",
  waiting: "بانتظار المراجعة", finalTab: "الإجابات النهائية", rejectedTab: "المرفوضة", refresh: "تحديث",
  emptyWaiting: "لا إجابات بانتظار المراجعة.", emptyFinal: "لا إجابات نهائية بعد.", emptyRejected: "لا إجابات مرفوضة.",
  toCheck: (n) => `للتدقيق: ${n}`, highActions: (n) => `أولوية عالية: ${n}`, highRisk: "مخاطر عالية",
  classification: "التصنيف المبدئي",
  classes: {
    informational: "إجابة إعلامية", permitted_in_principle: "جائز من حيث المبدأ", permitted_subject_to_conditions: "جائز من حيث المبدأ بشروط",
    not_sufficiently_established: "غير مثبت بما يكفي", potentially_non_compliant: "يحتمل مخالفته لأحكام القانون", prohibited: "محظور",
  },
  back: "العودة إلى القائمة", question: "السؤال", draft: "مسودة الإجابة",
  draftHint: "اختر رقم العبارة لعرض النص القانوني الذي تستند إليه. الأرقام التي تحمل علامة تنبيه تحتاج إلى تدقيق.",
  added: "أضافها التدقيق الثاني ولم ترد في المسودة الأولى",
  statement: "العبارة", pick: "اختر رقم عبارة في الإجابة لعرض النص القانوني الذي تستند إليه.",
  onlyFlagged: "للتدقيق",
  citedText: "النص القانوني المستند إليه", noCite: "لا نص قانونياً مذكوراً لهذه العبارة.",
  okNote: "الاقتباس موجود في المصدر. تحقّق من أن الاستنتاج يتوافق معه.",
  number: (n) => `الرقم ${n} غير وارد بالأرقام في النص المذكور، وقد يكون مكتوباً بالأحرف.`,
  issueOther: (c) => `التدقيق الآلي: ${c}`, needsCheck: "لم يتمكّن التدقيق الآلي من تأكيد هذه العبارة.",
  missing: "مواد مذكورة لم يُزوَّد بها المساعد", missingHint: "تحقّق مما إذا كانت الإجابة تحتاج إليها.",
  followUp: "نقاط للتحقق", done: "تم", dismiss: "غير لازم", reopenItem: "إعادة فتح",
  findings: "الأخطاء المسجّلة", noFindings: "لا أخطاء مسجّلة.", record: "تسجيل خطأ", onStatement: "حول العبارة المختارة",
  onAnswer: "حول الإجابة كاملة", type: "النوع", severity: "الخطورة", cause: "السبب", describe: "ما الخطأ",
  reference: "المرجع الصحيح (اختياري)", save: "حفظ", cancel: "إلغاء", remove: "حذف",
  final: "الإجابة النهائية", edit: "تحرير", preview: "معاينة", saveDraft: "حفظ تعديلاتي", saved: "حُفظت التعديلات",
  comment: "تعليق (إلزامي عند الرفض)", finalise: "اعتماد كإجابة نهائية", reject: "رفض",
  confirmFinal: "هل تعتمد هذا النص كإجابة نهائية؟", confirmFinalHint: "سيُسجَّل باسمك.",
  reuse: "تقديم هذه الإجابة عند طرح السؤال نفسه مجدداً",
  reuseAsk: "طُرح هذا السؤال ضمن محادثة. هل يُفهم بمفرده؟",
  reuseYes: "نعم، تُقدَّم هذه الإجابة عند طرح السؤال نفسه مجدداً", reuseNo: "لا، هو سؤال متابعة. لا يعاد استخدام الإجابة",
  turns: (n) => `محادثة، عدد الأسئلة: ${n}`,
  before: "ما سبق في هذه المحادثة", after: "ما تلا في هذه المحادثة", openTurn: "فتح للمراجعة", openFinal: "فتح",
  given: "إجابة معتمدة قُدّمت مجدداً", corrected: "صحّح أحد المراجعين هذه الإجابة. إذا سبق سؤال المتابعة هذا التصحيح، فتحقّق من أن إجابته ما زالت سليمة.",
  uses: "قُدّمت للمستخدمين", usesNone: "لم تُقدَّم مجدداً بعد.", same: "السؤال نفسه", similar: "سؤال مماثل",
  lawChanged: "تغيّر القانون بعد إعداد هذه المسودة", lawChangedHint: "راجع هذه المواد مجدداً قبل الاعتماد.",
  pause: {
    not_reusable: "لا تُقدَّم للمستخدمين: اختار المراجع عدم إعادة استخدامها.",
    law_changed: "لم تعد تُقدَّم للمستخدمين: تغيّرت مادة تستند إليها. أعد فتحها وراجعها.",
    old_rate: "لم تعد تُقدَّم للمستخدمين: مضى على سعر الصرف فيها أكثر من 7 أيام.",
  },
  pauseShort: { not_reusable: "لا يعاد استخدامها", law_changed: "تغيّر القانون", old_rate: "سعر صرف قديم" },
  confirmLeave: "لديك تعديلات غير محفوظة. هل تغادر من دون حفظ؟", approved: "سُجّلت الإجابة النهائية", rejectedOk: "رُفضت الإجابة",
  reopen: "إعادة فتح المراجعة", decidedBy: (n) => `بتّ بها: ${n}`,
  status: { pending: "جديدة", in_review: "قيد المراجعة", final: "نهائية", rejected: "مرفوضة" },
  priority: { high: "عالية", medium: "متوسطة", low: "منخفضة" },
  types: {
    invented_rule: "قاعدة غير موجودة", wrong_article: "مادة خاطئة", quote_does_not_support: "الاقتباس لا يدعم العبارة",
    wrong_interpretation: "تفسير خاطئ", missing_article: "مادة ناقصة", incomplete_answer: "إجابة غير مكتملة",
    outdated_text: "نص غير محدَّث", wrong_calculation: "خطأ في الاحتساب", language_or_format: "اللغة أو الشكل",
    false_alarm: "تنبيه غير صحيح", other: "غير ذلك",
  },
  causes: {
    unknown: "غير معروف", retrieval: "لم يجد البحث المادة", prompt: "تعليمات المساعد", checker: "التدقيق الآلي",
    source_text: "نص القانون في قاعدة البيانات", rendering: "العرض",
  },
  errors: {
    server: "تعذّر الاتصال بالخادم. حاول مجدداً.", bad_login: "اسم المستخدم أو كلمة المرور غير صحيحة.",
    locked: "محاولات كثيرة. حاول بعد 10 دقائق.", signed_out: "انتهت الجلسة. سجّل الدخول مجدداً.",
    already_decided: "سبق أن بتّ أحد الزملاء بهذه الإجابة.", comment_needed: "اكتب تعليقاً يوضح سبب الرفض.",
    text_needed: "اكتب النص أولاً.", not_yours: "لا يمكن حذفه إلا من قِبل من سجّله.",
  },
};

const fr: Labels = {
  title: "TAWREED KSA — Révision des réponses",
  username: "Nom d'utilisateur", password: "Mot de passe", signIn: "Se connecter", signOut: "Se déconnecter",
  waiting: "À réviser", finalTab: "Réponses finales", rejectedTab: "Rejetées", refresh: "Actualiser",
  emptyWaiting: "Aucune réponse à réviser.", emptyFinal: "Aucune réponse finale pour l'instant.", emptyRejected: "Aucune réponse rejetée.",
  toCheck: (n) => `${n} à vérifier`, highActions: (n) => `${n} priorité haute`, highRisk: "Risque élevé",
  classification: "Classification préliminaire",
  classes: {
    informational: "Réponse informative", permitted_in_principle: "Admis en principe", permitted_subject_to_conditions: "Admis en principe, sous conditions",
    not_sufficiently_established: "Insuffisamment établi", potentially_non_compliant: "Potentiellement non conforme", prohibited: "Interdit",
  },
  back: "Retour à la liste", question: "Question", draft: "Projet de réponse",
  draftHint: "Sélectionnez un numéro d'affirmation pour voir le texte juridique cité. Ceux qui portent un signe d'alerte sont à vérifier.",
  added: "Ajoutée par le second contrôle, absente du premier projet",
  statement: "Affirmation", pick: "Sélectionnez un numéro d'affirmation dans la réponse pour voir le texte juridique cité.",
  onlyFlagged: "À vérifier",
  citedText: "Texte juridique cité", noCite: "Aucun texte juridique n'est cité pour cette affirmation.",
  okNote: "La citation figure dans la source. Vérifiez que la conclusion en découle.",
  number: (n) => `Le nombre ${n} ne figure pas en chiffres dans le texte cité. Il est peut-être écrit en lettres.`,
  issueOther: (c) => `Contrôle automatique : ${c}`, needsCheck: "Le contrôle automatique n'a pas pu confirmer cette affirmation.",
  missing: "Articles mentionnés mais non fournis à l'assistant", missingHint: "Vérifiez si la réponse en avait besoin.",
  followUp: "Points à vérifier", done: "Fait", dismiss: "Inutile", reopenItem: "Rouvrir",
  findings: "Erreurs enregistrées", noFindings: "Aucune erreur enregistrée.", record: "Enregistrer une erreur", onStatement: "Sur l'affirmation sélectionnée",
  onAnswer: "Sur toute la réponse", type: "Type", severity: "Gravité", cause: "Cause", describe: "Ce qui est faux",
  reference: "Référence correcte (facultatif)", save: "Enregistrer", cancel: "Annuler", remove: "Supprimer",
  final: "Réponse finale", edit: "Modifier", preview: "Aperçu", saveDraft: "Enregistrer mes modifications", saved: "Modifications enregistrées",
  comment: "Commentaire (obligatoire pour rejeter)", finalise: "Approuver comme finale", reject: "Rejeter",
  confirmFinal: "Approuver ce texte comme réponse finale ?", confirmFinalHint: "Il sera enregistré à votre nom.",
  reuse: "Donner cette réponse lorsque la même question est posée",
  reuseAsk: "Cette question a été posée au cours d'une conversation. Se comprend-elle seule ?",
  reuseYes: "Oui. Donner cette réponse lorsque la même question est posée", reuseNo: "Non, c'est une question de suivi. Ne pas la réutiliser",
  turns: (n) => `Conversation : ${n} questions`,
  before: "Plus tôt dans cette conversation", after: "Plus tard dans cette conversation", openTurn: "Ouvrir pour révision", openFinal: "Ouvrir",
  given: "Réponse approuvée, redonnée", corrected: "Un réviseur a corrigé cette réponse. Si la question de suivi précède la correction, vérifiez que sa réponse reste valable.",
  uses: "Donnée aux utilisateurs", usesNone: "Pas encore redonnée.", same: "Même question", similar: "Question similaire",
  lawChanged: "La loi a changé depuis ce projet", lawChangedHint: "Revérifiez ces articles avant d'approuver.",
  pause: {
    not_reusable: "Non donnée aux utilisateurs : le réviseur a choisi de ne pas la réutiliser.",
    law_changed: "N'est plus donnée aux utilisateurs : un article cité a changé. Rouvrez-la et révisez-la.",
    old_rate: "N'est plus donnée aux utilisateurs : son taux de change date de plus de 7 jours.",
  },
  pauseShort: { not_reusable: "Non réutilisée", law_changed: "Loi modifiée", old_rate: "Taux de change ancien" },
  confirmLeave: "Modifications non enregistrées. Quitter quand même ?", approved: "Réponse finale enregistrée", rejectedOk: "Réponse rejetée",
  reopen: "Rouvrir la révision", decidedBy: (n) => `Traitée par ${n}`,
  status: { pending: "Nouvelle", in_review: "En révision", final: "Finale", rejected: "Rejetée" },
  priority: { high: "Haute", medium: "Moyenne", low: "Basse" },
  types: {
    invented_rule: "Règle inventée", wrong_article: "Mauvais article", quote_does_not_support: "La citation ne l'appuie pas",
    wrong_interpretation: "Mauvaise interprétation", missing_article: "Article manquant", incomplete_answer: "Réponse incomplète",
    outdated_text: "Texte périmé", wrong_calculation: "Erreur de calcul", language_or_format: "Langue ou forme",
    false_alarm: "Fausse alerte", other: "Autre",
  },
  causes: {
    unknown: "Inconnue", retrieval: "Article non trouvé par la recherche", prompt: "Instructions de l'assistant", checker: "Contrôle automatique",
    source_text: "Texte de loi dans la base", rendering: "Affichage",
  },
  errors: {
    server: "Le serveur est injoignable. Réessayez.", bad_login: "Nom d'utilisateur ou mot de passe incorrect.",
    locked: "Trop de tentatives. Réessayez dans 10 minutes.", signed_out: "Votre session a expiré. Reconnectez-vous.",
    already_decided: "Un collègue a déjà traité cette réponse.", comment_needed: "Expliquez le rejet dans un commentaire.",
    text_needed: "Écrivez d'abord le texte.", not_yours: "Seule la personne qui l'a enregistrée peut la supprimer.",
  },
};

export const reviewLabels: Record<Lang, Labels> = { en, ar, fr };
