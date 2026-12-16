import "@fontsource-variable/montserrat";
import "../styles.css";
import { createRoot } from "react-dom/client";
import { useStore } from "../lib/store";
import { endSprint } from "../lib/sprint";
import { Theme } from "../ui/kit";
import { Hourglass, useNow } from "./Focus";

// What a blocked site shows during a sprint. The address he wanted is kept after the #.
const target = location.href.slice(location.href.indexOf("#") + 1);
const safe = /^https?:\/\//i.test(target) ? target : "";
const host = (() => { try { return new URL(safe).hostname.replace(/^www\./, ""); } catch { return "this site"; } })();

function Blocked() {
  const sprint = useStore("sprint");
  const now = useNow(true);
  if (sprint === undefined) return <Theme />;
  const on = sprint?.mode === "focus" && sprint.endsAt > now;
  const go = () => { if (safe) location.replace(safe); else history.back(); };
  return (
    <main className="mx-auto flex h-full max-w-[560px] flex-col justify-center gap-5 p-6">
      <Theme />
      {on ? (
        <>
          <Hourglass sprint={sprint} className="h-[min(56vh,440px)]" />
          <p className="m-0 text-muted"><b className="text-ink">{host}</b> opens again when the sprint ends.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-main flex-1" onClick={() => history.length > 1 ? history.back() : window.close()}>Back to work</button>
            <button type="button" className="btn-line" onClick={() => void endSprint().then(() => setTimeout(go, 250))}>End sprint and open it</button>
          </div>
        </>
      ) : (
        <>
          <h1 className="title text-[44px] leading-none">Sprint's over</h1>
          <p className="m-0 text-muted">{host} is open again, if you still want it.</p>
          <button type="button" className="btn-main" onClick={go}>Open {host}</button>
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Blocked />);
