import "./globals.css";
import FormAlert from "@/components/FormAlert";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = { title: "hisgrace", description: "His Grace Nsasa Demo Farm accounting", manifest: "/manifest.webmanifest" };
export const viewport: Viewport = { themeColor: "#14532d" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="bg-[#f7faf5] text-slate-900 antialiased"><FormAlert />{children}</body></html>;
}
