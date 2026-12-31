"use client";
import { breedsFor, dateRange, isBird, lists, named, needed, NO_BATCH, NO_PLOT, type Field as F } from "@/lib/forms";
import { lots, stock, today, type Rec } from "@/lib/calc";
import type { Picks } from "@/lib/picks";
import { TARGETS } from "./Adder";
import { Box, Combo, DateInput, Field, input, type Dept } from "./ui";
export const money = /^(Cost|Cost per bird|Unit cost|Amount|Basic pay|Allowances|Deductions|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary|Value per unit)$/;
export function fieldOptions(f: F, form: string, depts: Dept[], picks: Picks, recs: Rec[], full: boolean, v: Record<string, string> = {}) {
  const birds = (picks.batchcode ?? []).some(b => b === v["Animal or batch"]);
  const key = f.options === "breed" ? breedsFor(v["Animal type"] ?? "") : f.options === "vaccine" && v["Animal or batch"] ? (birds ? "vaccinebird" : "vaccineanimal") : f.options!, own: Record<string, string[]> = { dept: depts.map(d => d.name), item: [...(picks.item ?? []), ...lists("items")], instock: full ? stock(recs).filter(s => s.qty > 0).map(s => s.item) : picks.item ?? [], asset: [...(picks.asset ?? []), ...lists("assets")], ownasset: picks.asset ?? [], house: [...(picks.house ?? []), ...(picks.house?.length ? [] : lists("house"))], block: [...(picks.block ?? []), ...(picks.block?.length ? [] : lists("block"))], mother: recs.filter(r => r.form === "Animal register" && r.data.Sex === "Female").map(r => String(r.data["Tag number"])), tagbatch: [...(picks.tag ?? []), ...(picks.batchcode ?? [])] };
  const used = f.strict ? [] : recs.filter(r => r.form === form).map(r => String(r.data[f.name] ?? "").trim());
  if (f.options === "lot") return lots(recs, v.Item ?? "").map(l => l.lot).filter(Boolean);
  if (f.name === "Block" && /^Stock/.test(form)) return [...(picks.block ?? []), ...lists("block").filter(b => !picks.block?.length), NO_PLOT];
  if (f.options === "tagbatch") return [...(picks.tag ?? []), ...(picks.batchcode ?? [])];
  if (f.name === "Batch") return [...(picks.batchcode ?? []), NO_BATCH];
  return [...new Set([...(own[key] ?? picks[key] ?? []), ...(own[key] ? [] : lists(key)), ...used])].filter(x => x && !(key === "animal" && isBird(x)));
}
/** One input per field; dropdowns can open the menu item where a new choice belongs. */
export default function RecordFields({ form, spec, value, change, options, errors = {}, was = {} }: { errors?: Record<string, string>; was?: Record<string, string>; form: string; spec: F[]; value: (f: F) => string; change: (name: string, v: string) => void; options: (f: F) => string[] }) {
  const v = Object.fromEntries(spec.map(f => [f.name, value(f)]));
  return <>{spec.map(f => { const must = needed(form, f, v), label = named(f.name) + (money.test(f.name) ? " (UGX)" : "") + (must ? " *" : ""), key = form + f.name, error = errors[f.name];
    return f.options ? <Box key={key} label={label} error={error}><Combo label={named(f.name)} strict={f.strict} required={must} kind={TARGETS[f.options]?.form === form ? undefined : f.options} value={value(f)} onChange={x => change(f.name, x)} options={options(f)} /></Box>
      : <Field key={key} label={label} error={error}>{f.type === "date" ? <DateInput required={must} value={value(f)} was={was[f.name]} onChange={x => change(f.name, x)} {...dateRange(form, f, v, today())} /> : <input className={input} required={must} type={f.name === "Month" ? "month" : f.type} {...(f.type === "number" ? { min: 0 } : {})} step={f.type === "number" ? "any" : undefined} value={value(f)} onChange={e => change(f.name, e.target.value)} />}</Field>; })}</>;
}
