"use client";
import { useEffect, useState } from "react";
import { db, must } from "@/lib/supabase";
import { BASES, MANAGER_ONLY, ROLE_NAMES, TICKS, type Role } from "@/lib/access";
import { named } from "@/lib/forms";
import { Act, Acts, Badge, Box, btn, Card, Combo, Field, ghost, input, mini, Modal, Table, useAction, type Me } from "./ui";
const JOBS: Record<string, Me["role"]> = { "Farm owner": "owner", "Farm manager": "manager", Accountant: "manager", Supervisor: "manager", Cashier: "staff", Storekeeper: "storekeeper", "Veterinary officer": "staff", Agronomist: "staff", "Field worker": "staff", "Poultry attendant": "staff", Herdsman: "staff", Driver: "staff", Intern: "staff" };
const ACCESS = { staff: "Attendant: daily logs, stock requests, sales", storekeeper: "Storekeeper: receive and issue stock", manager: "Manager: everything except reports, prices, users and settings", owner: "Owner: everything" };
const NEW = "+new", choice = (p: { role: string; role_id?: string | null }) => p.role_id ?? p.role, split = (x: string) => x in ACCESS ? { role: x as Me["role"], role_id: null } : { role_id: x };
/** the owner names a role and ticks what it may open; the database enforces it */
function RoleForm({ start, onClose, onSaved }: { start: Partial<Role>; onClose: () => void; onSaved: (r: Role) => void }) {
  const [f, setF] = useState({ name: start.name ?? "", base: start.base ?? "staff", allow: start.allow ?? [] }), { busy, run, note, errors } = useAction(), okay = (x: string) => !(f.base !== "manager" && MANAGER_ONLY.includes(x)) && !(f.base === "storekeeper" && x === "Entries");
  const flip = (xs: string[], on: boolean) => setF(o => ({ ...o, allow: on ? [...new Set([...o.allow, ...xs])] : o.allow.filter(a => !xs.includes(a)) }));
  const save = (e: React.FormEvent) => { e.preventDefault(); e.stopPropagation(); run(async () => { const row = { name: f.name.trim(), base: f.base, allow: f.allow.filter(okay) }, r = (await must(start.id ? db.from("roles").update(row).eq("id", start.id).select().single() : db.from("roles").insert(row).select().single())) as Role; onSaved(r); }); };
  return <Modal title={start.id ? `Change role: ${start.name}` : "New role"} onClose={onClose}><form onSubmit={save}>{note}
    <Field label="Name of the role *" error={errors.name}><input required className={input} placeholder="For example: Milk recorder" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
    <fieldset className="mt-4"><legend className="text-sm text-slate-600">Whose records they see *</legend>{(Object.keys(BASES) as Role["base"][]).map(b => <label key={b} className="mt-1 flex items-start gap-2"><input type="radio" name="base" className="mt-1 h-4 w-4 accent-green-900" checked={f.base === b} onChange={() => setF({ ...f, base: b })} /><span>{BASES[b]}</span></label>)}</fieldset>
    <p className="mt-4 text-sm text-slate-600">What they can open and add *</p>{errors.allow && <p role="alert" className="text-sm font-semibold text-red-700">❗ {errors.allow}</p>}
    <div className="mt-1 space-y-3">{TICKS.map(([page, list]) => { const free = list.filter(([k]) => okay(k)).map(x => x[0]), every = free.every(k => f.allow.includes(k)); if (!free.length) return null; return <div key={page} className="rounded-xl border border-slate-200 p-3"><div className="mb-1 flex items-center justify-between"><b className="text-green-900">{page}</b><button type="button" className={mini} onClick={() => flip(free, !every)}>{every ? "Clear" : "Tick all"}</button></div><div className="grid gap-1 text-sm sm:grid-cols-2">{list.filter(([k]) => okay(k)).map(([k, t]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-green-900" checked={f.allow.includes(k)} onChange={e => flip([k], e.target.checked)} />{named(t)}</label>)}</div></div>; })}</div>
    <p className="mt-3 text-sm text-slate-500">Prices, users, settings, the Trash and money approvals always stay with the owner. {f.base === "manager" ? "Money on the dashboard and in reports shows only when Income and expenses is ticked too." : "They can go back 2 days when they enter a date."}</p>
    <div className="mt-4 flex gap-2"><button className={btn} disabled={busy}>Save role</button><button type="button" className={ghost} onClick={onClose}>Cancel</button></div></form></Modal>;
}
export default function Users({ me }: { me: Me }) {
  const empty = { full_name: "", email: "", password: "", access: "staff", job_title: "" };
  const [list, setList] = useState<Me[]>([]), [roles, setRoles] = useState<Role[]>([]), [f, setF] = useState(empty), [open, setOpen] = useState(false), [role, setRole] = useState<{ start: Partial<Role>; done?: (r: Role) => void } | null>(null); const { busy, run, note } = useAction();
  const load = async () => { setList((await must(db.from("profiles").select("*").order("full_name"))) as Me[]); setRoles((await must(db.from("roles").select("*").order("name"))) as Role[]); };
  useEffect(() => { run(load, ""); }, []);
  const create = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { data } = await db.auth.getSession(), { access, ...rest } = f, own = roles.find(r => r.id === access);
    const res = await fetch("/api/users", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ ...rest, role: own?.base ?? access, role_id: own?.id }) });
    if (!res.ok) throw new Error((await res.json()).error);
    setF(empty); setOpen(false); await load(); }, "User added. They can sign in now."); };
  const update = (id: string, patch: Partial<Me>) => run(async () => { await must(db.from("profiles").update(patch).eq("id", id)); await load(); });
  const drop = (r: Role) => confirm(`Delete the role ${r.name}?`) && run(async () => { await must(db.from("roles").delete().eq("id", r.id)); await load(); }, "Role deleted.");
  const pick = (value: string, set: (x: string) => void) => value === NEW ? setRole({ start: {}, done: r => set(r.id) }) : set(value);
  const options = (long: boolean) => <><optgroup label="Built-in roles">{Object.entries(ACCESS).map(([k, x]) => <option key={k} value={k}>{long ? x : ROLE_NAMES[k]}</option>)}</optgroup>{roles.length > 0 && <optgroup label="Your roles">{roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>}<option value={NEW}>＋ Create a new role…</option></>;
  const jobs = [...new Set([...Object.keys(JOBS), ...list.map(p => p.job_title ?? "").filter(Boolean)])], chosen = roles.find(r => r.id === f.access);
  return <>{!open && !role && note}<Card title={`Users (${list.length})`} action={<button className={btn} onClick={() => setOpen(true)}>＋ Add new user</button>}><Table head={["Name", "Job", "Role", "Houses", "Status", "Actions"]} rows={list.map(p => [p.full_name, p.job_title,
      p.id === me.id ? "Owner (you)" : <select key="r" aria-label={`Role for ${p.full_name}`} className={`${input} !w-48 !py-1.5`} value={choice(p)} onChange={e => pick(e.target.value, x => update(p.id, split(x)))}>{options(false)}</select>,
      p.role === "staff" ? <button key="h" className={mini} onClick={() => { const x = prompt("Poultry houses this person looks after, separated by commas. Leave blank for all.", (p.assigned ?? []).join(", ")); if (x != null) update(p.id, { assigned: x.split(",").map(h => h.trim()).filter(Boolean) }); }}>{p.assigned?.length ? p.assigned.join(", ") : "All houses"}</button> : "",
      <Badge key="s" tone={p.active ? "green" : "red"}>{p.active ? "Active" : "Off"}</Badge>, p.id === me.id ? "" : <Act key="a" icon="power" tone={p.active ? "red" : "green"} label={p.active ? "Deactivate" : "Activate"} onClick={() => update(p.id, { active: !p.active })} />])} /></Card>
    <Card title="Roles and permissions" action={<button className={btn} onClick={() => setRole({ start: {} })}>＋ New role</button>}><Table tools={false} head={["Role", "Whose records", "Can open", "People", "Actions"]} rows={[...Object.entries(ACCESS).map(([k, x]) => [<b key="n">{ROLE_NAMES[k]}</b>, "Built in", x.split(": ")[1], list.filter(p => !p.role_id && p.role === k).length, ""]),
      ...roles.map(r => [<b key="n">{r.name}</b>, BASES[r.base], r.allow.map(a => a === "Entries" ? "Income and expenses" : a === "Document" ? "Receipts and invoices" : named(a)).join(", "), list.filter(p => p.role_id === r.id).length, <Acts key="a"><Act icon="edit" label={`Change ${r.name}`} onClick={() => setRole({ start: r })} /><Act icon="trash" tone="red" label={`Delete ${r.name}`} onClick={() => drop(r)} /></Acts>])]} /></Card>
    {open && <Modal title="Add new user" onClose={() => setOpen(false)}>{note}<form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name *"><input required className={input} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></Field>
      <Box label="Job *"><Combo kind="role" label="Job" required value={f.job_title} onChange={v => setF({ ...f, job_title: v, access: chosen ? f.access : JOBS[v] ?? f.access })} options={jobs} /></Box>
      <Field label="Email *"><input required type="email" className={input} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
      <Field label="Temporary password (8+) *"><input required minLength={8} type="password" autoComplete="new-password" className={input} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Role *"><select className={input} value={f.access} onChange={e => pick(e.target.value, x => setF(o => ({ ...o, access: x })))}>{options(true)}</select></Field>{chosen && <p className="mt-1 text-sm text-slate-500">{BASES[chosen.base]}: {chosen.allow.map(a => a === "Entries" ? "Income and expenses" : a === "Document" ? "Receipts and invoices" : named(a)).join(", ")}.</p>}</div>
      <button className={btn} disabled={busy}>Add user</button></form></Modal>}
    {role && <RoleForm start={role.start} onClose={() => setRole(null)} onSaved={r => { const then = role.done; setRole(null); run(async () => { await load(); then?.(r); }, `Role ${r.name} saved.`); }} />}</>;
}
