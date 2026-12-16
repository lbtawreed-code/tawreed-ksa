import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, LogOut, RefreshCw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { toast } from "sonner";
import { LangSwitcher } from "@/components/LangSwitcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Lang } from "@/lib/i18n";
import {
  type Answer, type Claim, type Labels, type QueueItem, type Turn, CAUSES, ERROR_TYPES, ReviewError, SEVERITIES,
  claimsIn, getToken, isAdded, isRtl, reviewApi, reviewLabels, setToken,
} from "@/lib/review";

const LANG_KEY = "tawreed.lang";
const dirOf = (s: string) => (isRtl(s) ? "rtl" : "ltr");
const num = (claimId: string) => claimId.replace(/^c/, "");
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm";
const panel = "rounded-lg border border-border bg-card p-4";
const proseClass = "max-w-none break-words text-sm leading-relaxed text-foreground/90 [&_h1]:mt-5 [&_h2]:mt-5 [&_h3]:mt-4 [&_li]:my-1.5 "
  + "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-6 [&_ul_ul]:list-[circle]";
// Purple marks statements added by the second check: not the blue of a selection nor the amber of a warning.
const addedColor = "border-violet-700 bg-violet-700 text-white";
const warnBadge = "bg-amber-100 text-amber-900 hover:bg-amber-100";

const nodeText = (n: any): string => (n?.type === "text" ? n.value : (n?.children ?? []).map(nodeText).join(""));

type Shared = { t: Labels; fail: (e: unknown) => void };
type Run = (action: string, body?: Record<string, unknown>, keepText?: boolean) => Promise<boolean>;

export default function Review() {
  const [lang, setLang] = useState<Lang>(() => {
    const v = localStorage.getItem(LANG_KEY);
    return v === "en" || v === "fr" ? v : "ar";
  });
  const [signedIn, setSignedIn] = useState(() => !!getToken());
  const [openId, setOpenId] = useState<string | null>(null);
  const t = reviewLabels[lang];

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = t.title;
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [lang, t]);

  // Shows the reason for a failure; an ended session returns to the sign-in form.
  const fail = useCallback((e: unknown) => {
    const err = e instanceof ReviewError ? e : new ReviewError("server");
    if (err.code === "signed_out") {
      setToken("");
      setSignedIn(false);
    }
    toast.error((t.errors[err.code] ?? t.errors.server) + (err.by ? ` (${err.by})` : ""));
  }, [t]);

  const signOut = () => {
    reviewApi("logout").catch(() => undefined);
    setToken("");
    setSignedIn(false);
    setOpenId(null);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h1 className="text-lg font-bold">{t.title}</h1>
          <div className="flex items-center gap-2">
            <LangSwitcher current={lang} onChange={setLang} />
            {signedIn && (
              <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="me-1 h-4 w-4" />{t.signOut}</Button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {!signedIn ? (
          <SignIn t={t} onDone={() => setSignedIn(true)} />
        ) : openId ? (
          <Detail key={openId} id={openId} t={t} fail={fail} onBack={() => setOpenId(null)} onOpen={setOpenId} />
        ) : (
          <Queue t={t} lang={lang} fail={fail} onOpen={setOpenId} />
        )}
      </main>
    </div>
  );
}

function SignIn({ t, onDone }: { t: Labels; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await reviewApi<{ token: string }>("login", { username, password });
      setToken(r.token);
      onDone();
    } catch (err) {
      setError(t.errors[(err as ReviewError).code] ?? t.errors.server);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${panel} mx-auto mt-10 max-w-sm space-y-4`}>
      <div className="space-y-1.5">
        <Label htmlFor="username">{t.username}</Label>
        <Input id="username" dir="ltr" autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">{t.password}</Label>
        <Input id="password" dir="ltr" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{t.signIn}</Button>
    </form>
  );
}

function Queue({ t, lang, fail, onOpen }: Shared & { lang: Lang; onOpen: (id: string) => void }) {
  const [show, setShow] = useState<"waiting" | "final" | "rejected">("waiting");
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setItems(null);
    reviewApi<{ answers: QueueItem[] }>("list", { show })
      .then((r) => live && setItems(r.answers))
      .catch((e) => {
        if (!live) return;
        setItems([]);
        fail(e);
      });
    return () => {
      live = false;
    };
  }, [show, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const locale = lang === "ar" ? "ar-LB-u-nu-latn" : lang === "fr" ? "fr-FR" : "en-GB";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["waiting", "final", "rejected"] as const).map((s) => (
          <Button key={s} size="sm" variant={show === s ? "default" : "outline"} aria-pressed={show === s} onClick={() => setShow(s)}>{{ waiting: t.waiting, final: t.finalTab, rejected: t.rejectedTab }[s]}</Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setTick(tick + 1)}><RefreshCw className="me-1 h-4 w-4" />{t.refresh}</Button>
      </div>
      {items === null ? (
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">{{ waiting: t.emptyWaiting, final: t.emptyFinal, rejected: t.emptyRejected }[show]}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {items.map((a) => (
            <li key={a.id}>
              <button onClick={() => onOpen(a.id)} className="block w-full px-4 py-3 text-start hover:bg-muted/60">
                <span dir={dirOf(a.question)} className="line-clamp-2 font-medium">{a.question}</span>
                <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{t.status[a.human_status]}</Badge>
                  {a.to_check > 0 && <Badge className={warnBadge}>{t.toCheck(a.to_check)}</Badge>}
                  {a.high_actions > 0 && <Badge className={warnBadge}>{t.highActions(a.high_actions)}</Badge>}
                  {a.turns > 1 && <Badge variant="secondary">{t.turns(a.turns)}</Badge>}
                  {a.paused && <Badge className={warnBadge}>{t.pauseShort[a.paused]}</Badge>}
                  {a.high_risk && <Badge variant="destructive">{t.highRisk}</Badge>}
                  <time dateTime={a.created_at}>{new Date(a.created_at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</time>
                  {a.reviewed_by && <span>{t.decidedBy(a.reviewed_by)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// The answer as readers see it. With claims, each statement gets a numbered button that opens its legal text.
export function AnswerText({ text, claims, selected, onSelect, addedLabel }: {
  text: string; claims?: Claim[]; selected?: string | null; onSelect?: (id: string) => void; addedLabel?: string;
}) {
  const components = useMemo(() => {
    const wrap = (Tag: "p" | "li" | "td") => ({ node, children, ...props }: any) => {
      const kids: any[] = node?.children ?? [];
      // A list item holding paragraphs or sub-lists leaves their statements to them.
      const own = Tag === "li" ? { children: kids.filter((c) => !["p", "ul", "ol"].includes(c.tagName)) } : node;
      const found = claims && onSelect ? claimsIn(nodeText(own), claims) : [];
      if (!found.length) return <Tag {...props}>{children}</Tag>;
      const tint = Tag !== "td" && found.every((c) => isAdded(c.id)) ? "rounded bg-violet-100 px-1.5 py-0.5" : undefined;
      return (
        <Tag {...props} className={tint ?? props.className}>
          {children}{" "}
          {found.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect!(c.id)}
              aria-pressed={selected === c.id}
              title={isAdded(c.id) ? `${addedLabel}: ${c.text}` : c.text}
              className={`mx-0.5 inline-flex min-w-6 items-center justify-center rounded border px-1.5 align-middle text-xs font-semibold leading-5 ${
                isAdded(c.id)
                  ? `${addedColor} ${selected === c.id ? "ring-2 ring-primary ring-offset-2" : c.ok ? "hover:bg-violet-800" : "ring-2 ring-amber-400"}`
                  : selected === c.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : c.ok
                    ? "border-border bg-muted text-foreground hover:border-primary"
                    : "border-amber-500 bg-amber-100 text-amber-900"
              }`}
            >
              {!c.ok && <AlertTriangle className="me-1 h-3 w-3" aria-hidden />}
              {num(c.id)}
            </button>
          ))}
        </Tag>
      );
    };
    const table = ({ node, ...props }: any) => <div className="my-3 overflow-x-auto"><table {...props} /></div>;
    return { p: wrap("p"), li: wrap("li"), td: wrap("td"), table };
  }, [claims, selected, onSelect, addedLabel]);

  return (
    <div dir={dirOf(text)} className={`chat-prose ${proseClass}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]} components={components as any}>{text}</ReactMarkdown>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={panel}>
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}

const startText = (x: Answer) => x.review_draft ?? x.final_answer ?? x.draft_answer ?? "";

function Detail({ id, t, fail, onBack, onOpen }: Shared & { id: string; onBack: () => void; onOpen: (id: string) => void }) {
  const [a, setA] = useState<Answer | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [comment, setComment] = useState("");
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [reuse, setReuse] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  // keepText refreshes the side panels without losing what the reviewer is typing.
  const load = useCallback(async (keepText = false) => {
    try {
      const r = await reviewApi<{ answer: Answer }>("get", { id });
      setA(r.answer);
      if (!keepText) {
        setText(startText(r.answer));
        setSelected((s) => s ?? r.answer.claims.find((c) => !c.ok)?.id ?? null);
      }
    } catch (e) {
      fail(e);
      if (!keepText) onBack();
    }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load]);

  const open = !!a && (a.human_status === "pending" || a.human_status === "in_review");
  const dirty = open && text !== startText(a);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const run: Run = async (action, body = {}, keepText = true) => {
    setBusy(true);
    try {
      await reviewApi(action, { id, ...body });
      await load(keepText);
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // On a phone the legal text is below the answer, so bring it into view.
  const choose = useCallback((claimId: string) => {
    setSelected(claimId);
    if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById("statement")?.scrollIntoView({ behavior: "smooth" });
  }, []);

  if (!a) return <div className="h-64 animate-pulse rounded-lg bg-muted" />;

  const claim = a.claims.find((c) => c.id === selected) ?? null;
  const flagged = a.claims.filter((c) => !c.ok);
  const before = a.conversation.filter((x) => x.place === "before");
  const after = a.conversation.filter((x) => x.place === "after");
  // A question asked mid-conversation may be a follow-up, so the reviewer must say whether to reuse it.
  const reuseChoice = before.length ? reuse : (reuse ?? true);
  const leave = (go: () => void) => {
    if (!dirty || window.confirm(t.confirmLeave)) go();
  };

  const save = async () => {
    if (await run("save", { text }, false)) toast.success(t.saved);
  };
  const approve = async () => {
    if (await run("finalise", { text, comment, reuse: reuseChoice }, false)) toast.success(t.approved);
  };
  const reject = async () => {
    if (!comment.trim()) return void toast.error(t.errors.comment_needed);
    if (await run("reject", { text, comment }, false)) toast.success(t.rejectedOk);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => leave(onBack)}>
          <ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />{t.back}
        </Button>
        <Badge variant="outline">{t.status[a.human_status]}</Badge>
        {a.classification && t.classes[a.classification] && (
          <Badge variant="secondary">{t.classification}: {t.classes[a.classification]}</Badge>
        )}
        {a.reviewed_by && <span className="text-sm text-muted-foreground">{t.decidedBy(a.reviewed_by)}</span>}
        {!open && <Button size="sm" variant="outline" disabled={busy} onClick={() => run("reopen", {}, false)}>{t.reopen}</Button>}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-4">
          {before.length > 0 && <Conversation t={t} title={t.before} turns={before} expanded={before.length - 1} onOpen={(x) => leave(() => onOpen(x))} />}
          <Section title={t.question}>
            <p dir={dirOf(a.question)} className="max-h-60 overflow-y-auto whitespace-pre-wrap text-sm">{a.question}</p>
          </Section>
          <Section title={t.draft}>
            <p className="mb-3 text-sm text-muted-foreground">{t.draftHint}</p>
            {a.claims.some((c) => isAdded(c.id)) && (
              <p className="mb-3 flex items-center gap-2 text-sm">
                <span className={`rounded border px-1.5 text-xs font-semibold leading-5 ${addedColor}`}>r</span>{t.added}
              </p>
            )}
            <AnswerText text={a.draft_answer ?? ""} claims={a.claims} selected={selected} onSelect={choose} addedLabel={t.added} />
          </Section>

          {open ? (
            <Section title={t.final}>
              <div className="mb-2 flex gap-2">
                <Button size="sm" variant={preview ? "outline" : "default"} aria-pressed={!preview} onClick={() => setPreview(false)}>{t.edit}</Button>
                <Button size="sm" variant={preview ? "default" : "outline"} aria-pressed={preview} onClick={() => setPreview(true)}>{t.preview}</Button>
              </div>
              {preview ? (
                <AnswerText text={text} />
              ) : (
                <Textarea aria-label={t.final} dir={dirOf(text)} className="min-h-[28rem] text-sm leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} />
              )}
              <Label htmlFor="comment" className="mt-4 block">{t.comment}</Label>
              <Textarea id="comment" dir="auto" className="mt-1.5 min-h-16" value={comment} onChange={(e) => setComment(e.target.value)} />
              <div className="mt-4 flex flex-wrap gap-2">
                <Button disabled={busy || !text.trim()} onClick={() => setConfirm(true)}><Check className="me-1 h-4 w-4" />{t.finalise}</Button>
                <Button variant="outline" disabled={busy || !dirty} onClick={save}>{t.saveDraft}</Button>
                <Button variant="outline" className="text-destructive" disabled={busy} onClick={reject}>{t.reject}</Button>
              </div>
            </Section>
          ) : (
            <Section title={a.human_status === "final" ? t.final : t.status.rejected}>
              {a.human_status === "final" && a.final_answer && <AnswerText text={a.final_answer} />}
              {a.paused && <p className="mt-3 rounded-md bg-amber-100 p-3 text-sm text-amber-900">{t.pause[a.paused]}</p>}
              {a.reviewer_comment && <p dir="auto" className="mt-3 whitespace-pre-wrap text-sm">{a.reviewer_comment}</p>}
            </Section>
          )}
          {after.length > 0 && <Conversation t={t} title={t.after} turns={after} expanded={0} onOpen={(x) => leave(() => onOpen(x))} />}
        </div>

        <aside id="statement" className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <Section title={claim ? `${t.statement} ${num(claim.id)}` : t.statement}>
            {flagged.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">{t.onlyFlagged}:</span>
                {flagged.map((c) => (
                  <Button key={c.id} size="sm" variant={selected === c.id ? "default" : "outline"} className={`h-7 px-2 ${isAdded(c.id) ? `${addedColor} hover:bg-violet-800 hover:text-white ${selected === c.id ? "ring-2 ring-primary ring-offset-2" : ""}` : ""}`} onClick={() => setSelected(c.id)}>{num(c.id)}</Button>
                ))}
              </div>
            )}
            {claim ? <ClaimCard t={t} claim={claim} /> : <p className="text-sm text-muted-foreground">{t.pick}</p>}
          </Section>

          <Findings t={t} a={a} claim={claim} busy={busy} run={run} />

          {a.human_status === "final" && (
            <Section title={`${t.uses} (${a.uses.length})`}>
              {a.uses.length === 0 && <p className="text-sm text-muted-foreground">{t.usesNone}</p>}
              <ul className="max-h-80 divide-y divide-border overflow-y-auto">
                {a.uses.map((u, i) => (
                  <li key={i} className="py-2 text-sm first:pt-0">
                    <p dir="auto" className="line-clamp-4">{u.question}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t[u.matched]} · <span dir="ltr">{u.used_at.slice(0, 10)}</span></p>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {open && a.law_changed && (
            <Section title={t.lawChanged}>
              <p dir="auto" className="rounded-md bg-amber-100 p-3 text-sm text-amber-900">{a.law_changed}</p>
              <p className="mt-2 text-sm text-muted-foreground">{t.lawChangedHint}</p>
            </Section>
          )}

          {a.missing_articles && (
            <Section title={t.missing}>
              <p className="font-semibold">{a.missing_articles}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t.missingHint}</p>
            </Section>
          )}

          {a.actions.length > 0 && <FollowUp t={t} a={a} busy={busy} run={run} />}
        </aside>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.confirmFinal}</AlertDialogTitle>
            <AlertDialogDescription>{t.confirmFinalHint}</AlertDialogDescription>
          </AlertDialogHeader>
          {before.length === 0 ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={reuseChoice} onChange={(e) => setReuse(e.target.checked)} />
              <span>{t.reuse}</span>
            </label>
          ) : (
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-2 font-medium">{t.reuseAsk}</legend>
              <label className="flex items-start gap-2"><input type="radio" name="reuse" className="mt-1" checked={reuse === true} onChange={() => setReuse(true)} />{t.reuseYes}</label>
              <label className="flex items-start gap-2"><input type="radio" name="reuse" className="mt-1" checked={reuse === false} onChange={() => setReuse(false)} />{t.reuseNo}</label>
            </fieldset>
          )}
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction disabled={reuseChoice === null} onClick={approve}>{t.finalise}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Conversation({ t, title, turns, expanded, onOpen }: { t: Labels; title: string; turns: Turn[]; expanded: number; onOpen: (id: string) => void }) {
  return (
    <Section title={title}>
      <ul className="divide-y divide-border">
        {turns.map((x, i) => (
          <li key={x.kind + x.at} className="py-2 first:pt-0 last:pb-0">
            <details open={i === expanded}>
              <summary className="cursor-pointer text-sm">
                <span dir={dirOf(x.question)} className="font-medium">{x.question.length > 200 ? `${x.question.slice(0, 200)}…` : x.question}</span>
                <Badge variant="outline" className="ms-2">{x.kind === "given" ? t.given : t.status[x.status]}</Badge>
              </summary>
              <div className="mt-3 max-h-[32rem] overflow-y-auto rounded-md bg-muted/50 p-3">
                <AnswerText text={x.answer ?? ""} />
              </div>
              {x.corrected && x.place === "before" && <p className="mt-2 rounded-md bg-amber-100 p-3 text-sm text-amber-900">{t.corrected}</p>}
              <Button size="sm" variant="outline" className="mt-2" onClick={() => onOpen(x.id)}>
                {x.status === "pending" || x.status === "in_review" ? t.openTurn : t.openFinal}
              </Button>
            </details>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ClaimCard({ t, claim }: { t: Labels; claim: Claim }) {
  const issues = claim.issues.map((i) => (i.startsWith("number_not_in_source:") ? t.number(i.split(":")[1]) : t.issueOther(i)));
  return (
    <div className="space-y-3 text-sm">
      {isAdded(claim.id) && <p className="rounded-md bg-violet-100 p-2 font-medium text-violet-900">{t.added}</p>}
      <p dir={dirOf(claim.text)} className="font-medium leading-relaxed">{claim.text}</p>
      {claim.ok ? (
        <p className="text-muted-foreground">{t.okNote}</p>
      ) : (
        <ul className="space-y-1 rounded-md bg-amber-100 p-3 text-amber-900">
          {(issues.length ? issues : [t.needsCheck]).map((i) => <li key={i}>{i}</li>)}
        </ul>
      )}
      <div>
        <h3 className="mb-2 font-semibold">{t.citedText}</h3>
        {claim.cites.length === 0 && <p className="text-muted-foreground">{t.noCite}</p>}
        {claim.cites.map((c, i) => (
          <figure key={i} className="mb-3" dir={dirOf(c.quote ?? c.title ?? "")}>
            <figcaption className="text-xs text-muted-foreground">{[c.title, c.article].filter(Boolean).join(" — ")}</figcaption>
            <blockquote className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-3 leading-relaxed">{c.quote}</blockquote>
          </figure>
        ))}
      </div>
    </div>
  );
}

function FollowUp({ t, a, busy, run }: { t: Labels; a: Answer; busy: boolean; run: Run }) {
  const mark = (item: number, status: string) => run("action_status", { item, status });
  return (
    <Section title={t.followUp}>
      <ul className="divide-y divide-border">
        {a.actions.map((x) => {
          const closed = x.status === "done" || x.status === "dismissed";
          return (
            <li key={x.id} className="py-3 text-sm first:pt-0 last:pb-0">
              <div dir="auto" className={`font-medium ${closed ? "text-muted-foreground line-through" : ""}`}>{x.issue}</div>
              {!closed && x.reason && <p dir="auto" className="mt-1 text-muted-foreground">{x.reason}</p>}
              {!closed && x.what_to_verify && <p dir="auto" className="mt-1">{x.what_to_verify}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {closed ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy} onClick={() => mark(x.id, "open")}>{t.reopenItem}</Button>
                ) : (
                  <>
                    {x.priority === "high" && <Badge className={warnBadge}>{t.severity}: {t.priority.high}</Badge>}
                    <Button size="sm" variant="outline" className="h-7 px-2" disabled={busy} onClick={() => mark(x.id, "done")}>{t.done}</Button>
                    <Button size="sm" variant="ghost" className="h-7 px-2" disabled={busy} onClick={() => mark(x.id, "dismissed")}>{t.dismiss}</Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

const emptyFinding = { error_type: "wrong_article", severity: "medium", cause: "unknown", description: "", correct_reference: "" };

function Findings({ t, a, claim, busy, run }: { t: Labels; a: Answer; claim: Claim | null; busy: boolean; run: Run }) {
  const [adding, setAdding] = useState(false);
  const [onClaim, setOnClaim] = useState(true);
  const [f, setF] = useState(emptyFinding);
  const set = (k: keyof typeof emptyFinding) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await run("finding_add", { ...f, claim_id: onClaim && claim ? claim.id : "" })) {
      setF(emptyFinding);
      setAdding(false);
    }
  };
  const pick = (key: "error_type" | "severity" | "cause", label: string, values: readonly string[], names: Record<string, string>) => (
    <div className="space-y-1">
      <Label htmlFor={key}>{label}</Label>
      <select id={key} className={selectClass} value={f[key]} onChange={set(key)}>
        {values.map((v) => <option key={v} value={v}>{names[v]}</option>)}
      </select>
    </div>
  );

  return (
    <Section title={t.findings}>
      {a.findings.length === 0 && <p className="text-sm text-muted-foreground">{t.noFindings}</p>}
      <ul className="divide-y divide-border">
        {a.findings.map((x) => (
          <li key={x.id} className="py-2 text-sm first:pt-0">
            <div className="font-medium">
              {t.types[x.error_type]} · {t.priority[x.severity]}
              {x.claim_id && ` · ${t.statement} ${num(x.claim_id)}`}
            </div>
            <p dir="auto" className="mt-0.5">{x.description}</p>
            {x.correct_reference && <p dir="auto" className="text-muted-foreground">{x.correct_reference}</p>}
            <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <span>{x.reported_by}</span>
              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={busy} onClick={() => run("finding_delete", { finding: x.id })}>{t.remove}</Button>
            </div>
          </li>
        ))}
      </ul>
      {!adding ? (
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setAdding(true)}>{t.record}</Button>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3 border-t border-border pt-3 text-sm">
          {claim && (
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-2">
                <input type="radio" name="scope" checked={onClaim} onChange={() => setOnClaim(true)} />{t.onStatement} ({num(claim.id)})
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="scope" checked={!onClaim} onChange={() => setOnClaim(false)} />{t.onAnswer}
              </label>
            </div>
          )}
          {pick("error_type", t.type, ERROR_TYPES, t.types)}
          <div className="grid grid-cols-2 gap-2">
            {pick("severity", t.severity, SEVERITIES, t.priority)}
            {pick("cause", t.cause, CAUSES, t.causes)}
          </div>
          <div className="space-y-1">
            <Label htmlFor="description">{t.describe}</Label>
            <Textarea id="description" dir="auto" required className="min-h-16" value={f.description} onChange={set("description")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="reference">{t.reference}</Label>
            <Input id="reference" dir="auto" value={f.correct_reference} onChange={set("correct_reference")} />
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>{t.save}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>{t.cancel}</Button>
          </div>
        </form>
      )}
    </Section>
  );
}
