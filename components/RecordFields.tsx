"use client";
import { lists, type Field as F } from "@/lib/forms";
import { stock, type Rec } from "@/lib/calc";
import type { Picks } from "@/lib/picks";
import { TARGETS } from "./Adder";
import { Box, Combo, Field, input, type Dept } from "./ui";
export const money = /^(Cost|Unit cost|Amount|Basic pay|Allowances|Deductions|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary)$/;
export function fieldOptions(f: F, form: string, depts: Dept[], picks: Picks, recs: Rec[], full: boolean) {
  const key = f.options!, own: Record<string, string[]> = { dept: depts.map(d => d.name), item: [...(picks.item ?? []), ...lists("items")], instock: full ? stock(recs).filter(s => s.qty > 0).map(s => s.item) : picks.item ?? [], asset: [...(picks.asset ?? []), ...lists("assets")], ownasset: picks.asset ?? [], tagbatch: [...(picks.tag ?? []), ...(picks.batchcode ?? [])] };
  const used = f.strict ? [] : recs.filter(r => r.form === form).map(r => String(r.data[f.name] ?? "").trim());
  return [...new Set([...(own[key] ?? picks[key] ?? []), ...(own[key] ? [] : lists(key)), ...used])].filter(Boolean);
}
/** One input per field; dropdowns can open the menu item where a new choice belongs. */
export default function RecordFields({ form, spec, value, change, options }: { form: string; spec: F[]; value: (f: F) => string; change: (name: string, v: string) => void; options: (f: F) => string[] }) {
  return <>{spec.map(f => { const label = f.name + (money.test(f.name) ? " (UGX)" : "") + (f.required ? " *" : ""), key = form + f.name;
    return f.options ? <Box key={key} label={label}><Combo label={f.name} strict={f.strict} required={f.required} kind={TARGETS[f.options]?.form === form ? undefined : f.options} value={value(f)} onChange={x => change(f.name, x)} options={options(f)} /></Box>
      : <Field key={key} label={label}><input className={input} required={f.required} type={f.name === "Month" ? "month" : f.type} min={f.type === "number" ? 0 : undefined} step={f.type === "number" ? "any" : undefined} value={value(f)} onChange={e => change(f.name, e.target.value)} /></Field>; })}</>;
}
