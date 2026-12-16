import { useEffect, useState } from "react";
import { type Clip, type Life, type Task, KINDS, NotionError, saveClip } from "./notion";

export interface Recent { id: string; url: string; kind: Clip["kind"]; text: string; at: number }
export interface Sprint { mode: "focus" | "break"; startedAt: number; endsAt: number; task: Task | null }
export interface Store {
  token: string;
  life: Life;
  theme: "dark" | "light" | "auto";
  /** Saves waiting for a connection. */
  outbox: Clip[];
  recent: Recent[];
  tasks: { items: Task[]; at: number } | null;
  sprint: Sprint | null;
  sessions: { day: string; count: number };
  blocked: string[];
}
export const DEFAULTS: Store = {
  token: "", life: "personal", theme: "dark", outbox: [], recent: [], tasks: null, sprint: null, sessions: { day: "", count: 0 }, blocked: [],
};

export async function get<K extends keyof Store>(key: K): Promise<Store[K]> {
  return ((await chrome.storage.local.get(key))[key] as Store[K] | undefined) ?? DEFAULTS[key];
}
export const set = (values: Partial<Store>) => chrome.storage.local.set(values);

/** Live view of one stored value. undefined until it has loaded. */
export function useStore<K extends keyof Store>(key: K): Store[K] | undefined {
  const [value, setValue] = useState<Store[K]>();
  useEffect(() => {
    let live = true;
    void get(key).then((v) => live && setValue(v));
    const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && key in c) setValue((c[key].newValue as Store[K]) ?? DEFAULTS[key]);
    };
    chrome.storage.onChanged.addListener(on);
    return () => { live = false; chrome.storage.onChanged.removeListener(on); };
  }, [key]);
  return value;
}

/** Local calendar day, not UTC, so the count resets at Michael's midnight. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const newClip = (c: Omit<Clip, "id" | "at">): Clip => ({ ...c, id: crypto.randomUUID(), at: Date.now() });

// One change to the outbox at a time, across the panel and the background worker.
const locked = <T,>(fn: () => Promise<T>): Promise<T> => navigator.locks.request("outbox", fn) as Promise<T>;

async function send(token: string, clip: Clip) {
  const page = await saveClip(token, clip);
  const recent = (await get("recent")).filter((r) => r.id !== page.id);
  await set({ recent: [{ ...page, kind: clip.kind, text: clip.text.slice(0, 140), at: Date.now() }, ...recent].slice(0, 8) });
  return page;
}

export type SaveResult = { state: "saved"; id: string; url: string; message: string } | { state: "waiting"; message: string };

/** Saves now, or keeps it and retries when Notion can't be reached. Throws only when retrying wouldn't help. */
export async function save(clip: Clip): Promise<SaveResult> {
  return locked(async () => {
    const token = await get("token");
    const wait = async (message: string): Promise<SaveResult> => {
      await set({ outbox: [...(await get("outbox")), clip] });
      return { state: "waiting", message };
    };
    if (!token) return wait("Kept here. Connect Notion to send it.");
    try {
      const page = await send(token, clip);
      return { state: "saved", ...page, message: KINDS[clip.kind].saved };
    } catch (e) {
      // Never lose what he saved: only a refusal of this exact text is thrown back.
      if (e instanceof NotionError && e.retry) return wait("No connection. Kept here, it sends itself later.");
      if (e instanceof NotionError && (e.code === "unauthorized" || e.code === "not_connected")) return wait("Kept here. Notion needs fixing in Settings.");
      throw e;
    }
  });
}

/** Sends everything waiting, oldest first. Returns how many went through. */
export async function flush(): Promise<{ sent: number; left: number; error: string | null }> {
  return locked(async () => {
    const token = await get("token");
    const queue = await get("outbox");
    if (!token || !queue.length) return { sent: 0, left: queue.length, error: null };
    let sent = 0;
    let error: string | null = null;
    const left: Clip[] = [];
    for (let i = 0; i < queue.length; i++) {
      try { await send(token, queue[i]); sent++; }
      catch (e) {
        error = e instanceof Error ? e.message : String(e);
        if (e instanceof NotionError && e.code !== "not_connected" && (e.retry || e.code === "unauthorized")) { left.push(...queue.slice(i)); break; }
        left.push(queue[i]);
      }
      // Written after every one, so closing Chrome halfway can't send a clip twice.
      await set({ outbox: [...left, ...queue.slice(i + 1)] });
    }
    await set({ outbox: left });
    return { sent, left: left.length, error };
  });
}
