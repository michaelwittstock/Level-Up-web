import { useEffect, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { IconBookmarkPlus, IconHourglass, IconSettings, IconSun } from "@tabler/icons-react";
import { useStore } from "../lib/store";
import { clock } from "../lib/sprint";
import { STROKE, Theme } from "../ui/kit";
import { Focus, useNow } from "./Focus";
import { BLANK, Save, type Draft } from "./Save";
import { Connect, Settings } from "./Settings";
import { Today } from "./Today";

const TABS = [["today", "Today", IconSun], ["save", "Save", IconBookmarkPlus], ["focus", "Focus", IconHourglass]] as const;

export function App() {
  const token = useStore("token");
  const sprint = useStore("sprint");
  const [tab, setTab] = useState("today");
  const [settings, setSettings] = useState(false);
  const [draft, setDraftState] = useState<Draft>(BLANK);
  const running = !!sprint && sprint.endsAt > Date.now();
  const now = useNow(running);
  const main = useRef<HTMLDivElement>(null);

  // Half-written saves survive closing the panel.
  const setDraft = (d: Draft) => { setDraftState(d); void chrome.storage.session.set({ writing: d }); };
  useEffect(() => {
    const take = (d?: { text: string; pageTitle?: string; pageUrl?: string }) => {
      if (!d) return;
      void chrome.storage.session.remove("draft");
      setDraftState((old) => ({ ...BLANK, kind: old.kind, text: d.text, pageTitle: d.pageTitle, pageUrl: d.pageUrl }));
      setSettings(false); setTab("save");
    };
    void chrome.storage.session.get(["writing", "draft"]).then((s) => { if (s.writing) setDraftState(s.writing as Draft); take(s.draft as Draft | undefined); });
    const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "session" && c.draft?.newValue) take(c.draft.newValue as Draft); };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [tab, settings]);

  if (token === undefined) return <Theme />;
  const welcome = new URLSearchParams(location.search).has("welcome");
  const shell = "mx-auto flex h-full w-full max-w-[460px] flex-col";

  if (!token) return (
    <div className={`${shell} overflow-y-auto px-5 py-8`}>
      <Theme />
      <h1 className="title text-hero">Connect your Notion</h1>
      <p className="mb-2 mt-2 text-sm text-muted">One time, about a minute. After this, your tasks show here and anything you save lands in your Level Up lists.</p>
      <Connect />
    </div>
  );
  if (welcome) return (
    <div className={`${shell} justify-center px-5`}>
      <Theme />
      <h1 className="title text-hero">You're connected</h1>
      <p className="mt-2 text-muted">Click the puzzle piece at the top right of Chrome, pin <b className="text-ink">Level Up</b>, then click its icon. The panel opens beside any page.</p>
      <button type="button" className="btn-main mt-3" onClick={() => window.close()}>Close this tab</button>
    </div>
  );

  return (
    <Tabs.Root value={tab} onValueChange={(v) => { setTab(v); setSettings(false); }} className={`${shell} relative`}>
      <Theme />
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
        <span className="text-sm font-extrabold">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</span>
        {running && tab !== "focus" && (
          <button type="button" className="ml-auto rounded-full bg-ember px-3 py-1 text-sm font-extrabold text-ember-ink" onClick={() => { setSettings(false); setTab("focus"); }} aria-label="Go to the running sprint">{clock(sprint!.endsAt - now)}</button>
        )}
        <button type="button" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-muted hover:text-ink" aria-label="Settings" aria-pressed={settings} onClick={() => setSettings(!settings)}><IconSettings size={20} stroke={STROKE} /></button>
      </header>
      <div ref={main} className="min-h-0 flex-1 overflow-y-auto px-5 pb-[104px]">
        {settings ? <Settings onBack={() => setSettings(false)} /> : (
          <>
            <Tabs.Content value="today" className="outline-none"><Today onFocus={() => setTab("focus")} onSettings={() => setSettings(true)} /></Tabs.Content>
            <Tabs.Content value="save" className="outline-none"><Save draft={draft} setDraft={setDraft} /></Tabs.Content>
            <Tabs.Content value="focus" className="h-full outline-none"><Focus /></Tabs.Content>
          </>
        )}
      </div>
      <Tabs.List aria-label="Sections" className="absolute inset-x-4 bottom-3.5 grid h-16 grid-cols-3 rounded-full border border-line bg-raised/95 shadow-[inset_0_1px_0_rgba(255,255,255,.07),0_8px_24px_rgba(0,0,0,.25)] backdrop-blur-xl">
        {TABS.map(([v, label, Icon]) => (
          <Tabs.Trigger key={v} value={v} onClick={() => setSettings(false)} className="flex flex-col items-center justify-center gap-0.5 rounded-full text-xs font-bold text-muted transition-colors hover:text-ink data-[state=active]:text-ink">
            <Icon size={21} stroke={2} className={tab === v && !settings ? "text-ember-text" : ""} />{label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}
