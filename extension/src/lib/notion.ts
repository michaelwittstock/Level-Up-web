// Everything that talks to Notion. Column names must match Notion exactly, emoji included.

export type Kind = "quote" | "principle" | "lesson" | "today" | "dump";
export type Life = "personal" | "work" | "all";

export interface Clip {
  id: string;
  kind: Kind;
  text: string;
  /** Who said it (quote) or the book's author (lesson). */
  author?: string;
  /** Lessons only. */
  book?: string;
  /** "What it means to me" (principle) or "How I'll apply it" (lesson). */
  note?: string;
  /** Quotes only: stars it, so it can show on the Level Up dashboard. */
  favorite?: boolean;
  life?: "personal" | "work";
  pageTitle?: string;
  pageUrl?: string;
  at: number;
}

export interface Task {
  id: string;
  url: string;
  title: string;
  step: string;
  lane: string;
  priority: string;
  life: string;
  business: string;
  due: string | null;
  link: string | null;
}

const DB = {
  tasks: "a8731f8a82504988bc6a10a77493557c",
  quotes: "e1147eed857b48d0a2a7be03bfd2668a",
  principles: "281f3c0830844e81890d8065764964dc",
  lessons: "b60e84bd41864b218cbef3cee9a28467",
} as const;
type DbKey = keyof typeof DB;

export const KINDS: Record<Kind, { label: string; saved: string; db: DbKey; noun: string }> = {
  quote: { label: "Quote", saved: "Saved to Quotes", db: "quotes", noun: "quote" },
  principle: { label: "Principle", saved: "Saved to Principles", db: "principles", noun: "principle" },
  lesson: { label: "Lesson", saved: "Saved to Book Lessons", db: "lessons", noun: "lesson" },
  today: { label: "Task for today", saved: "Added to Today", db: "tasks", noun: "task" },
  dump: { label: "Brain dump", saved: "Added to Brain dump", db: "tasks", noun: "thought" },
};
export const DATABASES: { key: DbKey; name: string; url: string }[] = [
  { key: "tasks", name: "Tasks", url: `https://app.notion.com/p/${DB.tasks}` },
  { key: "quotes", name: "Quotes", url: `https://app.notion.com/p/${DB.quotes}` },
  { key: "principles", name: "Principles", url: `https://app.notion.com/p/${DB.principles}` },
  { key: "lessons", name: "Book Lessons", url: `https://app.notion.com/p/${DB.lessons}` },
];

/** retry = worth trying again later (offline, Notion down or busy). */
export class NotionError extends Error {
  constructor(message: string, readonly code: string, readonly retry: boolean) { super(message); }
}

async function call(token: string, method: string, path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`https://api.notion.com/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new NotionError("Can't reach Notion. Check your internet connection.", "offline", true);
  }
  const json = await res.json().catch(() => ({}));
  if (res.ok) return json;
  const code = String(json.code ?? res.status);
  if (res.status === 401) throw new NotionError("Notion didn't accept the token. Open Settings and paste it again.", "unauthorized", false);
  if (res.status === 404) throw new NotionError("The Level Up App connection can't open this Notion list yet. Open Settings to fix it.", "not_connected", false);
  if (res.status === 429 || res.status >= 500) throw new NotionError("Notion is busy right now.", code, true);
  throw new NotionError(`Notion refused this: ${json.message ?? res.status}`, code, false);
}

/* ---------- writing ---------- */

const LIMIT = 2000; // Notion's cap for one piece of text
const rich = (s: string) => {
  const chars = Array.from(s);
  const out: { text: { content: string } }[] = [];
  for (let i = 0; i < chars.length && out.length < 50; i += LIMIT / 2) out.push({ text: { content: chars.slice(i, i + LIMIT / 2).join("") } });
  return out;
};
const isWeb = (u?: string): u is string => !!u && /^https?:\/\//i.test(u) && u.length <= LIMIT;

/** Short, readable title. The full text goes in the page body when it's cut. */
export function shorten(text: string, max = 200): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}

/** Drops the quotation marks people pick up when they highlight a quote. */
export const unquote = (t: string) => t.trim().replace(/^["“”'‘«]\s*(.+?)\s*["“”'’»]$/s, "$1");

export function clipToPage(clip: Clip) {
  const text = clip.text.trim();
  const props: Record<string, unknown> = {};
  const source = clip.pageTitle || (isWeb(clip.pageUrl) ? new URL(clip.pageUrl).hostname.replace(/^www\./, "") : "");
  const sourceText = isWeb(clip.pageUrl) ? [{ text: { content: shorten(source, 180) || clip.pageUrl, link: { url: clip.pageUrl } } }] : rich(source);
  let full = "";

  if (clip.kind === "quote") {
    props["Quote"] = { title: rich(unquote(text)) };
    if (clip.author) props["Author"] = { rich_text: rich(clip.author) };
    if (clip.favorite) props["⭐ Favorite"] = { checkbox: true };
  } else if (clip.kind === "principle") {
    props["Principle"] = { title: rich(text) };
    if (clip.note) props["What it means to me"] = { rich_text: rich(clip.note) };
    if (source) props["Source"] = { rich_text: sourceText };
  } else if (clip.kind === "lesson") {
    props["Lesson"] = { title: rich(text) };
    if (clip.book) props["Book"] = { rich_text: rich(clip.book) };
    if (clip.author) props["Author"] = { rich_text: rich(clip.author) };
    if (clip.note) props["How I'll apply it"] = { rich_text: rich(clip.note) };
  } else {
    const title = shorten(text);
    if (title !== text.replace(/\s+/g, " ")) full = text;
    props["Task"] = { title: rich(title) };
    props["Lane"] = { select: { name: clip.kind === "today" ? "Today" : "Brain dump" } };
    props["Life"] = { select: { name: clip.life === "work" ? "💼 Business" : "🏠 Personal" } };
    props["Captured"] = { select: { name: "⌨️ Typed" } };
    if (isWeb(clip.pageUrl)) props["Link"] = { url: clip.pageUrl };
  }

  const p = (rich_text: unknown) => ({ object: "block", type: "paragraph", paragraph: { rich_text } });
  const children: unknown[] = [];
  if (full) children.push(p(rich(full)));
  // Quotes, lessons and tasks have no Source column, so the page itself keeps it.
  if (clip.kind !== "principle" && isWeb(clip.pageUrl)) children.push(p([{ text: { content: "Saved from " } }, ...sourceText]));
  return { parent: { database_id: DB[KINDS[clip.kind].db] }, properties: props, ...(children.length ? { children } : {}) };
}

export async function saveClip(token: string, clip: Clip): Promise<{ id: string; url: string }> {
  const page = await call(token, "POST", "pages", clipToPage(clip));
  return { id: page.id, url: page.url };
}
export const trashPage = (token: string, id: string) => call(token, "PATCH", `pages/${id}`, { archived: true });

/* ---------- tasks ---------- */

const plain = (a: any[] | undefined) => (a ?? []).map((t) => t.plain_text ?? "").join("");
export function readTask(page: any): Task {
  const p = page.properties ?? {};
  return {
    id: page.id, url: page.url,
    title: plain(p["Task"]?.title) || "Untitled task",
    step: plain(p["Next action"]?.rich_text),
    lane: p["Lane"]?.select?.name ?? "",
    priority: p["Priority"]?.select?.name ?? "",
    life: p["Life"]?.select?.name ?? "",
    business: p["Business"]?.select?.name ?? "",
    due: p["Due"]?.date?.start ?? null,
    link: p["Link"]?.url ?? null,
  };
}

const rankOf = (t: Task) => (t.lane === "Now" ? 0 : 10) + (/Urgent/.test(t.priority) ? 0 : /High/.test(t.priority) ? 1 : /Medium/.test(t.priority) ? 2 : 3);
/** Now before Today, then priority, then the earliest due date. */
export const sortTasks = (tasks: Task[]) =>
  [...tasks].sort((a, b) => rankOf(a) - rankOf(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.title.localeCompare(b.title));

export const inLife = (t: Task, life: Life) =>
  life === "all" || (life === "work" ? /Business/.test(t.life) : !/Business/.test(t.life));

export async function openTasks(token: string): Promise<Task[]> {
  const out: Task[] = [];
  let cursor: string | undefined;
  do {
    const r = await call(token, "POST", `databases/${DB.tasks}/query`, {
      page_size: 100, start_cursor: cursor,
      filter: { and: [
        { property: "✅ Done", checkbox: { equals: false } },
        { or: ["Now", "Today"].map((equals) => ({ property: "Lane", select: { equals } })) },
      ] },
    });
    out.push(...r.results.map(readTask));
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor && out.length < 300);
  return sortTasks(out);
}

export const setDone = (token: string, task: Pick<Task, "id" | "lane">, done: boolean) =>
  call(token, "PATCH", `pages/${task.id}`, {
    properties: { "✅ Done": { checkbox: done }, Lane: { select: { name: done ? "Done" : task.lane || "Today" } } },
  });

/* ---------- setup check ---------- */

export async function checkDatabases(token: string): Promise<Record<string, boolean>> {
  const rows = await Promise.all(DATABASES.map(async ({ key }) => {
    try { await call(token, "GET", `databases/${DB[key]}`); return [key, true] as const; }
    catch (e) { if (e instanceof NotionError && e.code === "not_connected") return [key, false] as const; throw e; }
  }));
  return Object.fromEntries(rows);
}
