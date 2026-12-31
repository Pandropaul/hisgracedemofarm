export type Field = { name: string; type: "text" | "number" | "date" | "email" | "tel"; options?: string; required?: boolean; strict?: boolean };
const L: Record<string, string> = {
  animal: "Goat,Sheep,Cow,Bull,Heifer,Calf,Pig,Sow,Boar,Piglet,Rabbit",
  yesno: "Yes,No", colour: "Black,White,Brown,Black and white,Brown and white,Grey,Red,Spotted",
  bird: "Broilers,Layers,Kuroilers,Ducks,Turkeys,Local chicken,Guinea fowl,Geese,Quails",
  move: "Opening Balance,Birth,Purchase,Death,Sale,Transfer In,Transfer Out",
  breed: "Friesian,Jersey,Ankole,Boran,Boer,Mubende goat,Small East African,Large White,Landrace,Duroc,Cross breed,Local",
  breedcattle: "Friesian,Jersey,Guernsey,Ankole,Boran,Sahiwal,Cross breed,Local", breedgoat: "Boer,Mubende goat,Small East African,Saanen,Toggenburg,Kigezi,Cross breed,Local", breedpig: "Large White,Landrace,Duroc,Camborough,Hampshire,Cross breed,Local",
  breedbird: "Cobb 500,Ross 308,Arbor Acres,ISA Brown,Lohmann Brown,Hy-Line,Kuroiler,Rainbow Rooster,Sasso,Pekin,Muscovy,Local", sex: "Male,Female",
  plant: "Coffee (Robusta),Coffee (Arabica),Banana (Matooke),Banana (Bogoya),Banana (Ndiizi),Pineapple,Passion fruit,Pawpaw,Mango,Avocado,Orange,Lemon,Jackfruit,Breadfruit,Guava,Soursop,Pomegranate,Starfruit,Cassava,Sweet potato,Sugar cane,Napier grass",
  block: "Block A,Block B,Block C,Block D,Garden,Nursery bed",
  crop: "Maize,Beans", anycrop: "Maize,Beans,Coffee,Matooke,Tomatoes,Cabbage,Onions,Sukuma wiki,Nakati,Pineapple,Cassava,Sweet potatoes,Napier grass",
  cropact: "Land preparation,Seed selection,Planting,Fertiliser application,Weeding,Spraying,Top dressing,Mulching,Pruning,Irrigation,Harvesting,Drying,Shelling,Storage",
  nursery: "Potting,Sowing,Grafting,Watering,Produced,Purchased,Sale,Distribution,Loss", produce: "Eggs,Milk,Coffee,Matooke,Vegetables,Fruits,Manure,Honey",
  cat: "Feed,Veterinary/Medicine,Seeds/Seedlings,Fertiliser/Manure,Pesticides,Packaging,Tools/Equipment,Fuel,Farm produce", unit: "kg,g,litres,ml,bags,sacks,trays,pieces,bottles,boxes,bunches,tonnes",
  items: "Layers mash,Broiler starter,Broiler finisher,Growers mash,Dairy meal,Pig feed,Maize bran,Mineral lick,Vaccine,Dewormer,Acaricide,Antibiotic,DAP fertiliser,Urea,NPK,Maize seed,Bean seed,Pesticide,Herbicide,Sacks",
  product: "Silage,Maize Bran,Broken Maize,Maize Flour,Whole Grain,Bean Grain,Bean Flour", cond: "New,Good,Fair,Needs Repair,Disposed",
  assets: "Land,Farm house,Poultry house,Cattle kraal,Pig sty,Goat shed,Store,Tractor,Pickup truck,Motorcycle,Wheelbarrow,Maize mill,Chaff cutter,Water tank,Water pump,Generator,Solar system,Spray pump,Milking equipment,Feeders and drinkers,Incubator,Fence,Computer,Phone",
  assetcat: "Land,Buildings,Vehicles,Machinery,Tools,Furniture,Electronics,Water and power", work: "Service,Repair,Replacement of parts,Cleaning,Painting,Inspection",
  role: "Farm manager,Supervisor,Accountant,Cashier,Storekeeper,Veterinary officer,Agronomist,Field worker,Herdsman,Poultry attendant,Driver,Security guard,Cook,Intern",
  status: "Active,On Leave,Contract,Exited", contract: "Permanent,Contract,Casual,Internship", pay: "Cash,Mobile Money,Bank",
  edu: "None,Primary,O-Level,A-Level,Certificate,Diploma,Degree,Masters,Vocational", marital: "Single,Married,Separated,Divorced,Widowed",
  disability: "None,Physical,Visual,Hearing,Speech,Intellectual,Albinism,Multiple",
  payperiod: "January,February,March,April,May,June,July,August,September,October,November,December",
  batch: "Chicks,Feed,Medicine,Other cost,Death,Sale", batchnote: "Broiler starter,Broiler finisher,Vaccine,Vitamins,Litter,Heating,Labour",
  vaccinebird: "Newcastle,Gumboro,Fowl pox,Marek's,Fowl typhoid,Infectious bronchitis,Coccidiosis treatment,Dewormer,Vitamins", vaccineanimal: "Foot and mouth,Lumpy skin disease,Anthrax,Blackquarter,Brucellosis,East Coast fever,PPR,CCPP,African swine fever check,Iron injection,Dewormer",
  symptoms: "Coughing,Diarrhoea,Loss of appetite,Weakness,Swelling,Limping,Fever,Wounds,Skin problems,Bloating,Sudden death", treatment: "Antibiotic,Dewormer,Vitamins,Wound care,Acaricide spray,Isolation,Observation",
  vaccine: "Newcastle,Gumboro,Fowl pox,Marek's,Foot and mouth,Lumpy skin disease,Anthrax,Brucellosis,PPR,Dewormer", location: "Kampala,Wakiso,Mukono,Nsasa,Kira,Namugongo,Kireka,Gayaza,Entebbe,Jinja",
  liab: "Loan,Supplier,Staff,Tax,Other", priority: "High,Medium,Low", taskstatus: "To do,In progress,Done", health: "Good,Fair,Poor",
  tasks: "Feed animals,Clean poultry house,Vaccinate,Deworm,Spray crops,Weed,Plant,Harvest,Irrigate,Mulch,Repair fence,Collect eggs,Milk cows,Check stock",
  cats: "Sales,Animal Purchase,Feed,Seeds/Seedlings,Fertiliser/Manure,Veterinary/Medicine,Labor/Wages,Transport,Fuel,Utilities,Repairs/Maintenance,Training,Accommodation,Meals,Equipment,Tax,Other"
};
L.house = "House 1,House 2,House 3,Brooder";
/** clearer names on screen; the stored names stay the same so old records still work */
export const NAMES: Record<string, string> = { "Broiler batch": "Poultry batch", "Batch code": "Batch number", "Chicks placed": "Birds placed", "Tag or batch": "Tag number", "Earlier births": "Births before registering", "Earlier young, male": "Male young before registering", "Earlier young, female": "Female young before registering", "Count young as": "Count the young as" };
/** fields that only appear after another answer makes them useful */
export function visible(form: string, f: Field, v: Record<string, string>) {
  if (form === "Animal register") {
    if (["Pregnant", "Earlier births", "Earlier young, male", "Earlier young, female"].includes(f.name)) return v.Sex === "Female";
    if (f.name === "Expected birth") return v.Sex === "Female" && v.Pregnant === "Yes";
    if (f.name === "Castrated") return v.Sex === "Male";
  }
  if (f.name === "Disability details") return !!v.Disability && v.Disability !== "None";
  if (f.name === "Batch") return v.Department === "Poultry";
  return true;
}
export const sexOf = (animal: string) => /^(cow|heifer|sow)$/i.test(animal) ? "Female" : /^(bull|boar)$/i.test(animal) ? "Male" : "";
export const youngOf = (animal: string) => /cow|heifer/i.test(animal) ? "Calf" : /pig|sow/i.test(animal) ? "Piglet" : animal;
export const named = (x: string) => NAMES[x] ?? x;
export const NO_BATCH = "Not for one batch";
const PREFIX: Record<string, string> = { Broilers: "BR", Layers: "LY", Kuroilers: "KR", Ducks: "DK", Turkeys: "TK", "Local chicken": "LC", "Guinea fowl": "GF", Geese: "GS", Quails: "QL" };
/** next batch number for a kind of bird, e.g. LY-003 */
export function nextBatch(bird: string, used: string[]) {
  const p = PREFIX[bird] ?? (bird.replace(/[^a-z]/gi, "").slice(0, 2).toUpperCase() || "PB");
  const top = Math.max(0, ...used.map(u => u.toUpperCase().startsWith(p + "-") ? Number(u.slice(p.length + 1)) || 0 : 0));
  return `${p}-${String(top + 1).padStart(3, "0")}`;
}
export const isBird = (x: string) => /chick|broiler|layer|kroiler|kuroiler|duck|turkey|guinea|geese|goose|quail|poultry|bird/i.test(x);
export const breedsFor = (animal: string) => /cow|bull|heifer|calf|cattle/i.test(animal) ? "breedcattle" : /goat/i.test(animal) ? "breedgoat" : /pig|sow|boar/i.test(animal) ? "breedpig" : "breed";
export const lists = (key: string) => (L[key] ? L[key].split(",") : []);
// "Name:type"; # number, * required, @list to choose from (or add to), @!list choose only
const f = (spec: string): Field[] => spec.split(",").map(s => {
  const [a, o] = s.split("@"), required = a.includes("*"), num = a.includes("#");
  const [name, type] = a.replace(/[#*]/g, "").replace(";", ",").split(":");
  return { name, options: o?.replace("!", ""), strict: o?.startsWith("!"), required, type: num ? "number" : (type as Field["type"]) ?? "text" };
});
export const PAGES: Record<string, Record<string, Field[]>> = {
  "Tasks & harvest": { "Task": f("Title*@tasks,Priority*@!priority,Due date*:date,Assigned to@employee,Department@!dept,Status*@!taskstatus,Notes"), "Harvest plan": f("Crop*@anycrop,Field*@block,Planted date*:date,Expected harvest*:date,Expected quantity#,Unit@unit,Crop health@health,Harvested on:date") },
  "Poultry": { "Broiler batch": f("Bird type*@bird,Batch code*,Date placed*:date,Chicks placed#*,Cost per bird#,Breed@breedbird,Supplier@supplier,Poultry house@house"), "Batch activity": f("Batch code*@!batchcode,Date*:date,Activity*@!batch,Birds#,Amount#,Notes@batchnote") },
  "Livestock & plants": { "Livestock movement": f("Date*:date,Animal type*@animal,Movement*@!move,Quantity#*,Tag or batch@tag,Department@!dept"), "Animal register": f("Tag number*,Animal type*@animal,Breed@breed,Sex*@!sex,Colour@colour,Description,Date of birth:date,Source@move,Department@!dept,Mother tag@tag,Pregnant@!yesno,Expected birth*:date,Earlier births#,Earlier young; male#,Earlier young; female#,Castrated@!yesno"), "Birth record": f("Date*:date,Mother tag*@!mother,Born alive#*,Males#,Females#,Born dead#,Count young as*@animal,Father tag@tag,Notes"), "Plant register": f("Plant*@plant,Quantity#*,Block@block,Date:date"), "Crop production": f("Date*:date,Crop*@anycrop,Activity*@cropact,Block@block,Area (acres)#,Quantity#,Unit@unit"), "Tree nursery record": f("Date*:date,Species*@plant,Activity@nursery,Quantity#"), "Production record": f("Date*:date,Department*@!dept,Batch@!batchcode,Product*@produce,Quantity#*,Unit@unit") },
  "Animal health": { "Health record": f("Animal tag or batch*@tagbatch,Date*:date,Symptoms@symptoms,Treatment@treatment,Vet@employee,Follow-up date:date"), "Vaccination & deworming": f("Animal or batch*@tagbatch,Vaccine or drug*@vaccine,Date*:date,Next due:date,Given by@employee") },
  "Stock & transfers": { "Stock in": f("Date*:date,Item*@item,Category*@cat,Quantity#*,Unit*@unit,Cost#,Supplier@supplier,Department@!dept,Reorder level#"), "Stock out": f("Date*:date,Item*@!instock,Quantity#*,Department*@!dept,Batch@!batchcode,Issued to@employee"), "Internal transfer": f("Date*:date,Crop*@!crop,Product*@product,Quantity#*,Unit@unit,Unit cost#*,Receiving department*@!dept,Received by@employee"), "Crop processing": f("Date*:date,Crop*@anycrop,Input quantity#,Processed product@product,Output quantity#,Unit@unit") },
  "Assets": { "Asset register": f("Description*@asset,Asset category@assetcat,Department@!dept,Purchase date*:date,Cost#*,Salvage value#,Useful life (years)#,Condition@cond,Serial number,Location@block,Used by@employee"), "Maintenance": f("Asset*@!ownasset,Date*:date,Work done*@work,Cost#,Done by@employee,Next service:date") },
  "Payroll": { "Salaries & wages": f("Pay date*:date,Employee name*@employee,Department@!dept,Pay period@payperiod,Basic pay#*,Allowances#,Deductions#,Payment method@!pay"), "Staff register": f("Full name*,Sex@!sex,Date of birth:date,Marital status@marital,Education level@edu,Disability@disability,Disability details,Phone:tel,Email:email,Home address@location,Position*@role,Department@!dept,Employment type@contract,Start date:date,Status*@!status,Monthly salary#,Next of kin,Next of kin phone:tel") },
  "Customers & registers": { "Customers & debts": f("Buyer name*@customer,Phone:tel,Email:email,Location@location,Invoice date:date,Invoiced#,Paid#,Due date:date"), "Supplier": f("Supplier name*,Phone:tel,Email:email,Location@location,What they supply@cat,Notes"), "Liability": f("Date*:date,Lender or supplier*@supplier,Type@liab,Original amount#*,Repaid#,Due date:date"), "Budget": f("Month*,Department*@!dept,Category@cats,Budget#*") }
};
export const EDITABLE = ["Staff register", "Customers & debts", "Supplier", "Asset register", "Maintenance", "Health record", "Vaccination & deworming", "Plant register", "Budget", "Liability", "Animal register", "Crop production", "Tree nursery record", "Production record", "Task", "Harvest plan"];
export const INCOME_CATS = ["Sales", "Other income", "Grant", "Training fees", "Capital introduced", "Loan received", "Asset sale"];
export const EXPENSE_CATS = [...lists("cats").filter(c => c !== "Sales"), "Asset purchase", "Loan repayment", "Owner drawings"];
export const METHODS = ["Cash", "Mobile Money", "Bank", "Credit"];
export const EXPENSE_ITEMS = [...lists("items"), "Fuel", "Water bill", "Electricity", "Airtime and internet", "Transport", "Casual labour", "Security", "Repairs", "Vet fees"];
