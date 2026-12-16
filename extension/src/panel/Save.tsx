import { useEffect, useRef, useState } from "react";
import { IconExternalLink, IconStar, IconStarFilled, IconX } from "@tabler/icons-react";
import { toast } from "sonner";
import { type Kind, KINDS, trashPage } from "../lib/notion";
import { flush, get, newClip, save, set, useStore } from "../lib/store";
import { Choice, STROKE } from "../ui/kit";

export interface Draft { kind: Kind; text: string; author: string; book: string; note: string; favorite: boolean; life: "personal" | "work"; pageTitle?: string; pageUrl?: string }
export const BLANK: Draft = { kind: "quote", text: "", author: "", book: "", note: "", favorite: false, life: "personal" };
const PROMPT: Record<Kind, string> = {
  quote: "Type or paste a quote", principle: "A rule you want to live by", lesson: "What did you learn?", today: "What needs doing today?", dump: "Get it out of your head",
};

export function Save({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  const recent = useStore("recent");
  const outbox = useStore("outbox");
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const up = (d: Partial<Draft>) => setDraft({ ...draft, ...d });
  const k = draft.kind;
  const task = k === "today" || k === "dump";

  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => { void chrome.commands.getAll().then((c) => setKeys(c.find((x) => x.name === "save-selection")?.shortcut ?? "")); }, []);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || !draft.text.trim()) return;
    setBusy(true);
    try {
      const { author, book, note, favorite, life, ...base } = draft;
      const r = await save(newClip({
        ...base,
        ...(k === "quote" ? { author: author.trim(), favorite } : k === "lesson" ? { author: author.trim(), book: book.trim(), note: note.trim() } : k === "principle" ? { note: note.trim() } : { life }),
      }));
      // Keeps the book and author, so saving several lessons in a row is quick.
      setDraft({ ...BLANK, kind: k, life, ...(k === "lesson" ? { author, book } : {}) });
      box.current?.focus();
      toast(r.message, r.state === "saved" ? { duration: 6000, action: { label: "Undo", onClick: () => void undo(r.id) } } : { duration: 6000 });
    } catch (err) {
      toast("Not saved", { description: err instanceof Error ? err.message : String(err), duration: 8000 });
    } finally { setBusy(false); }
  }
  async function undo(id: string) {
    try {
      await trashPage(await get("token"), id);
      await set({ recent: (await get("recent")).filter((r) => r.id !== id) });
      toast("Removed from Notion");
    } catch (e) { toast("Couldn't undo", { description: e instanceof Error ? e.message : String(e) }); }
  }
  async function sendNow() {
    const r = await flush();
    toast(r.left ? r.error ?? "Still waiting" : `Sent ${r.sent} to Notion`);
  }

  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Choice<Kind> label="Save as" value={k} onChange={(kind) => up({ kind })} options={(Object.keys(KINDS) as Kind[]).map((v) => ({ value: v, label: v === "today" ? "Task" : KINDS[v].label }))} />
        <label htmlFor="text" className="sr-only">{PROMPT[k]}</label>
        <textarea id="text" ref={box} rows={5} value={draft.text} placeholder={PROMPT[k]} onChange={(e) => up({ text: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit(); }}
          className="field !h-auto resize-y !rounded-[24px] py-4 text-lg font-semibold" />
        {draft.pageUrl && (
          <p className="m-0 flex items-center gap-2 pl-1 text-sm text-muted">
            <span className="min-w-0 flex-1 truncate">From {draft.pageTitle || draft.pageUrl}</span>
            <button type="button" className="grid h-8 w-8 place-items-center rounded-full hover:text-ink" aria-label="Don't save the page link" onClick={() => up({ pageUrl: undefined, pageTitle: undefined })}><IconX size={16} stroke={STROKE} /></button>
          </p>
        )}
        {k === "lesson" && <input className="field" aria-label="Book" placeholder="Book" value={draft.book} onChange={(e) => up({ book: e.target.value })} />}
        {(k === "quote" || k === "lesson") && <input className="field" aria-label={k === "quote" ? "Who said it" : "Author"} placeholder={k === "quote" ? "Who said it" : "Author"} value={draft.author} onChange={(e) => up({ author: e.target.value })} />}
        {(k === "principle" || k === "lesson") && <input className="field" aria-label={k === "lesson" ? "How I'll apply it" : "What it means to me"} placeholder={k === "lesson" ? "How I'll apply it" : "What it means to me"} value={draft.note} onChange={(e) => up({ note: e.target.value })} />}
        {task && <Choice label="Personal or work" value={draft.life} onChange={(life) => up({ life })} options={[{ value: "personal" as const, label: "Personal" }, { value: "work" as const, label: "Work" }]} />}
        <div className="flex gap-2">
          {k === "quote" && (
            <button type="button" aria-pressed={draft.favorite} aria-label="Favorite: can show on your dashboard" title="Favorites can show on your dashboard" onClick={() => up({ favorite: !draft.favorite })} className={`btn-line w-12 !px-0 ${draft.favorite ? "text-ember-text" : "text-muted"}`}>
              {draft.favorite ? <IconStarFilled size={20} /> : <IconStar size={20} stroke={STROKE} />}
            </button>
          )}
          <button type="submit" className="btn-main flex-1" disabled={busy || !draft.text.trim()}>{busy ? "Saving" : `Save ${KINDS[k].noun}`}</button>
        </div>
      </form>

      {!!outbox?.length && (
        <div className="mt-5 flex items-center justify-between border-y border-line py-2 text-sm font-bold">
          <span>{outbox.length} waiting to send</span>
          <button type="button" className="btn-text text-ember-text" onClick={() => void sendNow()}>Send now</button>
        </div>
      )}

      {recent?.length ? (
        <section className="mt-7">
          <h2 className="m-0 text-sm font-extrabold text-muted">Just saved</h2>
          <ul className="m-0 mt-1 list-none p-0">
            {recent.slice(0, 5).map((r) => (
              <li key={r.id} className="border-b border-line last:border-0">
                <a href={r.url} target="_blank" rel="noreferrer" className="group flex min-h-[54px] items-center gap-3 py-2">
                  <span className="min-w-0 flex-1"><span className="line-clamp-1 font-semibold [overflow-wrap:anywhere]">{r.text}</span><span className="text-xs text-muted">{KINDS[r.kind].label}</span></span>
                  <IconExternalLink size={16} stroke={STROKE} className="shrink-0 text-muted group-hover:text-ink" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="mt-7 text-sm text-muted">
          <h2 className="m-0 font-extrabold text-ink">Faster from any page</h2>
          <p className="mb-0 mt-1">Highlight text, right-click, then choose <b className="text-ink">Save to Level Up</b>.{keys && <> Or press <b className="text-ink">{keys}</b> to edit it here first.</>}</p>
        </section>
      )}
    </>
  );
}
