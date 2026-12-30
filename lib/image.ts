/** Shrinks a photo in the browser before it is uploaded. */
export async function shrink(file: Blob, max = 1500, quality = 0.7, type = "image/jpeg"): Promise<Blob> {
  const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext("2d")!; if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("Could not read that picture.")), type, quality));
}
export const toDataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
export async function prepare(file: File): Promise<File> {
  if (file.type === "application/pdf") { if (file.size > 5e6) throw new Error("That PDF is over 5 MB. Please use a smaller one."); return file; }
  if (!/^image\/(jpeg|png)$/.test(file.type)) throw new Error("Use a PDF, PNG or JPEG file.");
  const small = await shrink(file);
  return small.size < file.size ? new File([small], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
}
