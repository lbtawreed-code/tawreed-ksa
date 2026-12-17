import { useEffect, useState } from "react";
import { WandSparkles, X } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { composeQuestion, helperText, needsCurrency, refineQuestion, type Suggestion, type Turn } from "@/lib/refine";
import { Button } from "@/components/ui/button";

type Props = {
  url: string;
  question: string;
  conversation: Turn[];
  lang: Lang;
  onSend: (text: string) => void;
  /** The question as it stands now, details included, so the chat's own send button sends the same text. */
  onDraft: (text: string | null) => void;
  onClose: () => void;
};

export function QuestionHelper({ url, question, conversation, lang, onSend, onDraft, onClose }: Props) {
  const t = helperText[lang];
  const [found, setFound] = useState<Suggestion | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState(question);
  const [details, setDetails] = useState<Record<string, string>>({});

  // Runs once per opening: the parent mounts a new helper for each question.
  useEffect(() => {
    const stop = new AbortController();
    refineQuestion(url, question, conversation, stop.signal)
      .then((s) => { if (!stop.signal.aborted) { setFound(s); setText(s.question); } })
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setDetail = (label: string, value: string) => setDetails((d) => ({ ...d, [label]: value }));
  const final = composeQuestion(text, found?.missing ?? [], details, t.heading);
  // The user's own wording, still with the details they filled in.
  const original = composeQuestion(question, found?.missing ?? [], details, t.heading);

  const draft = found && text.trim() ? final : null;
  useEffect(() => {
    onDraft(draft);
    return () => onDraft(null);
  }, [draft, onDraft]);

  return (
    <section
      dir={lang === "ar" ? "rtl" : "ltr"}
      aria-label={t.title}
      className="fade-in mb-1 mt-3 max-h-[60dvh] overflow-y-auto rounded-2xl border border-border bg-white p-4 text-start shadow-soft"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold" style={{ color: "hsl(var(--etimad-dark-green))" }}>
          <WandSparkles size={16} style={{ color: "hsl(var(--etimad-light-green))" }} /> {t.title}
        </h2>
        <button type="button" onClick={onClose} aria-label={t.close} title={t.close} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted">
          <X size={16} />
        </button>
      </div>

      <div aria-live="polite">
        {failed && <p className="text-sm">{t.failed}</p>}
        {!failed && !found && <p className="animate-pulse text-sm text-muted-foreground">{t.loading}</p>}
      </div>

      {found && (
        <>
          <label htmlFor="helper-question" className="mb-1.5 block text-sm text-muted-foreground">
            {found.changed ? t.suggested : t.clear}
          </label>
          <textarea
            id="helper-question"
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={Math.min(8, Math.max(2, Math.ceil(text.length / 80)))}
            className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-base"
          />
          {found.missing.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{t.missing}</p>
              <p className="mb-3 text-xs text-muted-foreground">{t.missingHint}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {found.missing.map((m, i) => (
                  <div key={m.label}>
                    <label htmlFor={`helper-detail-${i}`} className="mb-1.5 block text-sm">{m.label}</label>
                    {m.options.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {m.options.map((o) => {
                          const on = details[m.label] === o;
                          return (
                            <button
                              key={o}
                              type="button"
                              aria-pressed={on}
                              onClick={() => setDetail(m.label, on ? "" : o)}
                              className={`rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-white hover:bg-muted"}`}
                            >
                              {o}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      id={`helper-detail-${i}`}
                      dir="auto"
                      value={details[m.label] ?? ""}
                      maxLength={300}
                      placeholder={t.type}
                      onChange={(e) => setDetail(m.label, e.target.value)}
                      className="h-9 w-full rounded-lg border border-input bg-background px-3 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div aria-live="polite">
                      {needsCurrency(m.label, details[m.label] ?? "") && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">{t.whichCurrency}</span>
                          {t.currencies.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setDetail(m.label, `${details[m.label].trim()} ${c}`)}
                              className="rounded-full border border-border bg-white px-3 py-1 text-xs transition-colors hover:bg-muted"
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {found && <Button size="sm" disabled={!text.trim()} onClick={() => onSend(final)}>{t.ask}</Button>}
        {(!found || final !== original) && (
          <Button size="sm" variant="outline" onClick={() => onSend(original)}>{t.original}</Button>
        )}
      </div>
    </section>
  );
}
