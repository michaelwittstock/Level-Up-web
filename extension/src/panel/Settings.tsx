import { useCallback, useEffect, useState } from "react";
import { IconAlertCircle, IconArrowLeft, IconCircleCheck, IconExternalLink } from "@tabler/icons-react";
import { toast } from "sonner";
import { DATABASES, checkDatabases } from "../lib/notion";
import { set, useStore } from "../lib/store";
import { Choice, STROKE } from "../ui/kit";

const CONNECTIONS = "https://app.notion.com/developers/connections";

/** Paste-the-token steps. Used on first run and in Settings. */
export function Connect({ onDone, again = false }: { onDone?: () => void; again?: boolean }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const token = value.trim();
    if (!/^(ntn_|secret_)\w{20,}$/.test(token)) return setError("That isn't a Notion token. It starts with ntn_ or secret_. Copy it again in step 2.");
    setBusy(true); setError("");
    try {
      await checkDatabases(token);
      await set({ token });
      setValue("");
      onDone?.();
    } catch (err) { setError((err instanceof Error ? err.message : String(err)).replace("Open Settings and paste it again.", "Copy it again in step 2.")); }
    finally { setBusy(false); }
  }
  const step = "flex gap-3.5 border-b border-line py-4 last:border-0";
  const n = "title w-5 shrink-0 text-lg text-ember-text";
  return (
    <ol className="m-0 list-none p-0">
      <li className={step}><span className={n}>1</span><div className="min-w-0 flex-1"><b>Open your Notion connections</b><br /><a className="btn-line mt-3 w-full" href={CONNECTIONS} target="_blank" rel="noreferrer">Open Notion<IconExternalLink size={17} stroke={STROKE} /></a></div></li>
      <li className={step}><span className={n}>2</span><div><b>Copy the token</b><p className="m-0 mt-1 text-sm text-muted">Click <b className="text-ink">Level Up App</b>, open the <b className="text-ink">Configuration</b> tab, press <b className="text-ink">Show</b> next to the token, then copy it.</p></div></li>
      <li className={step}><span className={n}>3</span>
        <form className="min-w-0 flex-1" onSubmit={submit}>
          <label htmlFor="token" className="font-bold">Paste it here</label>
          <input id="token" type="password" className="field mt-3" placeholder="ntn_…" autoComplete="off" spellCheck={false} value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} aria-invalid={!!error} aria-describedby="token-help" />
          <p id="token-help" role={error ? "alert" : undefined} className={`mb-0 mt-2 text-sm ${error ? "font-bold text-ember-text" : "text-muted"}`}>{error || "It stays in this Chrome and is only sent to Notion."}</p>
          <button className="btn-main mt-3 w-full" disabled={busy || !value.trim()}>{busy ? "Checking" : again ? "Replace token" : "Connect"}</button>
        </form>
      </li>
    </ol>
  );
}

export function Settings({ onBack }: { onBack: () => void }) {
  const token = useStore("token");
  const theme = useStore("theme");
  const [ok, setOk] = useState<Record<string, boolean> | null>(null);
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const check = useCallback(async () => {
    if (!token) return;
    setOk(null); setError("");
    try { setOk(await checkDatabases(token)); } catch (e) { setError(e instanceof Error ? e.message.replace(" Open Settings and paste it again.", " Replace it below.") : String(e)); }
  }, [token]);
  useEffect(() => { void check(); }, [check]);
  const missing = ok && DATABASES.filter((d) => !ok[d.key]);

  return (
    <>
      <button type="button" className="btn-text -ml-1" onClick={onBack}><IconArrowLeft size={18} stroke={STROKE} />Back</button>
      <h1 className="title mt-1 text-hero">Settings</h1>

      <section className="mt-6">
        <h2 className="m-0 text-sm font-extrabold">Notion lists</h2>
        <ul className="m-0 mt-1 list-none p-0" aria-busy={!ok && !error}>
          {DATABASES.map((d) => (
            <li key={d.key} className="flex min-h-[46px] items-center justify-between gap-3 border-b border-line last:border-0">
              <a className="font-semibold hover:underline" href={d.url} target="_blank" rel="noreferrer">{d.name}</a>
              <span className={`flex items-center gap-1.5 text-sm font-bold ${ok && !ok[d.key] ? "text-ember-text" : "text-muted"}`}>
                {ok ? ok[d.key] ? <><IconCircleCheck size={17} stroke={STROKE} />Connected</> : <><IconAlertCircle size={17} stroke={STROKE} />Not connected</> : error ? "Not checked" : "Checking"}
              </span>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="m-0 mt-2 text-sm font-bold text-ember-text">{error}</p>}
        {!!missing?.length && (
          <div className="mt-3 text-sm">
            <b>To connect {missing.map((m) => m.name).join(" and ")}:</b>
            <ol className="mb-0 mt-1 list-decimal space-y-1 pl-5 text-muted">
              <li>Click its name above to open it in Notion.</li>
              <li>Click <b className="text-ink">•••</b> at the top right, then <b className="text-ink">Connections</b>.</li>
              <li>Choose <b className="text-ink">Level Up App</b> and confirm.</li>
            </ol>
          </div>
        )}
        <div className="mt-1 flex gap-5">
          <button type="button" className="btn-text" onClick={() => void check()}>Check again</button>
          <button type="button" className="btn-text" aria-expanded={replace} onClick={() => setReplace(!replace)}>Replace token</button>
          <button type="button" className="btn-text" onClick={() => void set({ token: "", tasks: null }).then(onBack)}>Disconnect</button>
        </div>
        {replace && <Connect again onDone={() => { setReplace(false); toast("Token replaced"); }} />}
      </section>

      <section className="mt-6 border-t border-line pt-5">
        <h2 className="m-0 mb-3 text-sm font-extrabold">Look</h2>
        {theme && <Choice label="Look" value={theme} onChange={(t) => void set({ theme: t })} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }, { value: "auto", label: "Match my Mac" }]} />}
      </section>

      <section className="mt-6 border-t border-line pt-5 text-sm">
        <h2 className="m-0 text-sm font-extrabold">Shortcuts</h2>
        <ul className="m-0 mt-2 list-none space-y-2 p-0 text-muted">
          <li><b className="text-ink">Right-click</b> highlighted text to save it without opening this panel.</li>
          <li>Type <b className="text-ink">lu</b>, a space, then a task in the address bar. Start with <b className="text-ink">?</b> to brain dump.</li>
        </ul>
        <button type="button" className="btn-text mt-1" onClick={() => void chrome.tabs.create({ url: "chrome://extensions/shortcuts" })}>Change the keyboard shortcut</button>
      </section>
      <p className="mt-6 text-xs text-muted">Level Up {chrome.runtime.getManifest().version}</p>
    </>
  );
}
