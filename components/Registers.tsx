"use client";
import { useEffect, useState } from "react";
import { db, insertOnce, must, all } from "@/lib/supabase";
import { addDays, age, assetValue, batches, breeding, lots, plots, stageOf, netPay, stock, today, ugx, n, type Rec, type Tx } from "@/lib/calc";
import { EDITABLE, named, nextBatch, NO_BATCH, NO_PLOT, STAGES, PAGES, sexOf, visible, youngOf, lists, type Field as F } from "@/lib/forms";
import { loadPicks, type Picks } from "@/lib/picks";
import { recordName } from "@/lib/audit";
import { feedWarning } from "@/lib/advice";
import { attach, openFile } from "@/lib/files";
import { askedText, askFix } from "@/lib/fix";
import { can, canForm } from "@/lib/access";
import Tools from "./Tools";
import DeleteDialog, { ReasonDialog } from "./DeleteDialog";
import DocPicker from "./DocPicker";
import AnimalCard from "./AnimalCard";
import { useAdder } from "./Adder";
import RecordFields, { fieldOptions, money } from "./RecordFields";
import { Act, Acts, Badge, isBoss, btn, ghost, DateInput, input, Card, Field, Modal, Table, useAction, type Dept, type Me, type Product } from "./ui";
const PHOTOS = ["Broiler batch", "Batch activity", "Stock in", "Stock out", "Health record", "Crop production"];
type Row = Rec & { created_by?: string; documents?: { storage_path: string }[] };
export default function Registers({ page, me, depts, products }: { page: string; me: Me; depts: Dept[]; products: Product[] }) {
  const forms = Object.keys(PAGES[page]).filter(f => canForm(me, f));
  const [form, setForm] = useState(forms[0]), [recs, setRecs] = useState<Row[]>([]), [tx, setTx] = useState<Tx[]>([]), [v, setV] = useState<Record<string, string>>({}), [extra, setExtra] = useState(["", ""]), [picks, setPicks] = useState<Picks>({}), [edit, setEdit] = useState<Rec | null>(null), [look, setLook] = useState<Rec | null>(null), [doc, setDoc] = useState<File | null>(null), [reason, setReason] = useState(""), [asked, setAsked] = useState<string[]>([]), [rid, setRid] = useState(() => crypto.randomUUID()), [request, setRequest] = useState<Row | null>(null), [removing, setRemoving] = useState<Row | null>(null), [asking, setAsking] = useState<Row | null>(null), [moving, setMoving] = useState<{ r: Row; to: string; date: string } | null>(null);
  const { busy, run, setMsg, note, errors } = useAction();
  const boss = isBoss(me), head: F[] = PAGES[page][form], now = (f: string) => v[f] ?? (f === "Date" ? today() : f === "Stage" ? (form === "Broiler batch" ? "Active" : "Planted") : "");
  const spec: F[] = head.filter(f => visible(form, f, v) && !(f.name === "Stage" && edit) && !(f.name === "Amount" && form === "Batch activity" && !boss)), cols = head.filter(f => !(form === "Animal register" && /^(Earlier|Castrated|Last birth)/.test(f.name)) && f.name !== "Stage");
  const fixing = !!edit && !EDITABLE.includes(form);
  const load = async () => { setRecs(await all<Row>("records", "*,documents(storage_path)").catch(() => all<Row>("records"))); setPicks(await loadPicks()); const { data } = await db.from("corrections").select("target_id").eq("status", "pending"); setAsked((data ?? []).map(c => c.target_id)); if (boss && (page === "Poultry" || page === "Tasks & harvest")) setTx(await all<Tx>("transactions")); };
  const version = useAdder()?.version;
  useEffect(() => { run(load, ""); }, [version]);
  const reset = () => { setV({}); setExtra(["", ""]); setEdit(null); setDoc(null); setReason(""); setRequest(null); setRid(crypto.randomUUID()); };
  const value = (f: F) => v[f.name] ?? (edit ? "" : f.type === "date" && f.required && !/Due|Expected/i.test(f.name) ? today() : f.name === "Stage" ? now("Stage") : f.name === "Purpose" ? "Use on the farm" : f.name === "Status" ? (form === "Task" ? "To do" : "Active") : "");
  const change = (name: string, x: string) => {
    const next = { ...v, [name]: x };
    if (form === "Salaries & wages" && name === "Employee name") { const e = recs.find(r => r.form === "Staff register" && r.data["Full name"] === x)?.data; if (e) { if (e["Monthly salary"]) next["Basic pay"] = String(e["Monthly salary"]); if (e.Department) next.Department = String(e.Department); } }
    if (form === "Broiler batch" && name === "Bird type") next["Batch code"] = nextBatch(x, [...(picks.batchcode ?? []), ...(picks.batchall ?? []), ...(picks.batchused ?? []), ...recs.filter(r => r.form === form).map(r => String(r.data["Batch code"]))]);
    if (form === "Broiler batch" && (name === "Bird type" || name === "Date placed") && /broiler/i.test(next["Bird type"] ?? "")) next["Expected sale"] = addDays(next["Date placed"] || today(), 42);
    if (form === "Stock out" && name === "Item") next["Lot number"] = lots(recs, x).find(l => !l.expiry || l.expiry >= today())?.lot ?? "";
    if (/Vaccine or drug|Treatment/.test(name)) { const last = recs.filter(r => r.data[name] === x && r.data["Withdrawal days"] != null).pop() ?? recs.filter(r => r.form === "Stock in" && r.data.Item === x && r.data["Withdrawal days"] != null).pop(); if (last) next["Withdrawal days"] = String(last.data["Withdrawal days"]); }
    if (form === "Animal register" && name === "Animal type" && sexOf(x)) next.Sex = sexOf(x);
    if (form === "Birth record") { if (name === "Mother tag") { const m = recs.find(r => r.form === "Animal register" && r.data["Tag number"] === x)?.data; if (m) next["Count young as"] = youngOf(String(m["Animal type"])); } if (/^(Males|Females)$/.test(name) && n(next.Males) + n(next.Females) > n(next["Born alive"])) next["Born alive"] = String(n(next.Males) + n(next.Females)); }
    if (name === "Department" && x !== "Poultry") delete next.Batch;
    if (name === "Department") delete next.Block;
    if (form === "Stock in" && name === "Item") { const e = recs.filter(r => r.form === "Stock in" && r.data.Item === x).pop()?.data; if (e) { next.Unit ||= String(e.Unit ?? ""); next.Category ||= String(e.Category ?? ""); if (e["Withdrawal days"] != null) next["Withdrawal days"] ||= String(e["Withdrawal days"]); } }
    if (form === "Customers & debts" && name === "Buyer name") { const e = recs.find(r => r.form === form && r.data["Buyer name"] === x)?.data; if (e) for (const k of ["Phone", "Email", "Location"]) next[k] ||= String(e[k] ?? ""); }
    setV(next);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const data: Record<string, string | number> = {};
    if (edit) for (const [k, x] of Object.entries(edit.data)) if (!head.some(f => f.name === k)) data[k] = x;
    for (const f of spec) { const x = value(f).trim(); if (x) data[f.name] = f.type === "number" ? Number(x) : x; }
    if (data.Batch === NO_BATCH || data.Block === NO_PLOT) { if (data.Batch === NO_BATCH) delete data.Batch; if (data.Block === NO_PLOT) delete data.Block; data.Shared = "Yes"; } else delete data.Shared;
    if (request) data.Request = request.id;
    if (extra[0].trim()) data[extra[0].trim()] = extra[1];
    if (form === "Salaries & wages") data["Net pay"] = netPay(data);
    if (form === "Batch activity" && data.Activity === "Feed" && !(n(data.Amount) > 0) && !(n(data["Feed (kg)"]) > 0)) return setMsg("Enter the feed in kg.", { "Feed (kg)": "Enter the feed in kg" });
    if (fixing && !reason.trim()) return setMsg("Say why this record needs correcting.", { reason: "Say why this record needs correcting" });
    run(async () => {
      if (edit && fixing) await askFix(me, "records", edit.id, reason.trim(), data);
      else if (edit) await must(db.from("records").update({ data }).eq("id", edit.id));
      else { await insertOnce("records", { id: rid, form, data }); if (doc) try { await attach(doc, { record_id: rid }); } catch (x) { reset(); await load(); throw x; } }
      reset(); await load();
    }, fixing ? askedText(me) : !edit && me.role === "manager" && (form === "Salaries & wages" || (form === "Broiler batch" && data.Stage !== "Planned" && n(data["Cost per bird"]) > 0) || (form === "Batch activity" && data.Activity !== "Sale" && n(data.Amount) > 0)) ? "Saved. The expense is waiting for the owner to approve." : "Saved.");
  };
  const decide = (id: string, approve: boolean) => run(async () => { await must(db.rpc("decide_request", { rec: id, approve })); await load(); }, approve ? "Approved. The storekeeper can issue it." : "Rejected.");
  const issue = (r: Row) => { reset(); setForm("Stock out"); setRequest(r); setMsg(""); const d = r.data; setV(Object.fromEntries(Object.entries({ Item: d.Item, Quantity: d.Quantity, Department: d.Department, Batch: d.Batch ?? (d.Department === "Poultry" ? NO_BATCH : ""), Block: d.Block ?? (d.Shared ? NO_PLOT : ""), "Lot number": lots(recs, String(d.Item)).find(l => !l.expiry || l.expiry >= today())?.lot ?? "" }).filter(x => x[1]).map(([k, x]) => [k, String(x)]))); scrollTo(0, 0); };
  const advance = () => { const m = moving!; run(async () => { await must(db.rpc("set_stage", { rec: m.r.id, new_stage: m.to, on_date: m.date })); setMoving(null); await load(); }, `Moved to ${m.to}.`); };
  const nextStage = (r: Row) => STAGES[r.form]?.[STAGES[r.form].indexOf(stageOf(r.form, r.data)) + 1];
  const status = (id: string, s: string) => run(async () => { await must(db.rpc("set_task_status", { task: id, new_status: s })); await load(); }, "Task updated.");
  const show = (r: Rec, name: string) => r.data[name] == null ? "" : money.test(name) ? ugx(n(r.data[name])) : form === "Task" && name === "Status" ? <select aria-label="Task status" className={`${input} !w-36`} value={String(r.data.Status)} onChange={e => status(r.id, e.target.value)}>{lists("taskstatus").map(o => <option key={o}>{o}</option>)}</select>
    : name === "Priority" ? <Badge tone={r.data[name] === "High" ? "red" : r.data[name] === "Medium" ? "amber" : "blue"}>{r.data[name]}</Badge> : String(r.data[name]);
  const mine = recs.filter(r => r.form === form).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const calc: Record<string, [string, (r: Rec) => string | number][]> = { "Salaries & wages": [["Net pay", r => ugx(netPay(r.data))]], "Asset register": [["Value today", r => ugx(assetValue(r.data))]], "Customers & debts": [["Balance", r => ugx(n(r.data.Invoiced) - n(r.data.Paid))]], "Liability": [["Balance", r => ugx(n(r.data["Original amount"]) - n(r.data.Repaid))]], "Staff register": [["Age", r => age(r.data["Date of birth"])]], "Animal register": [["Age (years)", r => age(r.data["Date of birth"])], ...([["Times given birth", "births"], ["Young produced", "young"], ["Male young", "male"], ["Female young", "female"]] as const).map(([h, k]): [string, (r: Rec) => string | number] => [h, r => r.data.Sex === "Female" ? breeding(recs, r.data)[k] : ""])] };
  if (STAGES[form]) calc[form] = [["Stage", r => stageOf(form, r.data)]];
  const c = calc[form] ?? [], canEdit = boss && EDITABLE.includes(form), canAdd = boss || form !== "Task" || !!me.allow, bird = form === "Batch activity" || form === "Stock out" ? batches(recs, tx).find(b => b.code === (v["Batch code"] ?? v.Batch)) : undefined, feed = form === "Stock out" ? v.Item ?? "" : v["Feed type"] ?? "", warn = bird && feed ? feedWarning(bird.bird, bird.age, feed) : "", lot = form === "Stock out" && v["Lot number"] ? lots(recs, v.Item ?? "").find(l => l.lot === v["Lot number"]) : undefined, unit = form === "Stock out" || form === "Stock request" ? stock(recs).find(x => x.item === v.Item)?.unit : "";
  return (<>
    <div className="mb-3 flex flex-wrap gap-2">{forms.map(f => <button key={f} onClick={() => { setForm(f); reset(); setMsg(""); }} className={f === form ? "rounded-full bg-yellow-300 px-4 py-2 font-semibold" : ghost}>{named(f)}</button>)}</div>
    {note}
    {page === "Poultry" && boss && <Card title="Batches: cost and results"><Table head={["Batch number", "Birds", "Age (days)", "Stage", "Alive", "Total cost", "Cost per bird", "Sales", "Profit", "FCR", "Cost per kg", "Withdrawal ends", "Placed", "Died", "Culled", "Sold", "Mortality", "Bird cost", "Feed and stock used", "Other costs"]} empty="Open a poultry batch below." rows={batches(recs, tx).map(b => [<b key="c">{b.code}</b>, b.bird, b.age, b.stage, b.alive, <b key="t">{ugx(b.cost)}</b>, ugx(b.costPerBird), ugx(b.sales), <b key="p" className={b.profit < 0 ? "text-red-700" : "text-green-800"}>{ugx(b.profit)}</b>, b.fcr ? b.fcr.toFixed(2) : "–", b.costPerKg ? ugx(b.costPerKg) : "–", b.withdrawal >= today() ? <Badge key="w" tone="red">{b.withdrawal}</Badge> : "", b.placed, b.died, b.culled, b.sold, b.mortality.toFixed(1) + "%", ugx(b.purchase), ugx(b.issued), ugx(b.other)])} /><p className="mt-2 text-sm text-slate-500">The cost of the birds and the batch activities below are posted to Entries for you, so do not enter them twice. Feed taken from the store is charged to the batch when you record Stock out, so do not also mark the feed purchase with a batch. FCR (feed conversion ratio) is kg of feed for each kg of live weight; it needs feed in kg and a Weighing or sale weight.</p></Card>}
    {page === "Stock & transfers" && (boss || me.role === "storekeeper") && <Card title="Stock on hand"><Table head={["Item", "Quantity", "Unit", "Value at average cost", "Lots"]} rows={stock(recs).map(s => [s.item, +s.qty.toFixed(3), s.unit, ugx(s.value), lots(recs, s.item).filter(l => l.lot).map(l => <div key={l.lot} className={l.expiry && l.expiry < today() ? "font-semibold text-red-700" : ""}>{l.lot}: {+l.qty.toFixed(3)}{l.expiry ? (l.expiry < today() ? `, EXPIRED ${l.expiry}` : `, expires ${l.expiry}`) : ""}</div>)])} /></Card>}
    {page === "Tasks & harvest" && boss && form !== "Task" && <Card title="Plots: what is growing and what it has cost"><Table empty="Add a plot or a crop cycle below." head={["Plot", "Area (acres)", "Stage", "Crop", "Cost", "Income", "Profit"]} rows={plots(recs, tx).map(p => [p.name, p.area, p.stage, p.crop, ugx(p.cost), ugx(p.income), ugx(p.profit)])} /></Card>}
    {canAdd && <Card title={fixing ? `Correct: ${named(form)}` : edit ? `Edit: ${named(form)}` : request ? "Issue an approved request" : named(form)} action={!edit && !request && <Tools form={form} me={me} depts={depts} products={products} recs={recs} picks={picks} onDone={load} />}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <RecordFields errors={errors} was={edit ? Object.fromEntries(Object.entries(edit.data).map(([k, x]) => [k, String(x)])) : {}} form={form} spec={spec} value={value} change={change} options={f => fieldOptions(f, form, depts, picks, recs, boss, v)} />
        <Field label="Extra field name (optional)"><input className={input} value={extra[0]} onChange={e => setExtra([e.target.value, extra[1]])} /></Field>
        <Field label="Extra value"><input className={input} value={extra[1]} onChange={e => setExtra([extra[0], e.target.value])} /></Field>
        {!edit && PHOTOS.includes(form) && <DocPicker file={doc} onFile={setDoc} />}
        {fixing && <Field label="Reason for the correction *" error={errors.reason}><input required className={input} value={reason} onChange={e => setReason(e.target.value)} /></Field>}
        <div className="flex items-end gap-2"><button className={btn} disabled={busy}>{fixing ? (me.role === "owner" ? "Save correction" : "Ask for correction") : edit ? "Save changes" : form === "Stock request" ? "Send request" : "Save record"}</button>{(edit || request) && <button type="button" className={ghost} onClick={reset}>Cancel</button>}</div>
      </form>
      {warn && <p className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">⚠️ {warn} You can still save it.</p>}
      {bird && bird.withdrawal >= today() && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">Medicine withdrawal for {bird.code} ends on {bird.withdrawal}. Birds and eggs cannot be sold until the day after.</p>}
      {(unit || lot) && <p className="mt-3 text-sm text-slate-600">{unit ? `Counted in ${unit}.` : ""} {lot ? `Lot ${lot.lot}: ${lot.qty} left${lot.expiry ? `, expires ${lot.expiry}` : ""}.` : ""}</p>}
      {form === "Stock out" && me.role === "storekeeper" && !request && <p className="mt-3 text-sm text-slate-600">To issue stock, open Stock request and press Issue on an approved one. Expired stock can be written off here.</p>}
      {form === "Broiler batch" && n(v["Chicks placed"]) * n(v["Cost per bird"]) > 0 && <p className="mt-3 rounded-xl bg-green-50 px-3 py-2">Cost of the birds for this batch: <b>{ugx(n(v["Chicks placed"]) * n(v["Cost per bird"]))}</b>. {now("Stage") === "Planned" ? "It will be recorded when the batch becomes Active." : "It will be recorded as a Poultry expense."}</p>}
      {form === "Birth record" && <p className="mt-3 text-sm text-slate-500">The young born alive are added to your animal numbers for you, so do not also enter them under Livestock movement.</p>}
    </Card>}
    <Card title={form === "Task" ? "Tasks" : "Saved records"}><Table head={[...cols.map(f => named(f.name)), ...c.map(x => x[0]), "Other", "Actions"]} rows={mine.map(r => [...cols.map(f => show(r, f.name)), ...c.map(x => x[1](r)),
      Object.entries(r.data).filter(([k]) => !["Net pay", "Updated", "Birth record", "Litter transfer", "Request", "Stage"].includes(k) && !head.some(f => f.name === k)).map(([k, x]) => `${k}: ${x}`).join(", "),
      <Acts key="x">{form === "Animal register" && <Act icon="view" label="View" onClick={() => setLook(r)} />}{STAGES[form] && boss && nextStage(r) && <Act icon="next" label={`Move to ${nextStage(r)}`} onClick={() => setMoving({ r, to: nextStage(r)!, date: today() })} />}
        {form === "Stock request" && can(me, "Approvals") && r.data.Status === "Waiting" && <><Act icon="yes" tone="green" label="Approve" onClick={() => decide(r.id, true)} /><Act icon="no" label="Reject" onClick={() => decide(r.id, false)} /></>}
        {form === "Stock request" && (boss || me.role === "storekeeper") && r.data.Status === "Approved" && canForm(me, "Stock out") && <Act icon="give" tone="green" label="Issue" onClick={() => issue(r)} />}
        {asked.includes(r.id) ? <Badge tone="amber">Correction waiting</Badge> : r.data["Birth record"] || r.data["Litter transfer"] ? <span className="text-xs text-slate-500">added by another record</span> : <>
        {(canEdit || !EDITABLE.includes(form)) && form !== "Stock request" && form !== "Task" || (canEdit && form === "Task") ? <Act icon="edit" label={EDITABLE.includes(form) ? "Edit" : "Correct"} onClick={() => { reset(); setEdit(r); setV({ ...Object.fromEntries(Object.entries(r.data).map(([k, x]) => [k, String(x)])), ...(r.data.Shared ? { [r.data.Department === "Poultry" ? "Batch" : "Block"]: r.data.Department === "Poultry" ? NO_BATCH : NO_PLOT } : {}) }); scrollTo(0, 0); }} /> : null}
        {me.role === "owner" ? <Act icon="trash" tone="red" label="Delete" onClick={() => setRemoving(r)} /> : !EDITABLE.includes(form) && form !== "Stock request" && <Act icon="trash" tone="red" label="Ask to remove" onClick={() => setAsking(r)} />}</>}
        {(r.documents ?? []).map((x, i) => <Act key={x.storage_path} icon="file" label={`File ${i + 1}`} onClick={() => run(() => openFile(x.storage_path), "")} />)}</Acts>])} /></Card>
    {removing && <DeleteDialog kind="records" id={removing.id} name={`${named(removing.form)}: ${recordName(removing.data)}`} onClose={() => setRemoving(null)} onDone={text => { setRemoving(null); run(load, text); }} />}
    {asking && <ReasonDialog title="Ask to remove this record" name={`${named(asking.form)}: ${recordName(asking.data)}`} action="Send request" onClose={() => setAsking(null)} onSend={async why => { await askFix(me, "records", asking.id, why); setAsking(null); run(load, askedText(me)); }} />}
    {moving && <Modal title={`Move ${moving.r.data["Batch code"] ?? `${moving.r.data.Crop} on ${moving.r.data.Field}`} to ${moving.to}`} onClose={() => setMoving(null)}>{note}<Field label={moving.to === "Active" ? "Date the birds were placed" : moving.to === "Planted" ? "Date planted" : "Date"} error={errors.Date}><DateInput max={today()} value={moving.date} onChange={x => setMoving({ ...moving, date: x })} /></Field><p className="my-3 text-sm text-slate-600">Stages only move forward, so check before you continue.{moving.to === "Closed" ? " After closing, nothing more can be recorded on this batch except moving its litter." : ""}</p><button className={btn} disabled={busy} onClick={advance}>Move to {moving.to}</button></Modal>}
    {look && <AnimalCard animal={look} recs={recs} onClose={() => setLook(null)} onBirth={() => { setLook(null); setForm("Birth record"); setEdit(null); setV({ "Mother tag": String(look.data["Tag number"]), "Count young as": youngOf(String(look.data["Animal type"])) }); scrollTo(0, 0); }} />}
  </>);
}
