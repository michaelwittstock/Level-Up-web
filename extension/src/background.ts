import { type Clip, type Kind, KINDS, setDone } from "./lib/notion";
import { flush, get, newClip, save, set } from "./lib/store";
import { countSession, isBlocked, startSprint } from "./lib/sprint";

/* ---------- menus ---------- */

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    const add = (o: chrome.contextMenus.CreateProperties) => chrome.contextMenus.create(o, () => void chrome.runtime.lastError);
    add({ id: "lu", title: "Save to Level Up", contexts: ["selection"] });
    (Object.keys(KINDS) as Kind[]).forEach((k) => add({ id: `sel:${k}`, parentId: "lu", title: KINDS[k].label, contexts: ["selection"] }));
    add({ id: "lu-page", title: "Add this page to Level Up", contexts: ["page"] });
    add({ id: "page:today", parentId: "lu-page", title: "Task for today", contexts: ["page"] });
    add({ id: "page:dump", parentId: "lu-page", title: "Brain dump", contexts: ["page"] });
  });
  if (reason === "install") void chrome.tabs.create({ url: chrome.runtime.getURL("sidepanel.html?welcome") });
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
// Only the extension's own pages may read storage (it holds the Notion token).
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => undefined);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const [from, kind] = String(info.menuItemId).split(":") as [string, Kind];
  if (!KINDS[kind]) return;
  const text = from === "sel" ? info.selectionText ?? "" : tab?.title ?? "";
  void saveFromPage({ kind, text, pageTitle: tab?.title, pageUrl: info.pageUrl ?? tab?.url }, tab?.id, from === "sel");
});

async function saveFromPage(c: Omit<Clip, "id" | "at">, tabId?: number, selection = false) {
  // The menu flattens line breaks; read the real selection when the page allows it.
  if (selection && tabId != null) c.text = (await selectedText(tabId)) || c.text;
  if (!c.text.trim()) return;
  try {
    const r = await save(newClip(c));
    await say(tabId, r.message, r.state === "saved");
  } catch (e) {
    await say(tabId, e instanceof Error ? e.message : "Couldn't save that.", false);
  }
}

async function selectedText(tabId: number): Promise<string> {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => String(getSelection() ?? "").trim() });
    return (r?.result as string) ?? "";
  } catch { return ""; }
}

/** A short confirmation on the page. Falls back to a notification where Chrome doesn't allow it (PDFs, the store). */
async function say(tabId: number | undefined, message: string, ok: boolean) {
  try {
    if (tabId == null) throw 0;
    await chrome.scripting.executeScript({ target: { tabId }, args: [message, ok], func: toast });
  } catch { notify("save", ok ? "Level Up" : "Level Up: check this", message); }
}
function toast(message: string, ok: boolean) {
  document.getElementById("level-up-toast")?.remove();
  const host = document.createElement("div");
  host.id = "level-up-toast";
  host.style.cssText = "all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647";
  const el = document.createElement("div");
  el.setAttribute("role", "status");
  el.textContent = message;
  el.style.cssText = `font:700 14px/1.35 system-ui,sans-serif;max-width:300px;padding:13px 18px;border-radius:24px;background:${ok ? "#e05e3d" : "#151517"};color:${ok ? "#0b0b0c" : "#ececee"};box-shadow:0 10px 30px rgba(0,0,0,.35)`;
  host.attachShadow({ mode: "closed" }).append(el);
  document.documentElement.append(host);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    el.animate([{ transform: "translateY(14px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.16,1,.3,1)" });
  setTimeout(() => host.remove(), ok ? 2400 : 6000);
}

const notify = (id: string, title: string, message: string, buttons?: { title: string }[], requireInteraction = false) =>
  chrome.notifications.create(id, { type: "basic", iconUrl: chrome.runtime.getURL("icons/128.png"), title, message, buttons, requireInteraction, priority: 2 }, () => void chrome.runtime.lastError);

/* ---------- shortcut: open the panel with the highlighted text ready ---------- */

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "save-selection" || tab?.id == null) return;
  const tabId = tab.id;
  chrome.sidePanel.open({ tabId }).catch(() => undefined); // must come first, straight from the key press
  void selectedText(tabId).then((text) => chrome.storage.session.set({ draft: { text, pageTitle: tab.title, pageUrl: tab.url, at: Date.now() } }));
});

/* ---------- address bar: "lu" + space + a thought ---------- */

chrome.omnibox.setDefaultSuggestion({ description: "Add to Today in Level Up. Start with ? for Brain dump." });
chrome.omnibox.onInputEntered.addListener((input) => {
  const dump = input.trim().startsWith("?");
  const text = input.trim().replace(/^\?\s*/, "");
  if (!text) return;
  save(newClip({ kind: dump ? "dump" : "today", text }))
    .then((r) => notify("save", r.message, text), (e) => notify("save", "Level Up: check this", String(e?.message ?? e)));
});

/* ---------- waiting saves ---------- */

const RETRY = "retry";
async function retrySaves() { await flush(); }

/* ---------- sprints ---------- */

const END = "sprint-end", TICK = "sprint-tick", RULE = 1;

async function badge() {
  const s = await get("sprint");
  const left = s ? Math.max(0, Math.ceil((s.endsAt - Date.now()) / 60_000)) : 0;
  await chrome.action.setBadgeBackgroundColor({ color: s?.mode === "break" ? "#5a5a61" : "#e05e3d" });
  await chrome.action.setBadgeTextColor?.({ color: s?.mode === "break" ? "#ffffff" : "#0b0b0c" });
  await chrome.action.setBadgeText({ text: left ? `${left}m` : "" });
}

const blockedUrl = (url: string) => `${chrome.runtime.getURL("blocked.html")}#${url}`;

/** Makes blocking, the badge and the alarms match what's stored. Safe to run any time. */
async function applySprint() {
  const s = await get("sprint");
  if (s && s.endsAt <= Date.now()) return finishSprint();
  await badge();
  if (s) {
    await chrome.alarms.create(END, { when: s.endsAt });
    await chrome.alarms.create(TICK, { periodInMinutes: 1 });
  } else await Promise.all([chrome.alarms.clear(END), chrome.alarms.clear(TICK)]);

  const sites = s?.mode === "focus" ? await get("blocked") : [];
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE],
    addRules: sites.length ? [{
      id: RULE, priority: 1,
      condition: { regexFilter: "^https?://.*", requestDomains: sites, resourceTypes: ["main_frame" as chrome.declarativeNetRequest.ResourceType] },
      action: { type: "redirect" as chrome.declarativeNetRequest.RuleActionType, redirect: { regexSubstitution: blockedUrl("\\0") } },
    }] : [],
  });
  if (sites.length) {
    const open = await chrome.tabs.query({ url: sites.map((d) => `*://*.${d}/*`) });
    await Promise.all(open.map((t) => t.id != null && t.url ? chrome.tabs.update(t.id, { url: blockedUrl(t.url) }).catch(() => undefined) : undefined));
  }
}

// Sites that change pages without loading (and old tabs coming back) slip past the rule above.
chrome.tabs.onUpdated.addListener(async (id, change) => {
  if (!change.url) return;
  const s = await get("sprint");
  if (s?.mode === "focus" && s.endsAt > Date.now() && isBlocked(change.url, await get("blocked"))) await chrome.tabs.update(id, { url: blockedUrl(change.url) }).catch(() => undefined);
});

let finishing = false;
async function finishSprint() {
  if (finishing) return;
  finishing = true;
  try {
    const s = await get("sprint");
    if (!s || s.endsAt > Date.now()) return;
    await chrome.storage.session.set({ finished: s });
    if (s.mode === "focus") await countSession();
    await set({ sprint: null });
    // Chrome was closed when it ended: count it, skip the late alarm.
    if (Date.now() - s.endsAt > 10 * 60_000) return;
    if (s.mode === "focus") notify("sprint", "Sprint done", s.task ? `${s.task.title}. Is it finished?` : "Nice work. Take a break.", [{ title: s.task ? "Mark it done" : "Go another 25" }, { title: "Take 5" }], true);
    else notify("break", "Break's over", s.task ? `Back to: ${s.task.title}` : "Ready for the next one?", [{ title: "Start 25" }], true);
  } finally { finishing = false; }
}

chrome.notifications.onButtonClicked.addListener(async (id, button) => {
  chrome.notifications.clear(id);
  const { finished } = await chrome.storage.session.get("finished") as { finished?: Awaited<ReturnType<typeof get<"sprint">>> };
  if (id === "break") return startSprint("focus", 25, finished?.task ?? null);
  if (id !== "sprint") return;
  if (button === 1) return startSprint("break", 5, finished?.task ?? null);
  if (!finished?.task) return startSprint("focus", 25, null);
  try {
    await setDone(await get("token"), finished.task, true);
    const cached = await get("tasks");
    if (cached) await set({ tasks: { ...cached, items: cached.items.filter((t) => t.id !== finished.task!.id) } });
    notify("save", "Done", finished.task.title);
  } catch (e) { notify("save", "Couldn't mark it done", e instanceof Error ? e.message : String(e)); }
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === END) void finishSprint();
  else if (a.name === TICK) void badge();
  else if (a.name === RETRY) void retrySaves();
});
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== "local") return;
  if (c.sprint || c.blocked) void applySprint();
  if (c.token?.newValue) void retrySaves();
});
async function wake() {
  await chrome.alarms.create(RETRY, { periodInMinutes: 5 });
  await applySprint();
  await retrySaves();
}
chrome.runtime.onStartup.addListener(() => void wake());
chrome.runtime.onInstalled.addListener(() => void wake());
