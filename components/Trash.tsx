"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { named } from "@/lib/forms";
import { Act, Acts, btn, Card, ghost, Modal, Table, useAction } from "./ui";
type Item = { id: string; kind: string; label: string; reason: string | null; linked: number; by: string | null; deleted_at: string; items: [string, string][] | null };
export default function Trash() {
  const [list, setList] = useState<Item[]>([]), [open, setOpen] = useState<Item | null>(null), { busy, run, note } = useAction();
  const load = async () => setList((await must(db.rpc("trash_list"))) as Item[]); useEffect(() => { run(load, ""); }, []);
  const back = (x: Item) => run(async () => { await must(db.rpc("restore_trash", { entry: x.id })); setOpen(null); await load(); }, `Restored ${named(x.kind)}: ${x.label}.`);
  return <>{!open && note}<Card title={`Trash (${list.length})`}><p className="mb-3 text-sm text-slate-600">Deleted records stay here and do not count anywhere in the app. Restoring one brings back everything deleted with it.</p>
    <Table empty="The Trash is empty." head={["Deleted", "What", "Record", "With it", "Deleted by", "Reason", "Actions"]} rows={list.map(x => [new Date(x.deleted_at).toLocaleString("en-GB", { timeZone: "Africa/Kampala", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), named(x.kind), x.label, (x.items?.length ?? 1) > 1 ? `${x.items!.length - 1} more` : "", x.by, x.reason, <Acts key="a">{(x.items?.length ?? 0) > 1 && <Act icon="view" label="See everything in it" onClick={() => setOpen(x)} />}<Act icon="undo" tone="green" label="Restore" disabled={busy} onClick={() => back(x)} /></Acts>])} /></Card>
    {open && <Modal title={`${named(open.kind)}: ${open.label}`} onClose={() => setOpen(null)}>{note}<ul className="mb-4 max-h-80 list-disc space-y-1 overflow-auto pl-5 text-sm">{open.items!.map(([k, l], i) => <li key={i}><b>{named(k)}</b> {l}</li>)}</ul><div className="flex gap-2"><button className={btn} disabled={busy} onClick={() => back(open)}>Restore all {open.items!.length}</button><button className={ghost} onClick={() => setOpen(null)}>Close</button></div></Modal>}</>;
}
