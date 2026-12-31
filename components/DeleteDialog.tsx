"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { named } from "@/lib/forms";
import { ugx } from "@/lib/calc";
import { btn, Field, ghost, input, Modal, useAction } from "./ui";
type Preview = { related: Record<string, number>; own: [number, number]; every: [number, number] };
const money = ([income, expense]: [number, number]) => [income ? `${ugx(income)} of income` : "", expense ? `${ugx(expense)} of expenses` : ""].filter(Boolean).join(" and ");
const red = "rounded-full bg-red-700 px-4 py-2 font-medium text-white transition hover:brightness-110 disabled:opacity-50";
/** The owner chooses: move only this record to the Trash, or its related records too. */
export default function DeleteDialog({ kind, id, name, onClose, onDone }: { kind: "records" | "transactions"; id: string; name: string; onClose: () => void; onDone: (text: string) => void }) {
  const [p, setP] = useState<Preview>(), [why, setWhy] = useState(""), { busy, run, note } = useAction();
  useEffect(() => { run(async () => setP((await must(db.rpc("delete_preview", { kind, item: id }))) as Preview), ""); }, [id]);
  const n = p ? Object.values(p.related).reduce((a, b) => a + b, 0) : 0, go = (related: boolean) => run(async () => { await must(db.rpc("move_to_trash", { kind, item: id, related, why })); onDone(related && n ? `Moved to the Trash with ${n} related record${n === 1 ? "" : "s"}.` : "Moved to the Trash."); }, "");
  return <Modal title="Move to the Trash?" onClose={onClose}>{note}<p className="mb-3 font-semibold">{name}</p>
    {!p ? !note && <p>Looking for related records…</p> : <>
      {n > 0 && <div className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><b>{n} related record{n === 1 ? " uses" : "s use"} this one:</b><ul className="mt-1 list-disc pl-5">{Object.entries(p.related).map(([k, c]) => <li key={k}>{named(k)}: {c}</li>)}</ul></div>}
      {n > 0 && <ul className="mb-3 space-y-1 text-sm"><li><b>Delete only this:</b> the related records stay, and still count in stock and in the accounts.{money(p.own) && ` ${money(p.own)} will leave the accounts.`}</li><li><b>Delete with related:</b> all {n + 1} records go together.{money(p.every) && ` ${money(p.every)} will leave the accounts.`}</li></ul>}
      {!n && money(p.own) && <p className="mb-3 text-sm">{money(p.own)} will leave the accounts.</p>}
      <p className="mb-3 text-sm text-slate-600">You can bring everything back from the Trash.</p>
      <Field label="Reason (optional)"><input className={input} value={why} onChange={e => setWhy(e.target.value)} /></Field>
      <div className="mt-4 flex flex-wrap gap-2">{n > 0 ? <><button className={red} disabled={busy} onClick={() => go(false)}>Delete only this</button><button className={red} disabled={busy} onClick={() => go(true)}>Delete with {n} related</button></> : <button className={red} disabled={busy} onClick={() => go(false)}>Move to Trash</button>}<button className={ghost} onClick={onClose}>Cancel</button></div></>}
  </Modal>;
}
export function ReasonDialog({ title, name, action, onClose, onSend }: { title: string; name: string; action: string; onClose: () => void; onSend: (why: string) => Promise<void> }) {
  const [why, setWhy] = useState(""), { busy, run, note } = useAction();
  return <Modal title={title} onClose={onClose}><form onSubmit={e => { e.preventDefault(); run(() => onSend(why.trim()), ""); }}>{note}<p className="mb-3 font-semibold">{name}</p><Field label="Reason *"><input required autoFocus pattern=".*\S.*" className={input} value={why} onChange={e => setWhy(e.target.value)} /></Field><div className="mt-4 flex gap-2"><button className={btn} disabled={busy}>{action}</button><button type="button" className={ghost} onClick={onClose}>Cancel</button></div></form></Modal>;
}
