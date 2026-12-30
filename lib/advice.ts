import { batches, days, inPeriod, n, of, stock, type Rec, type Tx } from "./calc.ts";
export type Forecast = { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[]; precipitation_sum: number[] };
export type Sky = "sun" | "cloud" | "rain" | "storm";
export const sky = (code: number): Sky => code >= 95 ? "storm" : code >= 51 ? "rain" : code >= 2 ? "cloud" : "sun";
export const skyName = { sun: "Sunny", cloud: "Cloudy", rain: "Rain", storm: "Thunderstorms" };
const MONTHS = "January,February,March,April,May,June,July,August,September,October,November,December".split(",");
/** Usual pattern around Kampala: rains March to May and September to November. */
const PLAN: [string, Sky, string[]][] = [
  ["Dry season", "sun", ["Sun-dry coffee, maize and beans on clean tarpaulins", "Mulch bananas and coffee to hold moisture", "Repair buildings, fences and water tanks"]],
  ["Dry, rains approaching", "cloud", ["Clear and plough fields for first-season planting", "Buy maize and bean seed and fertiliser", "Clean drainage channels and gutters"]],
  ["First rains begin", "rain", ["Plant maize and beans as soon as the rains settle", "Transplant coffee, fruit and tree seedlings", "Keep poultry litter dry"]],
  ["Main rains", "rain", ["Weed and top-dress maize", "Scout for pests such as fall armyworm", "Deworm goats and cattle"]],
  ["Rains easing", "rain", ["Finish second weeding", "Fill water tanks before the dry months", "Watch coffee and bananas for disease"]],
  ["Dry season begins", "sun", ["Harvest beans and early maize", "Cut and ensile maize for silage", "Prepare drying space and storage sacks"]],
  ["Dry season", "sun", ["Dry and store maize well before milling", "Mulch and irrigate the urban garden", "Make hay and silage for livestock"]],
  ["Dry, rains approaching", "cloud", ["Prepare land for second-season planting", "Buy seed and fertiliser early", "Repair poultry house roofs"]],
  ["Second rains begin", "rain", ["Plant second-season maize and beans", "Plant bananas and fruit trees", "Vaccinate poultry before the wet months"]],
  ["Main rains", "rain", ["Weed and top-dress crops", "Keep animal housing dry and check for foot rot", "Control ticks"]],
  ["Rains easing", "rain", ["Begin picking ripe coffee", "Store rainwater", "Plan broiler batches for festive sales"]],
  ["Dry season begins", "sun", ["Harvest and sun-dry coffee, maize and beans", "Sell broilers and goats for the festive season", "Mulch bananas"]]
];
export const season = (month: number, count = 3) => Array.from({ length: count }, (_, i) => { const m = (month - 1 + i) % 12; return { month: MONTHS[m], name: PLAN[m][0], sky: PLAN[m][1], jobs: PLAN[m][2] }; });
export type Tip = { icon: string; title: string; why: string; priority: "High" | "Medium" | "Low"; dept?: string };
export function weatherTips(f: Forecast): Tip[] {
  const wet = f.time.filter((_, i) => i < 3 && f.precipitation_probability_max[i] >= 60), dry = f.precipitation_probability_max.slice(0, 5).every(p => p < 40), hot = Math.max(...f.temperature_2m_max.slice(0, 3)) >= 31, heavy = f.precipitation_sum.slice(0, 3).some(x => x >= 20);
  return [
    ...(wet.length ? [{ icon: "🌧️", title: "Cover drying coffee and grain", why: `Rain is likely on ${wet.join(", ")}. Delay spraying too.`, priority: "High" as const }] : []),
    ...(heavy ? [{ icon: "💧", title: "Open drainage channels", why: "20 mm or more of rain is forecast in one day.", priority: "Medium" as const }] : []),
    ...(dry ? [{ icon: "☀️", title: "Good days for sun-drying", why: "Low chance of rain for the next 5 days. Water the garden and nursery.", priority: "Medium" as const }] : []),
    ...(hot ? [{ icon: "🌡️", title: "Give birds extra water and air", why: "31°C or more is forecast.", priority: "High" as const, dept: "Poultry" }] : [])
  ];
}
/** Suggestions worked out from the farm's own records. */
export function farmTips(recs: Rec[], today: string, tx: Tx[] = []): Tip[] {
  const tips: Tip[] = [], live = new Map(batches(recs, tx, today).map(b => [b.code, b]));
  for (const b of of(recs, "Broiler batch")) { const x = live.get(String(b["Batch code"])), age = days(String(b["Date placed"]), today); if (!x?.alive) continue;
    if (/broiler/i.test(x.bird) && age >= 40) tips.push({ icon: "🐔", title: `Sell batch ${x.code}`, why: `${x.alive} birds are ${age} days old.`, priority: "High", dept: "Poultry" });
    if (/layer/i.test(x.bird) && age >= 119 && age <= 140) tips.push({ icon: "🥚", title: `Move batch ${x.code} to layers mash`, why: `The birds are ${age} days old and close to laying.`, priority: "Medium", dept: "Poultry" });
    if (x.mortality > 5) tips.push({ icon: "⚠️", title: `Check batch ${x.code} with a vet`, why: `${x.mortality.toFixed(1)}% of the birds have died.`, priority: "High", dept: "Poultry" }); }
  const level: Record<string, number> = {}; for (const d of of(recs, "Stock in")) if (d["Reorder level"]) level[String(d.Item).trim().toLowerCase()] = n(d["Reorder level"]);
  for (const s of stock(recs)) { const l = level[s.item.toLowerCase()]; if (l != null ? s.qty <= l : s.bought > 0 && s.qty <= s.bought * 0.15) tips.push({ icon: "🌽", title: `Restock ${s.item}`, why: `${s.qty} ${s.unit} left.`, priority: s.qty <= 0 ? "High" : "Medium" }); }
  for (const h of of(recs, "Vaccination & deworming")) { const due = String(h["Next due"] ?? ""); if (due && days(today, due) <= 7 && !of(recs, "Vaccination & deworming").some(o => o["Animal or batch"] === h["Animal or batch"] && o["Vaccine or drug"] === h["Vaccine or drug"] && String(o.Date) > String(h.Date))) tips.push({ icon: "💉", title: `${h["Vaccine or drug"]} for ${h["Animal or batch"]}`, why: due < today ? `Was due on ${due}.` : `Due on ${due}.`, priority: due < today ? "High" : "Medium" }); }
  for (const c of of(recs, "Customers & debts")) { const left = n(c.Invoiced) - n(c.Paid); if (left > 0 && c["Due date"] && String(c["Due date"]) < today) tips.push({ icon: "📞", title: `Follow up ${c["Buyer name"]}`, why: `UGX ${left.toLocaleString("en-US")} was due on ${c["Due date"]}.`, priority: "Medium" }); }
  for (const h of of(recs, "Harvest plan")) { const left = days(today, String(h["Expected harvest"])); if (!h["Harvested on"] && left <= 14) tips.push({ icon: "🌾", title: `Prepare to harvest ${h.Crop}`, why: left < 0 ? `${h.Field}: expected ${-left} days ago.` : `${h.Field}: ${left} days left.`, priority: left <= 3 ? "High" : "Medium" }); }
  const month = today.slice(0, 7); if (!of(recs, "Production record").some(d => inPeriod(String(d.Date), { from: month + "-01", to: month + "-31" }))) tips.push({ icon: "📝", title: "Record this month's production", why: "No eggs, milk or crops are recorded this month.", priority: "Low" });
  const rank = { High: 0, Medium: 1, Low: 2 }; return tips.sort((a, b) => rank[a.priority] - rank[b.priority]);
}
