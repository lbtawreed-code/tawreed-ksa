import type { Lang } from "@/lib/i18n";

// Why no answer was given. Each reason has its own message, so the user knows what to do next.
export type Failure =
  | "offline" | "unavailable" | "sources" | "busy" | "limit" | "timeout" | "stopped" | "failed" | "empty"
  | "audioSize" | "audioFormat" | "microphone";

export class AskError extends Error {
  constructor(public reason: Failure) {
    super(reason);
  }
}

// Reads the error that the workflow recorded for a question. Unknown errors stay "failed":
// a wrong explanation is worse than a general one.
export function failureOf(recorded: string): Failure {
  if (/quota|billing|insufficient.{0,20}(?:funds|credit)/i.test(recorded)) return "limit";
  if (/too many requests|rate.?limit|overloaded|\b429\b/i.test(recorded)) return "busy";
  if (/cancel/i.test(recorded)) return "stopped";
  if (/timed?.?out|timeout|aborted/i.test(recorded)) return "timeout";
  if (/failed to reach|pinecone|connection|ECONN|ENOTFOUND|network|offline|socket hang up|service unavailable/i.test(recorded)) return "sources";
  return "failed";
}

export const reasonOf = (error: unknown): Failure => (error instanceof AskError ? error.reason : "failed");

export const failureText: Record<Lang, Record<Failure, string>> = {
  en: {
    offline: "**No answer: TAWREED could not be reached.** Check your internet connection, then send your question again.",
    unavailable: "**No answer: the TAWREED service is temporarily unavailable.** Please send your question again in a few minutes.",
    sources: "**No answer: TAWREED could not connect to a service it needs, such as the legal database.** It does not answer without checking the legal texts. Please send your question again in a few minutes.",
    busy: "**No answer: the AI service is receiving too many requests.** Please wait a minute, then send your question again.",
    limit: "**No answer: the AI service has reached its usage limit.** Sending the question again now will not help. Please contact the TAWREED team.",
    timeout: "**No answer: preparing it took too long, so it was stopped.** Please send your question again. If it is long, split it into shorter questions.",
    stopped: "**No answer: the processing of this question was stopped before it finished.** Please send your question again.",
    failed: "**No answer: an internal error occurred before the answer was complete.** Nothing is shown, so that you do not rely on an incomplete answer. Please send your question again. If this keeps happening, contact the TAWREED team.",
    empty: "**No answer: the system finished without producing any text.** Please reword your question and send it again.",
    audioSize: "**The voice message was not sent.** It is empty or larger than 15 MB. Please record a shorter message or type your question.",
    audioFormat: "**The voice message was not sent.** Your browser records in a format that is not supported. Please type your question.",
    microphone: "**The microphone could not be used.** Allow access to it in your browser settings, or type your question.",
  },
  ar: {
    offline: "**لا توجد إجابة: تعذّر الاتصال بتوريد.** يُرجى التحقق من اتصالك بالإنترنت، ثم إرسال سؤالك مجدداً.",
    unavailable: "**لا توجد إجابة: خدمة توريد غير متاحة مؤقتاً.** يُرجى إرسال سؤالك مجدداً بعد بضع دقائق.",
    sources: "**لا توجد إجابة: تعذّر على توريد الاتصال بخدمة يحتاج إليها، مثل قاعدة النصوص القانونية.** لا يجيب توريد من دون الرجوع إلى النصوص القانونية. يُرجى إرسال سؤالك مجدداً بعد بضع دقائق.",
    busy: "**لا توجد إجابة: تتلقى خدمة الذكاء الاصطناعي عدداً كبيراً من الطلبات.** يُرجى الانتظار دقيقة، ثم إرسال سؤالك مجدداً.",
    limit: "**لا توجد إجابة: بلغت خدمة الذكاء الاصطناعي حدّ الاستخدام المسموح.** لن تفيد إعادة إرسال السؤال الآن. يُرجى التواصل مع فريق توريد.",
    timeout: "**لا توجد إجابة: استغرق إعدادها وقتاً أطول من المسموح فتوقفت.** يُرجى إرسال سؤالك مجدداً. وإذا كان طويلاً، فقسّمه إلى أسئلة أقصر.",
    stopped: "**لا توجد إجابة: أُوقفت معالجة هذا السؤال قبل اكتمالها.** يُرجى إرسال سؤالك مجدداً.",
    failed: "**لا توجد إجابة: حدث خطأ داخلي قبل اكتمال الإجابة.** لم يُعرض أي نص كي لا تعتمد على إجابة غير مكتملة. يُرجى إرسال سؤالك مجدداً. وإذا تكرر الأمر، فتواصل مع فريق توريد.",
    empty: "**لا توجد إجابة: انتهت المعالجة من دون إنتاج أي نص.** يُرجى إعادة صياغة سؤالك وإرساله مجدداً.",
    audioSize: "**لم تُرسل الرسالة الصوتية.** هي فارغة أو يتجاوز حجمها 15 ميغابايت. يُرجى تسجيل رسالة أقصر أو كتابة سؤالك.",
    audioFormat: "**لم تُرسل الرسالة الصوتية.** يسجّل متصفحك الصوت بصيغة غير مدعومة. يُرجى كتابة سؤالك.",
    microphone: "**تعذّر استخدام الميكروفون.** اسمح باستخدامه من إعدادات المتصفح، أو اكتب سؤالك.",
  },
  fr: {
    offline: "**Pas de réponse : TAWREED est injoignable.** Vérifiez votre connexion internet, puis renvoyez votre question.",
    unavailable: "**Pas de réponse : le service TAWREED est momentanément indisponible.** Veuillez renvoyer votre question dans quelques minutes.",
    sources: "**Pas de réponse : TAWREED n'a pas pu se connecter à un service dont il a besoin, comme la base des textes juridiques.** Il ne répond pas sans consulter ces textes. Veuillez renvoyer votre question dans quelques minutes.",
    busy: "**Pas de réponse : le service d'IA reçoit trop de demandes.** Patientez une minute, puis renvoyez votre question.",
    limit: "**Pas de réponse : le service d'IA a atteint sa limite d'utilisation.** Renvoyer la question maintenant ne servirait à rien. Veuillez contacter l'équipe TAWREED.",
    timeout: "**Pas de réponse : sa préparation a pris trop de temps et a été interrompue.** Veuillez renvoyer votre question. Si elle est longue, divisez-la en questions plus courtes.",
    stopped: "**Pas de réponse : le traitement de cette question a été arrêté avant la fin.** Veuillez renvoyer votre question.",
    failed: "**Pas de réponse : une erreur interne est survenue avant la fin de la réponse.** Rien n'est affiché, pour éviter que vous ne vous fiiez à une réponse incomplète. Veuillez renvoyer votre question. Si le problème persiste, contactez l'équipe TAWREED.",
    empty: "**Pas de réponse : le traitement s'est terminé sans produire de texte.** Veuillez reformuler votre question et la renvoyer.",
    audioSize: "**Le message vocal n'a pas été envoyé.** Il est vide ou dépasse 15 Mo. Enregistrez un message plus court ou écrivez votre question.",
    audioFormat: "**Le message vocal n'a pas été envoyé.** Votre navigateur enregistre dans un format non pris en charge. Veuillez écrire votre question.",
    microphone: "**Le microphone n'a pas pu être utilisé.** Autorisez-le dans les réglages de votre navigateur, ou écrivez votre question.",
  },
};
