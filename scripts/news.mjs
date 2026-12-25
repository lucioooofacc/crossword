// Pistas de actualidad: artículos más leídos y efemérides de Wikipedia (API pública, sin clave).
import { readFileSync } from 'node:fs';
const BLOCKED = new RegExp(`^(${readFileSync(new URL('../data/blocklist.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).join('|')})$`, 'i');
const BASE = 'https://en.wikipedia.org/api/rest_v1/feed';
const HEADERS = { 'User-Agent': 'daily-crossword-generator/1.0' };
const SENSITIVE = /\b(kill\w*|murder\w*|dea(d|th|ths)|die[ds]?|rap(e|ist)|porn\w*|sex\w*|shoot\w*|shot|crash\w*|massacre\w*|terror\w*|genocid\w*|assault\w*|victim\w*|suicid\w*|offender|convict\w*|crimin\w*|crime\w*|bomb\w*|attack\w*|assassin\w*|execut(ed|ion)|hanged|cult|nazi\w*|holocaust|hijack\w*|abus\w*|earthquake|famine|disease|slave\w*|riot\w*|kidnap\w*|abduct\w*|disappear\w*|missing|fraudster|gangster|drug|cartel|scandal|lynch\w*|war crimes?|adult film|epstein)\b/i;
const STOP = new Set('THE AND FOR PART TWO ONE THREE FOUR FILM SERIES SEASON LIST NEW FROM WITH INTO JUNIOR WORLD CUP CHAMPIONSHIP UNITED STATES YEAR FIRST SECOND THIRD WAR BATTLE TREATY KING SAINT KINGDOM EMPIRE REPUBLIC UNIVERSITY NATIONAL INTERNATIONAL PRESIDENT PRIME MINISTER ARMY NORTH SOUTH EAST WEST CITY CENTRAL AMERICAN BRITISH FRENCH VON VAN DER DEL MAC'.split(' '));

const get = async (url) => {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* reintenta */ }
    await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
  }
  console.warn('Sin respuesta de', url);
  return null;
};
const ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const token = (t) => { const a = ascii(t); return a.length < 6 && a === a.toUpperCase() || BLOCKED.test(a) ? null /* siglas o bloqueadas */ : /^[A-Za-z]{3,11}$/.test(a) ? a.toUpperCase() : null; };
const isPerson = (d) => /\((born|b\.) |\(\d{4}[–-]\d{4}\)/.test(d);

// 'Upcoming film' → 'upcoming film', pero 'American actor' queda igual
const lower = (d, common) => { const w = d.match(/^[A-Za-z]+/)?.[0] ?? ''; return common.has(w.toUpperCase()) && (!/^\S+ [A-Z]/.test(d) || /^(Upcoming|Female|Male|Former|Annual)$/.test(w)) && !/^(Polish|Turkish|English|Welsh|Danish|Swiss)$/.test(w) ? d[0].toLowerCase() + d.slice(1) : d; };

function fromArticle(a, common) {
  const title = a.titles?.normalized ?? '';
  const desc = a.description ?? '';
  if (!desc || desc.length > 75 || /^(List of|Deaths in|\d{4} in )/.test(title) || /disambiguation|Topics referred/i.test(desc)) return [];
  if (SENSITIVE.test(title + ' ' + desc + ' ' + (a.extract ?? '').slice(0, 220))) return [];
  if (/^(\d{4} )?(film|television series|calendar year|month|day)$/i.test(desc)) return [];
  const clean = title.replace(/\s*\([^)]*\)$/, '');
  const parts = clean.split(/\s+/);
  const out = [];
  const url = a.content_urls?.desktop?.page;
  const push = (i, w = 1) => {
    const raw = parts[i].replace(/[:,.!?]+$/, '');
    const ans = token(raw);
    if (!ans || STOP.has(ans) || !/^[A-Z]/.test(ascii(raw))) return;
    const shown = parts.map((p, j) => (j === i ? p.replace(raw, '___') : p)).join(' ');
    if (ascii(shown + ' ' + desc).toUpperCase().split(/[^A-Z]+/).includes(ans)) return;
    const d = desc[0].toUpperCase() + desc.slice(1);
    const clue = parts.length === 1 ? d : `${shown}, ${lower(desc, common)}`;
    out.push({ answer: ans, clue, base: 'wiki:' + clean, url, w });
  };
  if (isPerson(desc)) { const k = parts.findLastIndex((p) => !/^(Jr\.?|Sr\.?|I{2,3}|IV)$/.test(p)); if (parts.length > 1) push(k); if (parts.length === 2 && a.views > 60000) push(0, 0.15); if (parts.length === 1) push(0); }
  else if (parts.length === 1) push(0, 0.6);
  else if (parts.length <= 5) parts.forEach((_, i) => push(i));
  return out;
}

function fromAnniversary(ev) {
  const text = (ev.text ?? '').replace(/ ?\([^)]*(shown|depicted|pictured)\)/g, '');
  if (text.length > 135 || SENSITIVE.test(text) || /pictured/.test(text)) return [];
  const out = [];
  for (const p of ev.pages ?? []) {
    const title = (p.titles?.normalized ?? '').replace(/\s*\([^)]*\)$/, '');
    if (!text.includes(title)) continue;
    const last = title.split(' ').at(-1);
    const ans = token(last);
    if (!ans || ans.length < 4 || STOP.has(ans) || !/^[A-Z]/.test(last)) continue;
    const at = text.indexOf(title) + title.length - last.length;
    const shown = text.slice(0, at) + '___' + text.slice(at + last.length);
    if (ascii(shown).toUpperCase().includes(ans)) continue;
    out.push({ answer: ans, clue: `On this day in ${ev.year}: ${shown.replace(/\.$/, '')}`, base: 'day:' + ev.year + text.slice(0, 20), url: p.content_urls?.desktop?.page, day: true });
  }
  return out;
}

/** Candidatas de actualidad para el crucigrama de `date` (YYYY-MM-DD). */
export async function freshEntries(date, common = new Set(), days = 7) {
  const at = (n) => new Date(Date.parse(date + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10).split('-');
  const [, mm, dd] = date.split('-');
  const [ann, ...feeds] = await Promise.all([
    get(`${BASE}/onthisday/selected/${mm}/${dd}`),
    ...Array.from({ length: days }, (_, i) => get(`${BASE}/featured/${at(i + 1).join('/')}`)),
  ]);
  const seen = new Map();
  const add = (e, weight) => { const k = e.answer + e.base; const o = seen.get(k); if (o) o.weight += weight / 3; else seen.set(k, { ...e, weight }); };
  feeds.forEach((f, i) => (f?.mostread?.articles ?? []).slice(0, 45).forEach((a, r) => fromArticle(a, common).forEach((e) => add(e, e.w * (1 - r / 60) * (1 - i / 14)))));
  (ann?.selected ?? []).forEach((ev) => fromAnniversary(ev).forEach((e) => add(e, 0.55)));
  return [...seen.values()];
}
