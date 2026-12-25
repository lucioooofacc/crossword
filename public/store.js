// Partidas guardadas en el navegador, fechas y puntaje.
const PRE = 'eleven:';
export const store = {
  ns: '', // '' sin cuenta; 'uid:' con cuenta, para no mezclar personas en un mismo navegador
  get(k, ns = this.ns) { try { return JSON.parse(localStorage.getItem(PRE + ns + k)); } catch { return null; } },
  set(k, v, ns = this.ns) { try { localStorage.setItem(PRE + ns + k, JSON.stringify(v)); } catch { /* modo privado */ } },
  del(k, ns = this.ns) { try { localStorage.removeItem(PRE + ns + k); } catch { /* modo privado */ } },
  dates(ns = this.ns) { try { return Object.keys(localStorage).filter((k) => k.startsWith(PRE + ns)).map((k) => k.slice((PRE + ns).length)).filter((k) => /^\d{4}-\d\d-\d\d$/.test(k)).sort(); } catch { return []; } },
};

// Se usa la fecha argentina: el crucigrama cambia a la medianoche de Buenos Aires.
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
export const long = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** res: { n letras, shown reveladas, errs errores marcados, t segundos, day fecha en que se resolvió } */
export function breakdown(date, { n, shown, errs, t, day }) {
  const own = Math.max(0, n - shown) / n;
  const letters = Math.round(1000 * own);
  const speed = Math.round(500 * own * Math.min(1, Math.max(0, (1800 - t) / 1500)));
  const same = day === date ? Math.round(100 * own) : 0;
  const lost = Math.min(10 * errs, letters + speed + same);
  return [['Letters found', letters], ['Speed', speed], ['Solved on the day', same], ['Mistakes', lost ? -lost : 0], ['Points', letters + speed + same - lost]];
}
export const points = (date, res) => breakdown(date, res).at(-1)[1];

/** Todas las partidas resueltas de un mes ('YYYY-MM'). */
export const monthResults = (month) => store.dates().filter((d) => d.startsWith(month)).map((d) => ({ date: d, res: store.get(d)?.res })).filter((x) => x.res)
  .map(({ date, res }) => ({ date, ...res, pts: points(date, res) }));
