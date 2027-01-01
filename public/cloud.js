// Cuenta y sincronización con Firebase (Auth y Firestore). Si no hay configuración, no hace nada.
import config from './firebase-config.js';
import { store, monthResults } from './store.js';
import { draw } from './stats.js';

export const enabled = !!config;
const $ = (s) => document.querySelector(s);
const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/';
let A, F, auth, db, me = null, reload = () => {}, timer, busy = null, signup = false, pendingName = '';

export const user = () => me;
const dirty = () => new Set(store.get('dirty') ?? []);
export function changed(date) {
  if (!me) return;
  store.set('dirty', [...dirty().add(date)]);
  clearTimeout(timer); timer = setTimeout(flush, 5000);
}

// De dos copias de una partida: el primer resultado siempre se conserva y la grilla es la más reciente.
export function merge(a, b) {
  if (!a || !b) return a ?? b;
  const g = (a.u ?? 0) >= (b.u ?? 0) ? a : b;
  const first = [a.res, b.res].filter(Boolean).sort((p, q) => (p.day ?? '').localeCompare(q.day ?? '') || p.t - q.t)[0];
  return first ? { ...g, res: first } : g;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const games = () => F.collection(db, 'users', me.uid, 'games');

export function flush() {
  if (!me) return Promise.resolve();
  clearTimeout(timer);
  return (busy = (busy ?? Promise.resolve()).then(push).catch((e) => { console.error(e); say('Not saved online yet. It will try again when you reconnect.'); }));
}
async function push() {
  if (!me) return;
  const uid = me.uid, ns = store.ns, months = new Set();
  for (const d of dirty()) {
    const sent = store.get(d, ns);
    if (sent) {
      const ref = F.doc(games(), d), remote = await F.getDoc(ref);
      const m = merge(sent, remote.exists() ? JSON.parse(remote.data().s) : null);
      await F.setDoc(ref, { s: JSON.stringify(m), at: F.serverTimestamp() });
      if (me?.uid !== uid) return;
      if (m.res && !same(m.res, sent.res)) { store.set(d, { ...store.get(d, ns), res: m.res }, ns); }
      if (m.res) months.add(d.slice(0, 7));
      if ((store.get(d, ns)?.u ?? 0) !== (sent.u ?? 0)) continue; // cambió mientras se enviaba
    }
    const left = dirty(); left.delete(d); store.set('dirty', [...left], ns);
  }
  for (const m of months) await board(m);
  say('Saved to your account.');
}
async function board(month) {
  const r = monthResults(month);
  if (!r.length) return;
  await F.setDoc(F.doc(db, 'months', month, 'players', me.uid), { name: me.displayName || 'Player', pts: r.reduce((a, x) => a + x.pts, 0), solved: r.length, time: r.reduce((a, x) => a + x.t, 0) });
}
async function pull() {
  const uid = me.uid, since = store.get('pulled');
  const from = since ? F.query(games(), F.where('at', '>', new Date(since - 6e5))) : games();
  const snap = await F.getDocs(from);
  if (me?.uid !== uid) return;
  const got = [], months = new Set(); let last = since ?? 0;
  snap.forEach((s) => {
    const mine = store.get(s.id), m = merge(mine, JSON.parse(s.data().s));
    last = Math.max(last, s.data().at?.toMillis() ?? 0);
    if (!same(m, mine)) { store.set(s.id, m); got.push(s.id); if (m.res) months.add(s.id.slice(0, 7)); }
  });
  if (last) store.set('pulled', last);
  if (got.length) { await reload(got); draw(); }
  for (const m of months) await board(m);
}
export async function ranking(month) {
  await flush();
  const s = await F.getDocs(F.query(F.collection(db, 'months', month, 'players'), F.orderBy('pts', 'desc'), F.limit(50)));
  return s.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

async function entered(u) {
  me = u; store.ns = u ? u.uid + ':' : '';
  if (u) {
    // lo jugado sin cuenta pasa a la cuenta
    const guest = store.dates('');
    for (const d of guest) { store.set(d, merge(store.get(d), store.get(d, ''))); store.set('dirty', [...dirty().add(d)]); store.del(d, ''); }
  }
  paint(); await reload(); draw();
  if (!u) return;
  try { await pull(); } catch (e) { console.error(e); say('Your saved puzzles did not load. Check your connection.'); }
  await flush();
}

const msg = (t, ok = false) => { const p = $('#account-msg'); p.textContent = t; p.classList.toggle('ok', ok); };
const say = (t) => { if (me) $('#sync').textContent = t; else msg(t); };
const ERR = {
  'auth/invalid-credential': 'The email or password is not right.', 'auth/wrong-password': 'The email or password is not right.', 'auth/user-not-found': 'The email or password is not right.',
  'auth/email-already-in-use': 'That email already has an account. Log in instead.', 'auth/invalid-email': 'That email address is not complete.',
  'auth/weak-password': 'Use at least 6 characters in the password.', 'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'There is no connection. Try again when you are online.',
};
function paint() {
  $('#open-account').textContent = me ? me.displayName || 'Account' : 'Log in';
  $('#login').hidden = !!me; $('#logged').hidden = !me;
  $('#account-title').textContent = me ? me.displayName || 'Account' : signup ? 'Create an account' : 'Log in';
  $('#who').textContent = me ? `Logged in as ${me.email}` : '';
  $('#submit').textContent = signup ? 'Create account' : 'Log in';
  $('#mode').textContent = signup ? 'I already have an account' : 'Create an account';
  $('#name-row').hidden = !signup; $('#name').required = signup; $('#forgot').hidden = signup;
  $('#password').autocomplete = signup ? 'new-password' : 'current-password';
}

export async function init(onChange) {
  if (!enabled) return;
  reload = onChange;
  // ocupa su lugar desde el principio, para que la barra no se corra cuando carga Firebase
  const open = $('#open-account'); open.hidden = false; open.style.visibility = 'hidden';
  try {
    let app;
    [app, A, F] = await Promise.all(['app', 'auth', 'firestore-lite'].map((m) => import(`${CDN}firebase-${m}.js`)));
    const a = app.initializeApp(config);
    auth = A.getAuth(a); db = F.getFirestore(a);
    if (config.emulator) { A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  } catch (e) { console.error(e); open.hidden = true; return; }
  open.style.visibility = ''; paint();
  $('#open-account').onclick = () => { msg(''); $('#account').showModal(); };
  $('#mode').onclick = () => { signup = !signup; msg(''); paint(); };
  $('#login').onsubmit = async (ev) => {
    ev.preventDefault();
    const email = $('#email').value.trim(), pass = $('#password').value, name = $('#name').value.trim();
    if (signup && name.length < 2) { say('Choose a name with at least 2 letters.'); return; }
    $('#submit').disabled = true; msg('');
    try {
      if (signup) { pendingName = name; const { user: u } = await A.createUserWithEmailAndPassword(auth, email, pass); await A.updateProfile(u, { displayName: name }); pendingName = ''; await entered(u); }
      else await A.signInWithEmailAndPassword(auth, email, pass);
      $('#password').value = ''; $('#account').close();
    } catch (e) { pendingName = ''; msg(ERR[e.code] ?? 'That did not work. Try again in a moment.'); if (!ERR[e.code]) console.error(e); }
    $('#submit').disabled = false;
  };
  $('#forgot').onclick = async () => {
    const email = $('#email').value.trim();
    if (!email) { msg('Write your email above first.'); return; }
    try { await A.sendPasswordResetEmail(auth, email); msg('If that email has an account, a link to change the password is on its way.', true); } catch (e) { msg(ERR[e.code] ?? 'The email was not sent. Try again in a moment.'); }
  };
  $('#logout').onclick = async () => { await flush(); await A.signOut(auth); $('#account').close(); };
  A.onAuthStateChanged(auth, (u) => { if (pendingName || (u && u.uid === me?.uid) || (!u && !me)) return; entered(u); });
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (!me) return; if (document.hidden) flush(); else pull().catch(console.error); });
}
