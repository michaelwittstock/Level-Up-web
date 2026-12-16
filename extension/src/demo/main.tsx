import "./shim";
import "@fontsource-variable/montserrat";
import "../styles.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { type Kind, KINDS } from "../lib/notion";
import { newClip, save } from "../lib/store";
import { App } from "../panel/App";

// The real panel beside a made-up page, so the right-click save can be tried too.
function Demo() {
  const [menu, setMenu] = useState<{ x: number; y: number; text: string } | null>(null);
  const open = (e: React.MouseEvent) => {
    const text = String(getSelection() ?? "").trim();
    if (!text) return;
    e.preventDefault();
    setMenu({ x: Math.min(e.clientX, innerWidth - 220), y: Math.min(e.clientY, innerHeight - 250), text });
  };
  return (
    <div className="flex h-full" onClick={() => setMenu(null)}>
      <article onContextMenu={open} className="hidden min-w-0 flex-1 overflow-y-auto bg-white px-[7%] py-12 text-[#1c1c1f] min-[860px]:block" style={{ fontFamily: "Georgia, serif" }}>
        <div className="mx-auto max-w-[560px] text-[19px] font-normal leading-[1.65] [&>p]:mb-5">
          <p className="font-sans text-sm font-bold text-[#5b5b63]">Preview with made-up tasks. Nothing here touches your Notion.</p>
          <h1 className="mb-4 mt-5 text-[38px] font-normal leading-[1.15]">Why small promises matter more than big plans</h1>
          <p>Try it: highlight any sentence, then right-click it.</p>
          <p>Most plans fail quietly. Nobody decides to quit; the plan just gets heavier every day it isn't touched, until looking at it feels worse than ignoring it.</p>
          <p>A small promise works the other way. You make your bed because you said you would, and for the rest of the morning you are someone who does what they say.</p>
          <p>Keep the promise small enough that a bad day can't break it. The size of the promise is not the point. Keeping it is.</p>
        </div>
      </article>
      {menu && (
        <div role="menu" className="fixed z-50 w-[210px] rounded-xl border border-black/10 bg-white p-1.5 font-sans text-sm font-semibold text-[#1c1c1f] shadow-2xl" style={{ left: menu.x, top: menu.y }}>
          <p className="m-0 px-3 py-1.5 text-xs font-bold text-[#5b5b63]">Save to Level Up</p>
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <button key={k} role="menuitem" type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#e05e3d]" onClick={() => void save(newClip({ kind: k, text: menu.text, pageTitle: "Why small promises matter more than big plans", pageUrl: "https://example.com/small-promises" })).then((r) => toast(r.message))}>{KINDS[k].label}</button>
          ))}
        </div>
      )}
      <aside className="h-full w-full shrink-0 border-l border-line bg-bg min-[860px]:w-[390px]" style={{ transform: "translateZ(0)" }}><App /></aside>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
