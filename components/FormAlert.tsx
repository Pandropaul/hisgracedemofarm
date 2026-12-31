"use client";
import { useEffect, useState } from "react";
/** When a form is refused, names every box that is missing or wrong, in a red banner at the top. */
export default function FormAlert() {
  const [bad, setBad] = useState<string[]>([]);
  useEffect(() => {
    let form: HTMLFormElement | null = null, found: HTMLElement[] = [], timer = 0;
    const show = () => { const names = (l: HTMLElement[]) => [...new Set(l.map(e => (e.closest<HTMLElement>("[data-label]")?.dataset.label ?? e.getAttribute("aria-label") ?? "a field").replace(/ \*$/, "")))];
      const first = found[0]; setBad(names(found)); first?.scrollIntoView({ block: "center", behavior: "smooth" }); found = []; };
    const invalid = (e: Event) => { const c = e.target as HTMLInputElement; e.preventDefault(); form = c.form; found.push(c); clearTimeout(timer); timer = window.setTimeout(show, 0); };
    // keeps the list true while the person fixes things, and goes when all is right
    const tick = setInterval(() => { if (!form) return; if (!form.isConnected || !form.matches(":invalid")) { form = null; setBad([]); return; }
      setBad(old => { const now = [...form!.querySelectorAll<HTMLElement>("input:invalid,select:invalid,textarea:invalid")].map(e => (e.closest<HTMLElement>("[data-label]")?.dataset.label ?? e.getAttribute("aria-label") ?? "a field").replace(/ \*$/, "")); return now.join() === old.join() ? old : [...new Set(now)]; }); }, 400);
    document.addEventListener("invalid", invalid, true);
    return () => { document.removeEventListener("invalid", invalid, true); clearInterval(tick); clearTimeout(timer); };
  }, []);
  if (!bad.length) return null;
  return <div role="alert" id="form-alert" className="pointer-events-none fixed inset-x-3 top-3 z-[60] mx-auto max-w-3xl rounded-2xl bg-red-600 px-5 py-3 text-white shadow-2xl print:hidden"><span aria-hidden="true" className="mr-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white align-middle text-base font-black text-red-600">!</span><b>Not saved. {bad.length === 1 ? "1 field needs" : `${bad.length} fields need`} attention:</b> {bad.join(", ")}</div>;
}
