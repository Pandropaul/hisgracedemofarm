"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { ugx, type Tx } from "@/lib/calc";
import { named } from "@/lib/forms";
import ProductForm from "./ProductForm";
import Tools from "./Tools";
import { PRODUCTS } from "@/lib/bulk";
import { story, type Line, type Log, type Names } from "@/lib/audit";
import { Act, Acts, Badge, btn, ghost, input, Card, Modal, Table, useAction, type Dept, type Me, type Product } from "./ui";
type Fix = { id: string; target: "records" | "transactions"; target_id: string; action: string; new_data: Record<string, unknown> | null; reason: string; requested_by: string };
/** corrections to saved logs, and requests for stock: managers and the owner */
export function Corrections({ me }: { me: Me }) {
  const [list, setList] = useState<(Fix & { old: Record<string, unknown>; what: string })[]>([]), [reqs, setReqs] = useState<{ id: string; created_by: string; data: Record<string, string | number> }[]>([]), [who, setWho] = useState<Record<string, string>>({}); const { busy, run, note } = useAction();
  const load = async () => {
    const c = (await must(db.from("corrections").select("*").eq("status", "pending").order("requested_at"))) as Fix[], ids = (t: string) => c.filter(x => x.target === t).map(x => x.target_id);
    const recs = ids("records").length ? (await must(db.from("records").select("id,form,data").in("id", ids("records")))) as { id: string; form: string; data: Record<string, unknown> }[] : [], tx = ids("transactions").length ? (await must(db.from("transactions").select("*").in("id", ids("transactions")))) as (Record<string, unknown> & { id: string })[] : [];
    setList(c.map(x => { const r = recs.find(y => y.id === x.target_id), t = tx.find(y => y.id === x.target_id); return { ...x, old: r?.data ?? t ?? {}, what: r ? named(r.form) : `${t?.kind === "income" ? "Income" : "Expense"} ${t?.entry_date ?? ""}` }; }));
    setReqs((await must(db.from("records").select("id,created_by,data").eq("form", "Stock request").eq("data->>Status", "Waiting").is("deleted_at", null))) as typeof reqs);
    setWho(Object.fromEntries(((await must(db.from("profiles").select("id,full_name"))) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name])));
  };
  useEffect(() => { run(load, ""); }, []);
  const decide = (x: Fix, approve: boolean) => run(async () => { await must(db.rpc("decide_correction", { request: x.id, approve })); await load(); }, approve ? "Approved. The old values stay in the audit trail." : "Rejected. Nothing was changed.");
  const stock = (id: string, approve: boolean) => run(async () => { await must(db.rpc("decide_request", { rec: id, approve })); await load(); }, approve ? "Approved. The storekeeper can issue it." : "Rejected.");
  const show = (v: unknown) => v == null || v === "" ? "blank" : String(v), skip = ["Stage", "Status", "Request", "Entered as", "Number", "Closed on", "Harvested on"];
  const diff = (x: Fix & { old: Record<string, unknown> }) => x.action === "remove" ? <b>Remove this record</b> : <ul>{[...new Set([...Object.keys(x.new_data ?? {}), ...(x.target === "records" ? Object.keys(x.old) : [])])].filter(k => !skip.includes(k) && show(x.old[k]) !== show(x.new_data?.[k])).map(k => <li key={k}>{named(k)}: <s className="text-slate-500">{show(x.old[k])}</s> → <b>{show(x.new_data?.[k])}</b></li>)}</ul>;
  return <>{note}<Card title={`Corrections waiting (${list.length})`}><Table empty="No corrections are waiting." head={["Asked by", "Record", "Change", "Reason", "Actions"]} rows={list.map(x => [who[x.requested_by], x.what, diff(x), x.reason,
    x.target === "transactions" && me.role !== "owner" ? "The owner decides" : x.requested_by === me.id && me.role !== "owner" ? "Someone else must decide" : <Acts key="d"><Act icon="yes" tone="green" label="Approve" disabled={busy} onClick={() => decide(x, true)} /><Act icon="no" tone="red" label="Reject" disabled={busy} onClick={() => decide(x, false)} /></Acts>])} /></Card>
    <Card title={`Stock requests (${reqs.length})`}><Table empty="No stock requests are waiting." head={["Asked by", "Item", "Quantity", "For", "Reason", "Actions"]} rows={reqs.map(r => [who[r.created_by], r.data.Item, r.data.Quantity, `${r.data.Department} ${r.data.Batch ?? r.data.Block ?? "(shared)"}`, r.data["Reason for request"], <Acts key="d"><Act icon="yes" tone="green" label="Approve" disabled={busy} onClick={() => stock(r.id, true)} /><Act icon="no" tone="red" label="Reject" disabled={busy} onClick={() => stock(r.id, false)} /></Acts>])} /></Card></>;
}
export function Approvals({ depts }: { depts: Dept[] }) {
  type Req = { id: number; reason: string; transactions: { entry_date: string; amount: number; description: string | null } };
  type Exp = Tx & { documents: { storage_path: string }[] };
  const [list, setList] = useState<Req[]>([]), [exp, setExp] = useState<Exp[]>([]), [who, setWho] = useState<Record<string, string>>({}); const { busy, run, note } = useAction();
  const load = async () => {
    setExp((await must(db.from("transactions").select("*,documents(storage_path)").eq("status", "pending").is("deleted_at", null).order("entry_date"))) as Exp[]);
    setList((await must(db.from("delete_requests").select("*,transactions(entry_date,amount,description)").eq("status", "pending"))) as Req[]);
    setWho(Object.fromEntries(((await must(db.from("profiles").select("id,full_name"))) as { id: string; full_name: string }[]).map(p => [p.id, p.full_name])));
  };
  useEffect(() => { run(load, ""); }, []);
  const decide = (id: number, approve: boolean) => run(async () => { await must(db.rpc("decide_delete", { request: id, approve })); await load(); }, approve ? "Deleted." : "Kept.");
  const expense = (x: Exp, approve: boolean) => { if (!approve && x.source_record && !confirm("This came from payroll or a broiler batch. Rejecting it also removes that record. Continue?")) return; run(async () => { await must(db.rpc("decide_expense", { entry: x.id, approve })); await load(); }, approve ? "Entry approved." : "Entry rejected."); };
  const open = (path: string) => { const w = window.open("", "_blank"); run(async () => { const d = await must(db.storage.from("documents").createSignedUrl(path, 60)); if (w && d) w.location.href = d.signedUrl; }, ""); };
  return <>{note}<Card title={`Money entries waiting (${exp.length})`}><Table empty="No entries are waiting." head={["Date", "Type", "Entered by", "Item", "Category", "Department", "Amount", "Actions"]} rows={exp.map(x => [x.entry_date, x.kind === "income" ? "Income (backdated)" : "Expense", who[x.created_by], x.description, x.category, depts.find(d => d.id === x.department_id)?.name, ugx(Number(x.amount)),
    <Acts key="d"><Act icon="yes" tone="green" label="Approve" disabled={busy} onClick={() => expense(x, true)} /><Act icon="no" tone="red" label="Reject" disabled={busy} onClick={() => expense(x, false)} />{x.documents.map((d, i) => <Act key={i} icon="file" label={`File ${i + 1}`} onClick={() => open(d.storage_path)} />)}</Acts>])} /></Card>
    <Card title={`Delete requests (${list.length})`}><Table empty="No requests waiting." head={["Entry", "Reason", "Actions"]} rows={list.map(r => [`${r.transactions.entry_date} ${ugx(Number(r.transactions.amount))} ${r.transactions.description ?? ""}`, r.reason,
    <Acts key="d"><Act icon="yes" tone="green" label="Approve" disabled={busy} onClick={() => decide(r.id, true)} /><Act icon="no" tone="red" label="Reject" disabled={busy} onClick={() => decide(r.id, false)} /></Acts>])} /></Card></>;
}
export function Prices({ me, depts, products, reload }: { me: Me; depts: Dept[]; products: Product[]; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<Partial<Product> | null>(null), [saved, setSaved] = useState("");
  return <>{saved && <p role="status" className="mb-3 rounded-xl bg-yellow-100 px-3 py-2 text-sm">{saved}</p>}
    <Card title="Products and prices" action={<div className="flex flex-wrap items-center justify-end gap-1"><Tools form={PRODUCTS} me={me} depts={depts} products={products} recs={[]} picks={{}} onDone={reload} /><button className={btn} onClick={() => setEdit({})}>＋ Add product</button></div>}><Table head={["Product", "Category", "Department", "Unit", "Selling price", "Cost price", "Margin", "Code", "Status", "Actions"]} rows={products.map(p => { const s = Number(p.unit_price), c = Number(p.cost_price ?? 0);
      return [p.name, p.category, depts.find(d => d.id === p.department_id)?.name, p.unit, s ? ugx(s) : <Badge key="n" tone="red">Price not set</Badge>, c ? ugx(c) : "", s && c ? ugx(s - c) : "", p.code, p.active === false ? "Off sale" : "On sale", <Act key="e" icon="edit" label={s ? "Edit" : "Set price"} onClick={() => setEdit(p)} />]; })} /></Card>
    {edit && <Modal title={edit.id ? "Edit product" : "Add a product"} onClose={() => setEdit(null)}><ProductForm depts={depts} products={products} start={edit} onSaved={async name => { await reload(); setEdit(null); setSaved(`${name} saved.`); }} /></Modal>}</>;
}
export function Audit({ depts, products }: { depts: Dept[]; products: Product[] }) {
  const [log, setLog] = useState<Log[]>([]), [names, setNames] = useState<Names>(), [limit, setLimit] = useState(200), [open, setOpen] = useState<Line | null>(null); const { run, note } = useAction();
  useEffect(() => { run(async () => { const pairs = (l: { id: string | number; full_name?: string; name?: string }[] | null) => Object.fromEntries((l ?? []).map(p => [String(p.id), p.full_name ?? p.name ?? ""])), [people, roles] = await Promise.all([db.from("profiles").select("id,full_name"), db.from("roles").select("id,name")]);
    setNames({ people: pairs(people.data), roles: pairs(roles.data), depts: pairs(depts), products: pairs(products) }); setLog((await must(db.from("audit_log").select("*").order("id", { ascending: false }).limit(limit))) as Log[]); }, ""); }, [limit]);
  const lines = names ? story(log, names) : [];
  return <>{note}<Card title="Audit trail"><p className="mb-3 text-sm text-slate-600">What each person did, newest first. Search a name or a word, or filter by person or area.</p><Table head={["When", "Who", "What they did", "Area", "Actions"]} rows={lines.map(x => [new Date(x.at).toLocaleString("en-GB", { timeZone: "Africa/Kampala", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), x.who, <span key="t">{x.text}{x.via && <> <Badge tone="blue">through an AI assistant</Badge></>}</span>, x.area, x.changes.length ? <Act key="v" icon="view" label="See details" onClick={() => setOpen(x)} /> : ""])} />
    {log.length >= limit && <button className={`${ghost} mt-3`} onClick={() => setLimit(limit + 500)}>Show older activity</button>}</Card>
    {open && <Modal title="What changed" onClose={() => setOpen(null)}><p className="mb-1"><b>{open.who}</b>, {new Date(open.at).toLocaleString("en-GB", { timeZone: "Africa/Kampala", dateStyle: "long", timeStyle: "short" })}</p><p className="mb-3">{open.text}</p><table className="w-full text-left text-sm"><thead><tr className="bg-yellow-100">{["", "Before", "After"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{open.changes.map(([k, a, b], i) => k === "Also" ? <tr key={i} className="border-b border-slate-100"><td className="p-2 align-top font-medium">Also</td><td className="p-2" colSpan={2}>{b}</td></tr> : <tr key={i} className="border-b border-slate-100"><td className="p-2 align-top font-medium">{k}</td><td className="p-2 text-slate-500">{a === "blank" ? "" : a}</td><td className="p-2">{b}</td></tr>)}</tbody></table></Modal>}</>;
}
export function Password() {
  const [p, setP] = useState(""); const { busy, run, note } = useAction();
  return <>{note}<Card title="Change password"><form className="flex max-w-md flex-wrap gap-2" onSubmit={e => { e.preventDefault(); run(async () => { await must(db.auth.updateUser({ password: p })); setP(""); }, "Password changed."); }}>
    <input required minLength={8} type="password" placeholder="New password (8+ characters)" className={input} value={p} onChange={e => setP(e.target.value)} /><button className={btn} disabled={busy}>Change password</button></form></Card></>;
}
