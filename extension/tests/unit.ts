import assert from "node:assert/strict";
import { clipToPage, inLife, readTask, shorten, sortTasks, unquote, type Clip, type Task } from "../src/lib/notion";
import { cleanSite, clock, isBlocked } from "../src/lib/sprint";

let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("ok ", name); };
const clip = (c: Partial<Clip>): Clip => ({ id: "x", at: 0, kind: "quote", text: "t", ...c });
const props = (c: Partial<Clip>) => clipToPage(clip(c)).properties as any;

test("quote: marks stripped, author and star set, source in the body", () => {
  const page: any = clipToPage(clip({ text: "“Stay hard.”", author: "D. Goggins", favorite: true, pageUrl: "https://a.com/x", pageTitle: "A" }));
  assert.equal(page.properties.Quote.title[0].text.content, "Stay hard.");
  assert.equal(page.properties["⭐ Favorite"].checkbox, true);
  assert.equal(page.children[0].paragraph.rich_text[1].text.link.url, "https://a.com/x");
});
test("unquote leaves quotes inside the text alone", () => { assert.equal(unquote('He said "go" and left'), 'He said "go" and left'); assert.equal(unquote("'tis"), "'tis"); });
test("principle keeps its source link in the Source column", () => assert.equal(props({ kind: "principle", pageUrl: "https://a.com", pageTitle: "A" }).Source.rich_text[0].text.link.url, "https://a.com"));
test("lesson fills book, author and how I'll apply it", () => { const p = props({ kind: "lesson", book: "B", author: "A", note: "N" }); assert.deepEqual([p.Book, p.Author, p["How I'll apply it"]].map((x) => x.rich_text[0].text.content), ["B", "A", "N"]); });
test("task lanes and personal or work", () => {
  assert.equal(props({ kind: "today" }).Lane.select.name, "Today");
  assert.equal(props({ kind: "dump", life: "work" }).Lane.select.name, "Brain dump");
  assert.equal(props({ kind: "dump", life: "work" }).Life.select.name, "💼 Business");
});
test("long tasks: short title, full text in the page", () => {
  const text = "word ".repeat(120).trim();
  const page: any = clipToPage(clip({ kind: "today", text }));
  assert.ok(page.properties.Task.title[0].text.content.length <= 200);
  assert.equal(page.children[0].paragraph.rich_text[0].text.content, text);
  assert.equal(shorten("short"), "short");
});
test("very long quotes are split under Notion's 2000 limit, nothing lost", () => {
  const text = "🔥a".repeat(2600);
  const parts = props({ text }).Quote.title.map((t: any) => t.text.content);
  assert.ok(parts.every((p: string) => p.length <= 2000)); assert.equal(parts.join(""), text);
});
test("links that aren't websites are never saved", () => { assert.equal(props({ kind: "today", pageUrl: "file:///secret.pdf" }).Link, undefined); assert.equal(clipToPage(clip({ pageUrl: "chrome://settings" })).children, undefined); });

const task = (t: Partial<Task>): Task => ({ id: t.title ?? "", url: "", title: "", step: "", lane: "Today", priority: "", life: "🏠 Personal", business: "", due: null, link: null, ...t });
test("order: Now, then priority, then due date", () => {
  const out = sortTasks([task({ title: "d" }), task({ title: "c", priority: "🟠 High", due: "2026-12-20" }), task({ title: "b", priority: "🟠 High", due: "2026-12-01" }), task({ title: "a", lane: "Now" })]);
  assert.deepEqual(out.map((t) => t.title), ["a", "b", "c", "d"]);
});
test("personal, work, all", () => { const w = task({ life: "💼 Business" }), none = task({ life: "" }); assert.deepEqual([inLife(w, "personal"), inLife(w, "work"), inLife(w, "all"), inLife(none, "personal")], [false, true, true, true]); });
test("a card with empty columns still reads", () => assert.equal(readTask({ id: "1", url: "u", properties: {} }).title, "Untitled task"));
test("site names are cleaned", () => { assert.equal(cleanSite("https://www.YouTube.com/watch?v=1"), "youtube.com"); assert.equal(cleanSite("m.facebook.com"), "facebook.com"); assert.equal(cleanSite("hello there"), ""); assert.equal(cleanSite("localhost"), ""); });
test("blocking matches the site and its subdomains only", () => { assert.ok(isBlocked("https://m.youtube.com/a", ["youtube.com"])); assert.ok(!isBlocked("https://notyoutube.com", ["youtube.com"])); assert.ok(!isBlocked("https://netflix.com", ["x.com"])); assert.ok(!isBlocked("chrome://x.com", ["x.com"])); });
test("clock", () => { assert.equal(clock(1_500_000), "25:00"); assert.equal(clock(61_000), "01:01"); assert.equal(clock(-5), "00:00"); });
console.log(`\n${n} checks passed`);
