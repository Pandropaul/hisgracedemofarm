import test from "node:test";
import assert from "node:assert/strict";
import { totals, period, departments, stock, batches, assetValue, netPay, owed, animals, type Tx, type Rec } from "../lib/calc.ts";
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
