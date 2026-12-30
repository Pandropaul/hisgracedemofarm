"use client";
import { useEffect, useRef, useState } from "react";
import { prepare } from "@/lib/image";
import { btn, ghost, Modal } from "./ui";
const kb = (n: number) => n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";
function Camera({ onSnap, onClose }: { onSnap: (f: File) => void; onClose: () => void }) {
  const v = useRef<HTMLVideoElement>(null), [err, setErr] = useState("");
  useEffect(() => {
    let s: MediaStream | undefined, gone = false;
    (async () => { try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } }); if (gone) return s.getTracks().forEach(t => t.stop()); if (v.current) v.current.srcObject = s; } catch { setErr("The camera could not be opened. Allow camera access in your browser, or upload a file instead."); } })();
    return () => { gone = true; s?.getTracks().forEach(t => t.stop()); };
  }, []);
  const snap = () => { const x = v.current; if (!x?.videoWidth) return; const c = document.createElement("canvas"); c.width = x.videoWidth; c.height = x.videoHeight; c.getContext("2d")!.drawImage(x, 0, 0); c.toBlob(b => b && onSnap(new File([b], `photo-${Date.now()}.jpg`, { type: "image/jpeg" })), "image/jpeg", 0.9); };
  return <Modal title="Take a photo of the document" onClose={onClose}>{err ? <p>{err}</p> : <><video ref={v} autoPlay playsInline muted className="w-full rounded-2xl bg-black" /><button type="button" className={`${btn} mt-3 w-full`} onClick={snap}>📸 Snap</button></>}</Modal>;
}
export default function DocPicker({ file, onFile }: { file: File | null; onFile: (f: File | null) => void }) {
  const [cam, setCam] = useState(false), [msg, setMsg] = useState(""), pick = useRef<HTMLInputElement>(null);
  const take = async (f?: File) => { if (!f) return; try { const p = await prepare(f); onFile(p); setMsg(p.size < f.size ? `Reduced from ${kb(f.size)} to ${kb(p.size)}` : kb(p.size)); } catch (e) { onFile(null); setMsg((e as Error).message); } if (pick.current) pick.current.value = ""; };
  return <div className="text-sm text-slate-600">Document (photo, PDF, PNG or JPEG)
    <div className="mt-1 flex flex-wrap items-center gap-2"><button type="button" className={ghost} onClick={() => setCam(true)}>📷 Camera</button><button type="button" className={ghost} onClick={() => pick.current?.click()}>⬆ Upload</button>
      <input ref={pick} hidden type="file" aria-label="Upload document" accept="application/pdf,image/png,image/jpeg" onChange={e => take(e.target.files?.[0])} />
      {file && <span>{file.name} <button type="button" aria-label="Remove document" onClick={() => { onFile(null); setMsg(""); }}>✕</button></span>}</div>{msg && <p className="mt-1 text-xs">{msg}</p>}
    {cam && <Camera onClose={() => setCam(false)} onSnap={f => { setCam(false); take(f); }} />}</div>;
}
