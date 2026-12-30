import type { Forecast } from "./advice";
export async function forecast(): Promise<Forecast> {
  const old = JSON.parse(sessionStorage.getItem("forecast") || "null");
  if (old && Date.now() - old.at < 3600000) return old.data;
  const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=0.397&longitude=32.69&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=Africa%2FKampala");
  if (!r.ok) throw new Error("Weather is not available right now.");
  const data = (await r.json()).daily as Forecast; sessionStorage.setItem("forecast", JSON.stringify({ at: Date.now(), data })); return data;
}
