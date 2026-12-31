import { db, must } from "./supabase";
/** uploads a photo or paper and links it to a farm record or money entry */
export async function attach(file: File, to: { record_id: string } | { transaction_id: string }) {
  const id = Object.values(to)[0], path = `${id}/${Date.now()}-${file.name.replace(/[^\w.]/g, "_")}`, up = await db.storage.from("documents").upload(path, file, { contentType: file.type });
  if (up.error) throw new Error("The record was saved, but the document was not: " + up.error.message);
  await must(db.from("documents").insert({ ...to, storage_path: path }));
}
export function openFile(path: string) { const w = window.open("", "_blank"); return must(db.storage.from("documents").createSignedUrl(path, 60)).then(d => { if (w && d) w.location.href = d.signedUrl; }); }
