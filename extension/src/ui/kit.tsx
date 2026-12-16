import { useEffect, type ReactNode } from "react";
import { IconCheck } from "@tabler/icons-react";
import { Toaster } from "sonner";
import { useStore } from "../lib/store";

export const STROKE = 1.75;

/** A row of choices where exactly one is on. */
export function Choice<T extends string | number>({ label, value, options, onChange, className = "" }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string;
}) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = (i + step + options.length) % options.length;
    onChange(options[next].value);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={move} className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} className="chip" onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Ring({ done }: { done: boolean }) {
  return (
    <span className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border-2 ${done ? "border-ember bg-ember text-ember-ink" : "border-muted text-transparent group-hover:border-ember-text"}`}>
      <IconCheck size={15} stroke={3} />
    </span>
  );
}

export const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="py-8"><h2 className="title text-hero">{title}</h2><div className="mt-2 text-sm text-muted">{children}</div></div>
);

/** Applies the chosen theme and renders toasts in matching colors. */
export function Theme() {
  const theme = useStore("theme");
  useEffect(() => {
    if (!theme) return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const apply = () => { document.documentElement.dataset.theme = theme === "auto" ? (mq.matches ? "light" : "dark") : theme; };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  return (
    <Toaster visibleToasts={1} position="bottom-center" offset={92} mobileOffset={92} toastOptions={{ unstyled: true, classNames: {
      toast: "flex w-full items-center gap-3 rounded-[24px] bg-ink px-5 py-3 text-sm font-bold text-bg shadow-xl",
      content: "min-w-0 flex-1", description: "font-medium opacity-80",
      actionButton: "shrink-0 rounded-full px-3 py-1.5 font-extrabold underline underline-offset-4",
    } }} />
  );
}
