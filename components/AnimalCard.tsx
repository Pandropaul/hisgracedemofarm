"use client";
import { age, breeding, of, type Rec } from "@/lib/calc";
import { btn, Modal, Stat, Table } from "./ui";
export default function AnimalCard({ animal, recs, onClose, onBirth }: { animal: Rec; recs: Rec[]; onClose: () => void; onBirth: () => void }) {
  const d = animal.data, tag = String(d["Tag number"]), same = (x: unknown) => String(x ?? "").trim().toLowerCase() === tag.trim().toLowerCase(), b = breeding(recs, d), female = d.Sex === "Female";
  const facts = [["Breed", d.Breed], ["Sex", d.Sex], ["Colour", d.Colour], ["Age", d["Date of birth"] ? `${age(d["Date of birth"])} years` : ""], ["Born", d["Date of birth"]], ["Mother", d["Mother tag"]], ["Department", d.Department], ["Pregnant", female ? d.Pregnant : ""], ["Expected birth", female && d.Pregnant === "Yes" ? d["Expected birth"] : ""], ["Castrated", female ? "" : d.Castrated]].filter(x => x[1]);
  const young = of(recs, "Animal register").filter(x => same(x["Mother tag"]));
  const health = [...of(recs, "Health record").filter(x => same(x["Animal tag or batch"])).map(x => [x.Date, "Treatment", [x.Symptoms, x.Treatment].filter(Boolean).join(": "), x["Follow-up date"]]), ...of(recs, "Vaccination & deworming").filter(x => same(x["Animal or batch"])).map(x => [x.Date, "Vaccine or drug", x["Vaccine or drug"], x["Next due"]])].sort((a, c) => String(c[0]).localeCompare(String(a[0])));
  const Part = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="mt-4"><h4 className="mb-2 font-semibold text-green-900">{title}</h4>{children}</div>;
  return <Modal title={`${tag} · ${d["Animal type"]}`} onClose={onClose}>
    {d.Description && <p className="mb-3">{d.Description}</p>}
    <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">{facts.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-2"><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
    {female && <Part title="Births"><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat tone="green" label="Times given birth" value={b.births} /><Stat tone="yellow" label="Young produced" value={b.young} /><Stat label="Male young" value={b.male} /><Stat label="Female young" value={b.female} /></div>
      {(b.unknown > 0 || b.dead > 0) && <p className="mb-2 text-sm text-slate-600">{[b.unknown > 0 && `${b.unknown} with sex not recorded`, b.dead > 0 && `${b.dead} born dead`].filter(Boolean).join(" · ")}</p>}
      <Table tools={false} empty="No births recorded since it was registered." head={["Date", "Born alive", "Male", "Female", "Born dead", "Father", "Notes"]} rows={b.list.map(x => [x.Date, x["Born alive"], x.Males, x.Females, x["Born dead"], x["Father tag"], x.Notes])} /><button className={`${btn} mt-3`} onClick={onBirth}>＋ Record a birth</button></Part>}
    {young.length > 0 && <Part title="Its young in the register"><Table tools={false} head={["Tag number", "Type", "Sex", "Born"]} rows={young.map(x => [x["Tag number"], x["Animal type"], x.Sex, x["Date of birth"]])} /></Part>}
    <Part title="Health"><Table tools={false} empty="No health records." head={["Date", "Kind", "Details", "Next date"]} rows={health} /></Part>
  </Modal>;
}
