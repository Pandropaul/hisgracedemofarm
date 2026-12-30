"use client";
import { useEffect, useState } from "react";
import { all } from "@/lib/supabase";
import { departments, inPeriod, netPay, of, period, today, totals, ugx, n, type Rec, type Tx } from "@/lib/calc";
import { btn, input, Card, Table, useAction, type Dept } from "./ui";
export default function Reports({ depts }: { depts: Dept[] }) {
  const [data, setData] = useState<{ tx: Tx[]; recs: Rec[] }>(), [months, setMonths] = useState(1), [month, setMonth] = useState(today().slice(0, 7)), [dept, setDept] = useState("");
  const { run, note } = useAction();
  useEffect(() => { run(async () => setData({ tx: await all<Tx>("transactions"), recs: await all<Rec>("records") }), ""); }, []);
  if (!data) return note ?? <p>Loading…</p>;
  const p = period(month || today().slice(0, 7), months), chosen = depts.filter(d => !dept || String(d.id) === dept);
  const tx = data.tx.filter(t => inPeriod(t.entry_date, p) && (!dept || String(t.department_id) === dept));
  const dated = (form: string, key: string) => of(data.recs, form).filter(d => inPeriod(String(d[key]), p));
  const rows = departments(tx, dated("Internal transfer", "Date"), chosen);
  const t = dept ? { income: rows[0]?.income ?? 0, expense: rows[0]?.expense ?? 0 } : totals(tx);
  const group = (key: (x: Tx) => string, kind: Tx["kind"]) => Object.entries(tx.filter(x => x.kind === kind).reduce<Record<string, number>>((a, x) => ({ ...a, [key(x)]: (a[key(x)] ?? 0) + n(x.amount) }), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, ugx(v)]);
  const budgets = of(data.recs, "Budget").filter(b => String(b.Month) >= p.from.slice(0, 7) && String(b.Month) <= p.to.slice(0, 7) && chosen.some(d => d.name === b.Department));
  return (<>
    <Card><div className="flex flex-wrap gap-2 print:hidden">
      <select className={`${input} !w-auto`} value={months} onChange={e => setMonths(+e.target.value)}><option value={1}>Monthly</option><option value={3}>Quarterly</option><option value={12}>Annual</option></select>
      <input type="month" className={`${input} !w-auto`} value={month} onChange={e => setMonth(e.target.value)} />
      <select className={`${input} !w-auto`} value={dept} onChange={e => setDept(e.target.value)}><option value="">Whole farm</option>{depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <button className={btn} onClick={() => print()}>Print / PDF</button></div>
      <p className="mt-3">{p.from.slice(0, 7)} to {p.to.slice(0, 7)}: income <b>{ugx(t.income)}</b>, expenditure <b>{ugx(t.expense)}</b>, profit <b>{ugx(t.income - t.expense)}</b></p></Card>
    <Card title="Profit and loss by department"><Table head={["Department", "Income", "Expenditure", "Profit"]} rows={rows.map(r => [r.name, ugx(r.income), ugx(r.expense), ugx(r.profit)])} /></Card>
    <Card title="Expense report by category"><Table head={["Category", "Amount"]} rows={group(x => x.category || "Uncategorised", "expense")} /></Card>
    <Card title="Income by category"><Table head={["Category", "Amount"]} rows={group(x => x.category || "Uncategorised", "income")} /></Card>
    <Card title="Money by payment method"><Table head={["Method", "Received"]} rows={group(x => x.payment_method || "Not stated", "income")} /><Table head={["Method", "Paid out"]} rows={group(x => x.payment_method || "Not stated", "expense")} /></Card>
    <Card title="Salaries report"><Table head={["Date", "Employee", "Department", "Gross", "Deductions", "Net pay"]} rows={dated("Salaries & wages", "Pay date").filter(s => !dept || (s.Department || "General Administration") === chosen[0]?.name).map(s => [s["Pay date"], s["Employee name"], s.Department, ugx(n(s["Basic pay"]) + n(s.Allowances)), ugx(n(s.Deductions)), ugx(netPay(s))])} /></Card>
    <Card title="Budget against actual spending"><Table head={["Month", "Department", "Category", "Budget", "Actual", "Left"]} rows={budgets.map(b => {
      const id = depts.find(d => d.name === b.Department)?.id, spent = data.tx.filter(x => x.kind === "expense" && x.department_id === id && x.entry_date.startsWith(String(b.Month)) && (!b.Category || x.category === b.Category)).reduce((a, x) => a + n(x.amount), 0);
      return [b.Month, b.Department, b.Category || "All", ugx(n(b.Budget)), ugx(spent), ugx(n(b.Budget) - spent)]; })} /></Card>
  </>);
}
