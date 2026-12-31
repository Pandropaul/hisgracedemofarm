import test from "node:test";
import assert from "node:assert/strict";
import { totals, period, departments, stock, batches, assetValue, netPay, owed, animals, cashFlow, age, breeding, lots, plots, type Tx, type Rec } from "../lib/calc.ts";
import { readFileSync } from "node:fs";
import { OTHER_FORMS, dateRange, needed, PAGES, visible, isBird, lists, nextBatch } from "../lib/forms.ts";
import { farmTips, season, feedWarning, taskTips, weatherTips, type Forecast } from "../lib/advice.ts";
const tx = (kind: "income" | "expense", amount: number, department_id = 1) => ({ kind, amount, department_id, product_id: null, category: kind === "income" ? "Sales" : null }) as Tx;
const r = (form: string, data: Rec["data"]) => ({ id: "x", form, data }) as Rec;
test("totals", () => assert.deepEqual(totals([tx("income", 50000), tx("expense", 20000)]), { income: 50000, expense: 20000, profit: 30000, sales: 50000 }));
test("periods", () => { assert.deepEqual(period("2026-05", 3), { from: "2026-04-01", to: "2026-06-31" }); assert.equal(period("2026-12", 12).from, "2026-01-01"); });
test("transfers move value between departments", () => {
  const d = departments([], [{ Crop: "Maize", Quantity: 10, "Unit cost": 500, "Receiving department": "Cattle" }], [{ id: 1, name: "Maize Production" }, { id: 2, name: "Cattle" }]);
  assert.equal(d[0].profit, 5000); assert.equal(d[1].profit, -5000);
});
test("stock on hand and value", () => { const [s] = stock([r("Stock in", { Item: "Feed", Quantity: 10, Cost: 1000 }), r("Stock out", { Item: "feed ", Quantity: 4 })]); assert.equal(s.qty, 6); assert.equal(s.value, 600); });
test("broiler batch and bird count", () => {
  const recs = [r("Broiler batch", { "Batch code": "B1", "Chicks placed": 100 }), r("Batch activity", { "Batch code": "b1", Activity: "Feed", Amount: 960000 }), r("Batch activity", { "Batch code": "B1", Activity: "Death", Birds: 4 }), r("Batch activity", { "Batch code": "B1", Activity: "Sale", Birds: 90, Amount: 1440000 })];
  const [b] = batches(recs); assert.equal(b.alive, 6); assert.equal(b.profit, 480000); assert.equal(b.mortality, 4); assert.equal(b.costPerBird, 10000); assert.equal(animals(recs).Broilers, 6);
});
test("depreciation, pay, debts", () => {
  assert.equal(assetValue({ Cost: 1000, "Salvage value": 200, "Useful life (years)": 4, "Purchase date": "2020-01-01" }, "2026-01-01"), 200);
  assert.equal(netPay({ "Basic pay": 500000, Allowances: 50000, Deductions: 30000 }), 520000);
  assert.equal(owed([r("Customers & debts", { Invoiced: 160000, Paid: 100000 })]), 60000);
});

test("pending expenses and loans stay out of profit; cash flow balances", () => {
  const e = (kind: "income" | "expense", amount: number, entry_date: string, more: Partial<Tx> = {}) => ({ kind, amount, entry_date, ...more }) as Tx;
  const list = [e("income", 1000, "2026-11-10"), e("income", 500, "2026-12-01"), e("expense", 200, "2026-12-02"), e("expense", 900, "2026-12-03", { status: "pending" }), e("income", 3000, "2026-12-04", { category: "Loan received" }), e("income", 700, "2026-12-05", { payment_method: "Credit" })];
  assert.equal(totals(list).profit, 1000 + 500 - 200 + 700);
  const c = cashFlow(list, { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(c.opening, 1000); assert.equal(c.operating.total, 300); assert.equal(c.financing.total, 3000); assert.equal(c.closing, 4300);
});
test("age", () => { assert.equal(age("2000-12-31", "2026-12-30"), 25); assert.equal(age("2000-12-30", "2026-12-30"), 26); });
test("suggestions come from records", () => {
  const recs = [r("Broiler batch", { "Batch code": "B1", "Chicks placed": 100, "Date placed": "2026-11-15" }), r("Stock in", { Item: "Mash", Quantity: 10, "Reorder level": 12 }), r("Customers & debts", { "Buyer name": "Ann", Invoiced: 10, Paid: 0, "Due date": "2026-12-01" })];
  const t = farmTips(recs, "2026-12-30").map(x => x.title);
  assert.ok(t.includes("Sell batch B1")); assert.ok(t.includes("Restock Mash")); assert.ok(t.includes("Follow up Ann"));
  assert.deepEqual(season(12).map(x => x.month), ["December", "January", "February"]);
});

test("batch cost adds bird cost, stock used and marked entries; pending ones wait", () => {
  const recs = [r("Broiler batch", { "Batch code": "LY-001", "Bird type": "Layers", "Chicks placed": 50, "Cost per bird": 4000, "Date placed": "2026-12-01" }), r("Stock in", { Item: "Mash", Quantity: 100, Cost: 200000 }), r("Stock out", { Item: "Mash", Quantity: 10, Batch: "LY-001" })];
  const e = (kind: "income" | "expense", amount: number, more: Partial<Tx> = {}) => ({ kind, amount, batch: "ly-001", source_record: null, ...more }) as Tx;
  const [b] = batches(recs, [e("expense", 30000), e("expense", 99, { status: "pending" }), e("expense", 200000, { source_record: "x" }), e("income", 60000, { birds: 5 })], "2026-12-31");
  assert.equal(b.cost, 200000 + 20000 + 30000); assert.equal(b.alive, 45); assert.equal(b.sales, 60000); assert.equal(b.age, 30);
});
test("batch numbers and animal lists", () => {
  assert.equal(nextBatch("Layers", ["LY-002", "BR-009"]), "LY-003"); assert.equal(nextBatch("Ostrich", []), "OS-001");
  assert.ok(!lists("animal").some(isBird)); assert.ok(!["breed", "breedcattle", "breedgoat", "breedpig"].flatMap(lists).some(isBird));
});

test("births and young count per animal, by sex", () => {
  const recs = [r("Birth record", { "Mother tag": "g-1", Date: "2026-05-01", "Born alive": 2, Males: 1, Females: 1 }), r("Birth record", { "Mother tag": "G-1", Date: "2026-11-01", "Born alive": 3, Females: 1, "Born dead": 1 }), r("Birth record", { "Mother tag": "G-2", Date: "2026-11-01", "Born alive": 9 })];
  const b = breeding(recs, { "Tag number": "G-1", "Earlier births": 2, "Earlier young, male": 1, "Earlier young, female": 2 });
  assert.deepEqual([b.births, b.young, b.male, b.female, b.unknown, b.dead, b.last], [4, 8, 2, 4, 2, 1, "2026-11-01"]);
});
test("season follows the place", () => {
  const north = { name: "Gulu", lat: 2.77, lon: 32.3 }, name = (m: number, p?: typeof north) => season(m, 1, p)[0].name;
  assert.equal(name(7), "Dry season"); assert.equal(name(7, north), "Main rains"); assert.equal(name(12, north), "Dry season");
  assert.equal(season(1, 1, { ...north, rain: [200, 200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] })[0].name, "Rains begin");
});
test("tasks move away from rain", () => {
  const f: Forecast = { time: ["2026-12-31", "2027-01-01", "2027-01-02"], weather_code: [61, 61, 1], temperature_2m_max: [25, 25, 25], temperature_2m_min: [12, 18, 18], precipitation_probability_max: [80, 90, 5], precipitation_sum: [9, 9, 0] };
  const t = taskTips([{ id: "t", form: "Task", data: { Title: "Spray crops", Status: "To do", "Due date": "2027-01-01" } }, { id: "u", form: "Task", data: { Title: "Collect eggs", Status: "To do", "Due date": "2027-01-01" } }], f);
  assert.equal(t.length, 1); assert.deepEqual(t[0].move, { id: "t", to: "2027-01-02" }); assert.ok(weatherTips(f).some(x => /warm/.test(x.title)));
});
test("fields appear when they apply", () => {
  const show = (v: Record<string, string>) => PAGES["Livestock & plants"]["Animal register"].filter(f => visible("Animal register", f, v)).map(f => f.name);
  assert.ok(!show({}).includes("Pregnant")); assert.ok(show({ Sex: "Female" }).includes("Earlier young, male")); assert.ok(show({ Sex: "Female", Pregnant: "Yes" }).includes("Expected birth")); assert.ok(show({ Sex: "Male" }).includes("Castrated"));
});

test("the database asks for the same fields as the forms", () => {
  const sql = readFileSync(new URL("../supabase/009_rules.sql", import.meta.url), "utf8"), q = (x: string) => "'" + x.replace(/'/g, "''") + "'";
  const all: Record<string, string[]> = { ...OTHER_FORMS };
  for (const p of Object.values(PAGES)) for (const [k, fs] of Object.entries(p)) all[k] = fs.filter(f => f.required && visible(k, f, {})).map(f => f.name);
  for (const [k, v] of Object.entries(all)) assert.ok(sql.includes(`when ${q(k)} then array[${v.map(q).join(",")}]::text[]`), k);
});
test("lots, feed conversion, culls and withdrawal", () => {
  const recs = [r("Broiler batch", { "Batch code": "B", "Bird type": "Broilers", "Chicks placed": 100, "Date placed": "2026-12-01" }), r("Batch activity", { "Batch code": "B", Activity: "Cull", Birds: 5, Date: "2026-12-10" }), r("Batch activity", { "Batch code": "B", Activity: "Weighing", "Average weight (kg)": 2, Date: "2026-12-30" }), r("Batch activity", { "Batch code": "B", Activity: "Sale", Birds: 45, "Total weight (kg)": 100, Amount: 1, Date: "2026-12-30" }),
    r("Batch activity", { "Batch code": "B", Activity: "Medicine", "Withdrawal days": 7, Date: "2026-12-28" }), r("Stock in", { Item: "Finisher", Category: "Feed", Unit: "kg", Quantity: 500, "Lot number": "L2", "Expiry date": "2027-05-01" }), r("Stock in", { Item: "Finisher", Category: "Feed", Unit: "kg", Quantity: 10, "Lot number": "L1", "Expiry date": "2027-01-01" }), r("Stock out", { Item: "finisher", Quantity: 400, Batch: "b", "Lot number": "l2" })];
  const [b] = batches(recs); assert.equal(b.alive, 50); assert.equal(b.kg, 200); assert.equal(b.fcr, 2); assert.equal(b.withdrawal, "2027-01-04");
  assert.deepEqual(lots(recs, "Finisher").map(l => [l.lot, l.qty]), [["L1", 10], ["L2", 100]]);
  assert.equal(batches([r("Broiler batch", { "Batch code": "P", Stage: "Planned", "Chicks placed": 9, "Cost per bird": 5 })])[0].cost, 0);
});
test("feed warnings and plots", () => {
  assert.ok(feedWarning("Broilers", 35, "Broiler starter")); assert.equal(feedWarning("Broilers", 10, "Broiler starter"), ""); assert.ok(feedWarning("Layers", 40, "Layers mash")); assert.equal(feedWarning("Ducks", 1, "Finisher"), "");
  const p = plots([r("Plot", { "Plot name": "A" }), r("Harvest plan", { Field: "B", Crop: "Maize", Stage: "Harvesting" })], [{ kind: "expense", amount: 5, block: "b" } as Tx]); assert.deepEqual(p.map(x => [x.stage, x.cost]), [["Fallow", 0], ["Harvesting", 5]]);
});
test("birth dates: past for old births, future for expected ones", () => {
  const f = (name: string) => PAGES["Livestock & plants"]["Animal register"].find(x => x.name === name)!, v = { Sex: "Female", Pregnant: "Yes", "Earlier births": "1", "Date of birth": "2022-01-01" };
  assert.deepEqual(dateRange("Animal register", f("Expected birth"), v, "2026-12-31"), { min: "2026-12-31" }); assert.deepEqual(dateRange("Animal register", f("Last birth"), v, "2026-12-31"), { max: "2026-12-31", min: "2022-01-01" }); assert.deepEqual(dateRange("Animal register", f("Date of birth"), v, "2026-12-31"), { max: "2026-12-31" });
  assert.ok(visible("Animal register", f("Last birth"), v)); assert.ok(needed("Stock in", { name: "Lot number", type: "text" }, { Category: "Pesticides" }));
});
