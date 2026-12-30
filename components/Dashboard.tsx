"use client";
import { useEffect, useState } from "react";
import { all } from "@/lib/supabase";
import { animals, departments, liabilities, of, owed, assetValue, stock, totals, ugx, type Rec, type Tx } from "@/lib/calc";
import { Card, Stat, Table, useAction, type Dept } from "./ui";
export default function Dashboard({ depts }: { depts: Dept[] }) {
  const [d, setD] = useState<{ tx: Tx[]; recs: Rec[] }>();
  const { run, note } = useAction();
  useEffect(() => { run(async () => setD({ tx: await all<Tx>("transactions"), recs: await all<Rec>("records") }), ""); }, []);
  if (!d) return note ?? <p>Loading…</p>;
  const t = totals(d.tx), count = Object.entries(animals(d.recs)).filter(([, v]) => v > 0), max = Math.max(1, ...count.map(c => c[1]));
  return (<>
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat tone="green" label="Sales" value={ugx(t.sales)} /><Stat label="Income" value={ugx(t.income)} /><Stat label="Expenditure" value={ugx(t.expense)} /><Stat tone="green" label="Profit" value={ugx(t.profit)} />
      <Stat label="Assets (after depreciation)" value={ugx(of(d.recs, "Asset register").reduce((a, x) => a + assetValue(x), 0))} />
      <Stat label="Stock value" value={ugx(stock(d.recs).reduce((a, x) => a + x.value, 0))} />
      <Stat tone="yellow" label="Customers owe" value={ugx(owed(d.recs))} /><Stat label="Farm owes" value={ugx(liabilities(d.recs))} />
      <Stat tone="yellow" label="👥 Staff" value={of(d.recs, "Staff register").filter(s => s.Status !== "Exited").length} />
    </div>
    <Card title="Birds, animals and plants">{count.length ? count.map(([name, v]) => <div key={name} className="my-1 flex items-center gap-2 text-sm"><span className="w-28 shrink-0">{name}</span><i className="h-4 min-w-1 rounded bg-green-800" style={{ width: `${(v / max) * 65}%` }} /><b>{v.toLocaleString()}</b></div>) : <p className="text-sm text-slate-500">Add them under Livestock & plants or Broiler batches.</p>}</Card>
    <Card title="Departments (all records to date)"><Table head={["Department", "Income", "Expenditure", "Profit"]} rows={departments(d.tx, of(d.recs, "Internal transfer"), depts).map(x => [x.name, ugx(x.income), ugx(x.expense), <b key="p" className={x.profit < 0 ? "text-red-700" : "text-green-800"}>{ugx(x.profit)}</b>])} /></Card>
  </>);
}
