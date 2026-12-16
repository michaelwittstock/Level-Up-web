// Preview only: stands in for Chrome and Notion with made-up data. Never part of the real extension.
type Any = any;
const listeners: ((c: Any, area: string) => void)[] = [];
const area = (name: string, data: Any) => ({
  get: async (k?: string | string[]) => { const keys = k == null ? Object.keys(data) : [k].flat(); return Object.fromEntries(keys.filter((x) => x in data).map((x) => [x, structuredClone(data[x])])); },
  set: async (v: Any) => { const c: Any = {}; for (const k in v) { c[k] = { oldValue: data[k], newValue: structuredClone(v[k]) }; data[k] = structuredClone(v[k]); } listeners.forEach((l) => l(c, name)); },
  remove: async (k: string) => { const c = { [k]: { oldValue: data[k] } }; delete data[k]; listeners.forEach((l) => l(c, name)); },
});
const store = { token: "ntn_preview_preview_preview" };
(globalThis as Any).chrome = {
  storage: { local: area("local", store), session: area("session", {}), onChanged: { addListener: (l: Any) => listeners.push(l), removeListener: (l: Any) => listeners.splice(listeners.indexOf(l), 1) } },
  commands: { getAll: async () => [{ name: "save-selection", shortcut: "⌥⇧S" }] },
  permissions: { request: async () => true, remove: async () => true },
  runtime: { getManifest: () => ({ version: "1.0.0 preview" }) },
  tabs: { create: () => undefined },
};
if (!navigator.locks) Object.defineProperty(navigator, "locks", { value: { request: (_: string, fn: () => unknown) => Promise.resolve(fn()) } });

const t = (s: string) => [{ plain_text: s }];
const pages: Any[] = [];
const seed = (title: string, lane: string, life: string, priority: string, step = "", due: string | null = null, biz: string | null = null) => pages.push({
  id: String(pages.length + 1), url: "https://app.notion.com/p/a8731f8a82504988bc6a10a77493557c",
  properties: { Task: { title: t(title) }, "Next action": { rich_text: step ? t(step) : [] }, Lane: { select: { name: lane } }, Life: { select: { name: life } }, Priority: { select: { name: priority } }, Business: { select: biz ? { name: biz } : null }, Due: { date: due ? { start: due } : null }, "✅ Done": { checkbox: false } },
});
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const P = "🏠 Personal", W = "💼 Business";
seed("Book the dentist cleaning", "Now", P, "🔴 Urgent", "Call the office and ask for the first morning slot.", day(-3));
seed("Return the running shoes", "Today", P, "🟠 High", "Print the label first."); seed("Meal prep for the week", "Today", P, "🟡 Medium"); seed("Back up the photo library", "Today", P, "🟡 Medium");
seed("Read 10 pages", "Today", P, "🟡 Medium"); seed("Plan Saturday's hike", "Today", P, "⚪ Low"); seed("Clean out the garage shelf", "Today", P, "⚪ Low"); seed("Order printer ink", "Today", P, "⚪ Low");
seed("Send the SEO proposal", "Now", W, "🔴 Urgent", "Open the draft and fill in pricing.", day(0), "Wittstock Digital"); seed("Call back two leads", "Today", W, "🟠 High", "", null, "Wittstock Digital");

const real = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: Any, init?: Any) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith("https://api.notion.com/v1/")) return real(input, init);
  await new Promise((r) => setTimeout(r, 250));
  const path = url.slice(26), body = JSON.parse(init?.body ?? "{}");
  const ok = (o: Any) => new Response(JSON.stringify(o), { status: 200 });
  if (path.endsWith("/query")) return ok({ results: pages.filter((p) => !p.archived && p.properties["✅ Done"]?.checkbox === false && ["Now", "Today"].includes(p.properties.Lane?.select?.name)), has_more: false });
  if (path.startsWith("databases/")) return ok({});
  for (const v of Object.values<Any>(body.properties ?? {})) for (const k of ["title", "rich_text"]) if (v[k]) v[k] = v[k].map((x: Any) => ({ ...x, plain_text: x.text.content }));
  let p = pages.find((x) => `pages/${x.id}` === path);
  if (!p) pages.push((p = { id: String(pages.length + 1), url: "https://app.notion.com/p/390fcb70586381878204cfabca02ad93", properties: { "✅ Done": { checkbox: false } } }));
  Object.assign(p.properties, body.properties); if ("archived" in body) p.archived = body.archived;
  return ok(p);
};
