"use client";
import { useEffect, useRef, useState } from "react";
import { idleFor, touch } from "@/lib/session";
import { btn, ghost } from "./ui";
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"];
/** Signs out after a time without use. Counts all tabs together, and time while the device was asleep. */
export default function Idle({ minutes, onTimeout }: { minutes: number; onTimeout: () => void }) {
  const [left, setLeft] = useState<number | null>(null), out = useRef(onTimeout), done = useRef(false), warned = useRef(false); out.current = onTimeout;
  useEffect(() => {
    const limit = minutes * 60000; let last = 0; done.current = false;
    const check = () => {
      if (done.current) return true;
      const rest = limit - idleFor();
      if (rest <= 0) { done.current = true; out.current(); return true; }
      warned.current = rest <= 60000; setLeft(rest <= 60000 ? Math.ceil(rest / 1000) : null); return false;
    };
    // checks first, so waking a sleeping computer cannot bring back an expired session
    const used = () => { if (check() || warned.current || Date.now() - last < 2000) return; last = Date.now(); touch(); };
    if (!idleFor()) touch(); check();
    const t = setInterval(check, 1000), seen = () => { if (!document.hidden) check(); };
    EVENTS.forEach(e => addEventListener(e, used, { passive: true, capture: true })); document.addEventListener("visibilitychange", seen);
    return () => { clearInterval(t); EVENTS.forEach(e => removeEventListener(e, used, { capture: true })); document.removeEventListener("visibilitychange", seen); };
  }, [minutes]);
  if (left == null) return null;
  return <div role="alertdialog" aria-modal="true" aria-label="Are you still there?" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"><div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl"><h3 className="text-xl font-bold text-green-900">Are you still there?</h3><p className="my-3">You will be signed out in <b className="tabular-nums">{left}</b> seconds. Anything not saved will be lost.</p><div className="flex justify-center gap-2"><button autoFocus className={btn} onClick={() => { warned.current = false; touch(); setLeft(null); }}>Keep working</button><button className={ghost} onClick={() => { done.current = true; out.current(); }}>Sign out now</button></div></div></div>;
}
