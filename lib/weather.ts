import type { Forecast, Place } from "./advice";
const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error("The weather service is not available right now."); return r.json(); };
export async function forecast(p: Place): Promise<Forecast> {
  const key = `forecast-${p.lat},${p.lon}`, old = JSON.parse(sessionStorage.getItem(key) || "null");
  if (old && Date.now() - old.at < 3600000) return old.data;
  const data = (await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=auto`)).daily as Forecast;
  sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); return data;
}
export async function findPlaces(name: string): Promise<Place[]> {
  const j = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json`);
  return ((j.results ?? []) as { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[]).map(x => ({ name: [x.name, x.admin1, x.country].filter((v, i, a) => v && a.indexOf(v) === i).join(", "), lat: x.latitude, lon: x.longitude }));
}
/** average rain in each month over the last five full years, in mm */
export async function usualRain(p: Place, year = new Date().getFullYear()): Promise<number[]> {
  const d = (await get(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${year - 5}-01-01&end_date=${year - 1}-11-30&daily=precipitation_sum&timezone=auto`)).daily as { time: string[]; precipitation_sum: (number | null)[] };
  const sum = Array(12).fill(0), years = Array.from({ length: 12 }, () => new Set<string>());
  d.time.forEach((t, i) => { const m = +t.slice(5, 7) - 1; if (d.precipitation_sum[i] == null) return; sum[m] += d.precipitation_sum[i]!; years[m].add(t.slice(0, 4)); });
  if (years.some(y => !y.size)) throw new Error("No rainfall history for that place.");
  return sum.map((s, m) => Math.round(s / years[m].size));
}
