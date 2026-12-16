import { type Task } from "./notion";
import { get, set, today } from "./store";

export const LENGTHS = { focus: [25, 45, 15], break: [5, 15] } as const;
export const SUGGESTED = ["youtube.com", "x.com", "instagram.com", "reddit.com", "tiktok.com", "facebook.com"];

/** "https://www.YouTube.com/watch" -> "youtube.com". Empty when it isn't a website. */
export function cleanSite(input: string): string {
  const raw = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#:]/)[0].replace(/^(www|m)\./, "");
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(raw) ? raw : "";
}
export const originFor = (site: string) => `*://*.${site}/*`;
export function isBlocked(url: string, sites: string[]): boolean {
  let host = "";
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return false; host = u.hostname.toLowerCase(); } catch { return false; }
  return sites.some((s) => host === s || host.endsWith(`.${s}`));
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export async function startSprint(mode: "focus" | "break", minutes: number, task: Task | null) {
  const now = Date.now();
  await set({ sprint: { mode, startedAt: now, endsAt: now + minutes * 60_000, task } });
}
export async function addMinutes(minutes: number) {
  const s = await get("sprint");
  if (s) await set({ sprint: { ...s, endsAt: Math.max(s.endsAt, Date.now()) + minutes * 60_000 } });
}
export const endSprint = () => set({ sprint: null });

export async function countSession() {
  const s = await get("sessions");
  const day = today();
  await set({ sessions: { day, count: s.day === day ? s.count + 1 : 1 } });
}
