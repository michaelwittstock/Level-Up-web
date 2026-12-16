import { useCallback, useEffect, useRef, useState } from "react";
import { IconExternalLink, IconPlus, IconRefresh } from "@tabler/icons-react";
import { toast } from "sonner";
import { type Life, type Task, NotionError, inLife, openTasks, setDone, sortTasks } from "../lib/notion";
import { get, newClip, save, set, today, useStore } from "../lib/store";
import { startSprint } from "../lib/sprint";
import { Choice, Empty, Ring, STROKE } from "../ui/kit";

const SHOWN = 5;
const dueLabel = (due: string) => {
  const day = due.slice(0, 10);
  const label = new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const now = today();
  return day < now ? { text: `Was due ${label}`, late: true } : day === now ? { text: "Due today", late: true } : { text: `Due ${label}`, late: false };
};

export function Today({ onFocus, onSettings }: { onFocus: () => void; onSettings: () => void }) {
  const cache = useStore("tasks");
  const life = useStore("life");
  const token = useStore("token");
  const sprint = useStore("sprint");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<{ text: string; settings: boolean } | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  // Finished here but maybe not yet in Notion's answer: keeps them from popping back.
  const hidden = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!token) return;
    setState("loading");
    try {
      const items = (await openTasks(token)).filter((t) => !hidden.current.has(t.id));
      await set({ tasks: { items, at: Date.now() } });
      setError(null); setState("ok");
    } catch (e) {
      setError({ text: e instanceof Error ? e.message : String(e), settings: e instanceof NotionError && !e.retry });
      setState("error");
    }
  }, [token]);

  useEffect(() => {
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", again);
    const every = setInterval(again, 5 * 60_000);
    return () => { document.removeEventListener("visibilitychange", again); clearInterval(every); };
  }, [load]);

  const change = async (fn: (items: Task[]) => Task[]) => {
    const c = await get("tasks");
    await set({ tasks: { items: fn(c?.items ?? []), at: c?.at ?? Date.now() } });
  };

  async function finish(task: Task) {
    if (leaving) return;
    setLeaving(task.id);
    hidden.current.add(task.id);
    const back = () => { hidden.current.delete(task.id); return change((l) => sortTasks([...l.filter((t) => t.id !== task.id), task])); };
    setTimeout(() => { void change((l) => l.filter((t) => t.id !== task.id)).then(() => setLeaving(null)); }, 260);
    try {
      await setDone(token!, task, true);
      toast("Done", { description: task.title, duration: 6000, action: { label: "Undo", onClick: () => {
        setDone(token!, task, false).then(back, (e) => toast(e.message));
      } } });
    } catch (e) {
      setTimeout(() => void back(), 300);
      toast("Not marked done", { description: e instanceof Error ? e.message : String(e), duration: 7000 });
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    try {
      const r = await save(newClip({ kind: "today", text, life: life === "work" ? "work" : "personal" }));
      toast(r.message);
      if (r.state === "saved") void load();
    } catch (err) { setDraft(text); toast("Not added", { description: err instanceof Error ? err.message : String(err) }); }
  }

  if (!life || cache === undefined) return null;
  const mine = (cache?.items ?? []).filter((t) => inLife(t, life));
  const list = [...mine.filter((t) => !skipped.includes(t.id)), ...skipped.flatMap((id) => mine.filter((t) => t.id === id))];
  const [next, ...rest] = list;
  const first = state === "loading" && !cache;

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <Choice<Life> label="Which tasks" value={life} onChange={(v) => { setSkipped([]); setMore(false); void set({ life: v }); }}
          options={[{ value: "personal", label: "Personal" }, { value: "work", label: "Work" }, { value: "all", label: "All" }]} />
        <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:text-ink" onClick={() => void load()} aria-label="Refresh tasks">
          <IconRefresh size={19} stroke={STROKE} className={state === "loading" ? "animate-spin" : ""} />
        </button>
      </div>

      {error && (
        <div role="alert" className="my-4 border-y border-line py-3 text-sm">
          <b className="font-bold">{error.text}</b>
          <div className="flex gap-4">
            <button type="button" className="btn-text text-ember-text" onClick={error.settings ? onSettings : () => void load()}>{error.settings ? "Open Settings" : "Try again"}</button>
            {cache && <span className="flex min-h-[36px] items-center text-muted">Showing the last list</span>}
          </div>
        </div>
      )}

      {first ? (
        <div aria-busy="true" aria-label="Loading your tasks" className="animate-pulse py-6">
          <div className="h-4 w-28 rounded-full bg-track" /><div className="mt-4 h-7 w-full rounded-full bg-track" /><div className="mt-2 h-7 w-2/3 rounded-full bg-track" /><div className="mt-5 h-12 rounded-full bg-track" />
        </div>
      ) : next ? (
        <section aria-label="Next one thing" className={`pb-6 pt-5 ${leaving === next.id ? "leaving" : ""}`}>
          <p className="m-0 text-sm font-extrabold text-ember-text">Next one thing</p>
          <h1 className="title mt-2 line-clamp-6 text-hero [overflow-wrap:anywhere]">{next.title}</h1>
          {next.step && <p className="mb-0 mt-2 line-clamp-5 text-sm text-muted [overflow-wrap:anywhere]">{next.step}</p>}
          {(next.due || next.business) && (
            <p className="mb-0 mt-2 flex flex-wrap gap-x-4 text-sm font-bold text-muted">
              {next.due && <span className={dueLabel(next.due).late ? "text-ember-text" : ""}>{dueLabel(next.due).text}</span>}
              {next.business && <span>{next.business}</span>}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn-main flex-1" onClick={() => void finish(next)}>Mark done</button>
            {!sprint && <button type="button" className="btn-line" onClick={() => void startSprint("focus", 25, next).then(onFocus)}>Start 25</button>}
          </div>
          <div className="mt-1 flex items-center justify-between">
            {list.length > 1 ? <button type="button" className="btn-text" onClick={() => setSkipped([...skipped.filter((i) => i !== next.id), next.id])}>Skip for now</button> : <span />}
            <a className="btn-text" href={next.url} target="_blank" rel="noreferrer">Open in Notion<IconExternalLink size={15} stroke={STROKE} /></a>
          </div>
        </section>
      ) : state !== "error" && (
        <Empty title={life === "work" ? "Work is clear" : "Today is clear"}>Nothing open in Now or Today. Add one below, or move a card into Today on your <a className="font-bold text-ink underline underline-offset-4" href="https://app.notion.com/p/a8731f8a82504988bc6a10a77493557c" target="_blank" rel="noreferrer">Tasks board</a>.</Empty>
      )}

      <form onSubmit={add} className="relative">
        <label htmlFor="add" className="sr-only">Add a task for today</label>
        <input id="add" className="field pr-14" placeholder="Add a task for today" value={draft} onChange={(e) => setDraft(e.target.value)} autoComplete="off" />
        <button type="submit" aria-label="Add task" disabled={!draft.trim()} className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-ink text-bg disabled:bg-track disabled:text-muted"><IconPlus size={18} stroke={2.25} /></button>
      </form>

      {rest.length > 0 && (
        <ul className="m-0 mt-3 list-none p-0" aria-label="After that">
          {(more ? rest : rest.slice(0, SHOWN)).map((t) => (
            <li key={t.id} className={`border-b border-line last:border-0 ${leaving === t.id ? "leaving" : ""}`}>
              <button type="button" className="group flex min-h-[54px] w-full items-center gap-3.5 py-2 text-left" onClick={() => void finish(t)} aria-label={`Mark done: ${t.title}`}>
                <Ring done={leaving === t.id} />
                <span className="line-clamp-2 min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{t.title}</span>
                {t.due && dueLabel(t.due).late && <span className="shrink-0 text-xs font-bold text-ember-text">{t.due.slice(0, 10) === today() ? "Today" : "Overdue"}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {rest.length > SHOWN && <button type="button" className="btn-text mt-1" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show ${rest.length - SHOWN} more`}</button>}
    </>
  );
}
