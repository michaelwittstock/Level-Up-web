import { useEffect, useState } from "react";
import { IconChevronDown, IconPlus, IconX } from "@tabler/icons-react";
import { toast } from "sonner";
import { type Task, inLife, setDone } from "../lib/notion";
import { type Sprint, get, set, today, useStore } from "../lib/store";
import { LENGTHS, SUGGESTED, addMinutes, cleanSite, clock, endSprint, originFor, startSprint } from "../lib/sprint";
import { Choice, STROKE } from "../ui/kit";

export function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** The sprint as an hourglass: ember fills the space and drains away as time passes. */
export function Hourglass({ sprint, className = "" }: { sprint: Sprint; className?: string }) {
  const now = useNow(true);
  const left = Math.max(0, sprint.endsAt - now);
  const gone = Math.min(100, Math.max(0, (1 - left / (sprint.endsAt - sprint.startedAt)) * 100));
  const face = (
    <div className="flex h-full flex-col justify-between p-6">
      <p className="title line-clamp-4 text-lg [overflow-wrap:anywhere]">{sprint.mode === "break" ? "Break. Step away." : sprint.task?.title ?? "One thing. Nothing else."}</p>
      <p className="m-0 font-black leading-[.85] tracking-[-.035em]" style={{ fontSize: "clamp(64px, 27.5cqw, 150px)" }}>{clock(left)}</p>
    </div>
  );
  return (
    <div className={`relative overflow-hidden rounded-[32px] bg-raised ${className}`} style={{ containerType: "inline-size" }}>
      <div role="timer" aria-label={`${Math.ceil(left / 60_000)} minutes left`} className="absolute inset-0">{face}</div>
      <div aria-hidden className={`sand absolute inset-0 ${sprint.mode === "break" ? "bg-ink text-bg" : "bg-ember text-ember-ink"}`} style={{ clipPath: `inset(${gone}% 0 0 0)` }}>{face}</div>
    </div>
  );
}

export function Focus() {
  const sprint = useStore("sprint");
  if (sprint === undefined) return null;
  return sprint && sprint.endsAt > Date.now() ? <Running sprint={sprint} /> : <Ready />;
}

function Running({ sprint }: { sprint: Sprint }) {
  const { task } = sprint;
  async function done(t: Task) {
    try {
      await setDone(await get("token"), t, true);
      const c = await get("tasks");
      if (c) await set({ tasks: { ...c, items: c.items.filter((x) => x.id !== t.id) } });
      await endSprint();
      toast("Done", { description: t.title });
    } catch (e) { toast("Not marked done", { description: e instanceof Error ? e.message : String(e) }); }
  }
  return (
    <div className="flex min-h-full flex-col">
      <Hourglass sprint={sprint} className="min-h-[300px] flex-1" />
      <div className="mt-3 flex gap-2">
        {task && sprint.mode === "focus" && <button type="button" className="btn-main flex-1" onClick={() => void done(task)}>Finished it</button>}
        <button type="button" className={`btn-line ${task && sprint.mode === "focus" ? "" : "flex-1"}`} onClick={() => void addMinutes(5)}>+5 min</button>
      </div>
      <button type="button" className="btn-text justify-center" onClick={() => void endSprint()}>{sprint.mode === "break" ? "End the break" : "End sprint"}</button>
    </div>
  );
}

function Ready() {
  const cache = useStore("tasks");
  const life = useStore("life");
  const sessions = useStore("sessions");
  const blocked = useStore("blocked");
  const [minutes, setMinutes] = useState<number>(25);
  const [picked, setPicked] = useState<string | null>(null);
  const [site, setSite] = useState("");
  if (!life || !blocked || cache === undefined) return null;
  const tasks = (cache?.items ?? []).filter((t) => inLife(t, life));
  const taskId = picked ?? tasks[0]?.id ?? "";
  const count = sessions?.day === today() ? sessions.count : 0;

  // Chrome asks the first time, because blocking a site needs access to that site.
  async function block(input: string) {
    const s = cleanSite(input);
    if (!s) return toast("Type a site like youtube.com");
    const ok = await chrome.permissions.request({ origins: [originFor(s)] }).catch(() => false);
    if (!ok) return toast(`${s} not added`, { description: "Chrome needs your OK to block it. Press it again, then Allow." });
    const now = await get("blocked");
    if (!now.includes(s)) await set({ blocked: [...now, s] });
    setSite("");
  }
  async function unblock(s: string) {
    await set({ blocked: (await get("blocked")).filter((x) => x !== s) });
    void chrome.permissions.remove({ origins: [originFor(s)] }).catch(() => undefined);
  }

  return (
    <>
      <h1 className="title text-hero">{count === 0 ? "Pick one thing" : `${count} ${count === 1 ? "sprint" : "sprints"} today`}</h1>
      <label htmlFor="task" className="mt-5 block text-sm font-extrabold text-muted">Working on</label>
      <div className="relative mt-2">
        <select id="task" className="field appearance-none truncate pr-12" value={taskId} onChange={(e) => setPicked(e.target.value)}>
          {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          <option value="">Something else</option>
        </select>
        <IconChevronDown aria-hidden size={18} stroke={STROKE} className="pointer-events-none absolute right-4 top-[15px] text-muted" />
      </div>
      <Choice label="Minutes" className="mt-4" value={minutes} onChange={setMinutes} options={[...LENGTHS.focus].sort((a, b) => a - b).map((m) => ({ value: m as number, label: `${m} min` }))} />
      <button type="button" className="btn-main mt-4 w-full" onClick={() => void startSprint("focus", minutes, tasks.find((t) => t.id === taskId) ?? null)}>Start sprint</button>
      <div className="flex justify-center gap-5">{LENGTHS.break.map((m) => <button key={m} type="button" className="btn-text" onClick={() => void startSprint("break", m, null)}>Take a {m} min break</button>)}</div>

      <section className="mt-6 border-t border-line pt-5">
        <h2 className="m-0 text-sm font-extrabold">Blocked while you focus</h2>
        {blocked.length > 0 && (
          <ul className="m-0 mt-1 list-none p-0">
            {blocked.map((s) => (
              <li key={s} className="flex min-h-[44px] items-center justify-between border-b border-line font-semibold last:border-0">{s}
                <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted hover:text-ink" aria-label={`Stop blocking ${s}`} onClick={() => void unblock(s)}><IconX size={17} stroke={STROKE} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTED.filter((s) => !blocked.includes(s)).map((s) => <button key={s} type="button" className="chip chip-off gap-1.5 hover:text-ink" onClick={() => void block(s)}><IconPlus size={14} stroke={2.25} />{s}</button>)}
        </div>
        <form className="relative mt-3" onSubmit={(e) => { e.preventDefault(); void block(site); }}>
          <label htmlFor="site" className="sr-only">Block another site</label>
          <input id="site" className="field pr-14" placeholder="Block another site" value={site} onChange={(e) => setSite(e.target.value)} autoComplete="off" spellCheck={false} />
          <button type="submit" aria-label="Block site" disabled={!site.trim()} className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-ink text-bg disabled:bg-track disabled:text-muted"><IconPlus size={18} stroke={2.25} /></button>
        </form>
      </section>
    </>
  );
}
