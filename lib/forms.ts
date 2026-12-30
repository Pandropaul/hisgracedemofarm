export type Field = { name: string; type: "text" | "number" | "date"; options?: string; required?: boolean };
const L: Record<string, string> = {
  animal: "Chicken,Goat,Cow,Bull,Calf,Piglet,Pig", move: "Opening Balance,Birth,Purchase,Death,Sale,Transfer In,Transfer Out",
  plant: "Coffee,Banana,Pineapple,Passion fruit,Pawpaw,Mango,Avocado,Orange,Jackfruit,Breadfruit,Guava",
  cat: "Feed,Veterinary/Medicine,Seeds/Seedlings,Fertiliser/Manure,Packaging,Tools/Equipment", crop: "Maize,Beans",
  product: "Silage,Maize Bran,Broken Maize,Maize Flour,Bean Flour", cond: "Good,Fair,Needs Repair,Disposed",
  role: "Manager,Farm worker,Intern", status: "Active,On Leave,Exited,Contract", pay: "Cash,Mobile Money,Bank",
  batch: "Chicks,Feed,Medicine,Other cost,Death,Sale"
};
export const lists = (key: string) => (L[key] ?? "").split(",");
// "Name:type"; # number, * required, @list
const f = (spec: string): Field[] => spec.split(",").map(s => {
  const [a, options] = s.split("@"), required = a.includes("*"), num = a.includes("#");
  const [name, type] = a.replace(/[#*]/g, "").split(":");
  return { name, options, required, type: num ? "number" : type === "date" ? "date" : "text" };
});
export const PAGES: Record<string, Record<string, Field[]>> = {
  "Broiler batches": { "Broiler batch": f("Batch code*,Date placed*:date,Chicks placed#*"), "Batch activity": f("Batch code*@batchcode,Date*:date,Activity*@batch,Birds#,Amount#,Notes") },
  "Livestock & plants": { "Livestock movement": f("Date*:date,Animal type*@animal,Movement*@move,Quantity#*,Tag or batch"), "Plant register": f("Plant*@plant,Quantity#*,Block,Date:date"), "Crop production": f("Date*:date,Crop*@crop,Activity,Area (acres)#,Quantity#"), "Tree nursery record": f("Date*:date,Species*@plant,Activity,Quantity#"), "Production record": f("Date*:date,Department@dept,Product*,Quantity#*,Unit") },
  "Animal health": { "Health record": f("Animal tag or batch*,Date*:date,Symptoms,Treatment,Vet"), "Vaccination & deworming": f("Animal or batch*,Vaccine or drug*,Date*:date,Next due:date") },
  "Stock & transfers": { "Stock in": f("Date*:date,Item*,Category@cat,Quantity#*,Unit,Cost#"), "Stock out": f("Date*:date,Item*@item,Quantity#*,Department@dept,Batch"), "Internal transfer": f("Date*:date,Crop*@crop,Product*@product,Quantity#*,Unit cost#*,Receiving department*@dept"), "Crop processing": f("Date*:date,Crop*@crop,Input quantity#,Processed product@product,Output quantity#") },
  "Assets": { "Asset register": f("Description*,Department@dept,Purchase date*:date,Cost#*,Salvage value#,Useful life (years)#,Condition@cond"), "Maintenance": f("Asset*,Date*:date,Work done,Cost#") },
  "Payroll": { "Salaries & wages": f("Pay date*:date,Employee name*,Department@dept,Pay period,Basic pay#*,Allowances#,Deductions#,Payment method@pay"), "Staff register": f("Full name*,Position@role,Phone,Start date:date,Status@status,Monthly salary#") },
  "Farm registers": { "Customers & debts": f("Buyer name*,Phone,Invoiced#*,Paid#"), "Liability": f("Date*:date,Lender or supplier*,Original amount#*,Repaid#,Due date:date"), "Budget": f("Month*,Department*@dept,Category,Budget#*") }
};
export const CATEGORIES = "Sales,Animal Purchase,Feed,Seeds/Seedlings,Fertiliser/Manure,Veterinary/Medicine,Labor/Wages,Transport,Utilities,Repairs/Maintenance,Training,Accommodation,Meals,Equipment,Tax,Other".split(",");
export const METHODS = "Cash,Mobile Money,Bank,Credit,Other".split(",");
