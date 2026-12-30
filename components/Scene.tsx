import { useId } from "react";
import type { Sky } from "@/lib/advice";
const top = { sun: ["#4aa8e8", "#cdeefb"], cloud: ["#8fb3c9", "#e3edf2"], rain: ["#5c7488", "#b5c4cd"], storm: ["#2f3a4d", "#76849a"] };
/** Weather picture drawn for each kind of day. */
export default function Scene({ kind, className = "" }: { kind: Sky; className?: string }) {
  const id = useId().replace(/:/g, ""), dark = kind === "rain" || kind === "storm", c = kind === "storm" ? "#566174" : kind === "rain" ? "#8a9aa8" : "#fff";
  const cloud = (x: number, y: number, s: number) => <g transform={`translate(${x} ${y}) scale(${s})`} fill={c}><circle cx="0" cy="0" r="18" /><circle cx="22" cy="-9" r="23" /><circle cx="48" cy="0" r="18" /><rect x="-2" y="0" width="52" height="18" /></g>;
  return <svg viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={className}>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={top[kind][0]} /><stop offset="1" stopColor={top[kind][1]} /></linearGradient></defs>
    <rect width="240" height="140" fill={`url(#${id})`} />
    {kind === "sun" && <><circle cx="180" cy="38" r="34" fill="#fff3b0" opacity=".45" /><circle cx="180" cy="38" r="21" fill="#ffd23f" /></>}{kind === "cloud" && <circle cx="172" cy="34" r="18" fill="#ffe48a" />}
    {kind === "sun" ? cloud(40, 36, 0.6) : <>{cloud(38, 42, 1)}{cloud(128, 46, 1.15)}</>}
    <path d="M0 104 Q60 74 125 98 T240 88 V140 H0Z" fill={dark ? "#4b7a57" : "#7cc26b"} /><path d="M0 120 Q80 96 160 116 T240 112 V140 H0Z" fill={dark ? "#2f5f41" : "#3f9150"} />
    {dark && Array.from({ length: 16 }, (_, i) => <line key={i} x1={14 + i * 14} y1={64 + (i % 3) * 13} x2={9 + i * 14} y2={78 + (i % 3) * 13} stroke="#dcefff" strokeWidth="2" strokeLinecap="round" opacity=".85" />)}
    {kind === "storm" && <path d="M126 58 L108 90 H122 L114 118 L142 80 H127 L138 58Z" fill="#ffd23f" />}</svg>;
}
