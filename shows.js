// Save, My shows and Share. The first save asks for a sign-in; after that each change saves by itself.
// Until the server has the latest version, a copy stays on this phone, so a refresh or a lost connection loses nothing.
import { nameFrom, dayRange, thumb } from './saved.js';

const $ = (id) => document.getElementById(id);
const DRAFT = 'downbeat-draft';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function post(path, body) {
  let r;
  try {
    r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { return { error: 'offline' }; }
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { ...j, error: j.error || 'unavailable' };
}
const api = (action, body = {}) => post('/api/shows', { do: action, ...body });

export function initShows({ getPlan, openPlan, newPlan }) {
  const blank = () => ({ id: null, name: '', firstDay: '', lastDay: '', venue: '', spaces: ['Main room'], shareCode: null, sharePrices: false, updatedAt: null });
  let show = blank();
  let touched = false; // has anyone changed the plan since it opened?
  let quiet = true; // true while a plan is being put on the page
  let edits = 0; // counts changes, so one made while a save is on its way is never marked as saved
  let timer = null, sending = null, again = false;

  // ---- what the bar at the bottom says
  function say(text, tone = '') { $('saveState').textContent = text; $('saveState').dataset.tone = tone; }
  function bar(state) {
    $('showName').textContent = show.name || 'Not saved yet';
    const known = Boolean(show.id);
    if (state === 'failed') { $('saveBtn').textContent = 'Try again'; $('saveBtn').hidden = false; }
    else { $('saveBtn').textContent = 'Save show'; $('saveBtn').hidden = known; }
    if (state === 'saved') say('Saved. Changes save as you make them.', 'ok');
    else if (state === 'saving') say('Saving');
    else if (!known && !state) say('');
  }
  const fail = (error) => {
    bar('failed');
    if (error === 'offline') say('Not saved. No connection. Your show is still on this phone.', 'bad');
    else if (error === 'sign_in_needed') say('Not saved. Sign in again to keep saving.', 'bad');
    else if (error === 'not_found') say('Not saved. This show was deleted. Save it again as a new one.', 'bad');
    else say('Not saved yet. Your show is still on this phone.', 'bad');
  };

  // ---- the copy on this phone
  function keepDraft(dirty) {
    const plan = getPlan();
    if (!plan) return;
    try { localStorage.setItem(DRAFT, JSON.stringify({ show, plan, dirty, at: Date.now() })); } catch { /* private mode or full: saving online still works */ }
  }
  const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
  const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* nothing kept */ } };

  // ---- saving
  async function send() {
    const mine = show, at = edits;
    const plan = getPlan();
    if (!plan) return { error: 'unavailable' };
    const out = await api('save', { show: { ...mine, ...plan } });
    // A refused save can carry the newer version from another device. It must never pass for a saved one.
    if (out.error) return { error: out.error, theirs: out.show };
    if (mine !== show) return out; // another show was opened meanwhile
    if (at === edits) touched = false;
    if (out.show) { const { state, totals, ...facts } = out.show; Object.assign(show, facts, { venue: facts.venue || '', firstDay: facts.firstDay || '', lastDay: facts.lastDay || '' }); }
    return out;
  }
  // One save at a time. A change made while one is on its way goes out right after it.
  async function save() {
    if (sending) { again = true; return sending; }
    clearTimeout(timer);
    bar('saving');
    sending = (async () => {
      let out;
      do { again = false; out = await send(); } while (again && !out.error);
      return out;
    })();
    const out = await sending;
    sending = null;
    if (!out.error) { keepDraft(touched); bar(touched ? 'saving' : 'saved'); history.replaceState(null, '', `#show=${show.id}`); }
    else if (out.error === 'changed_elsewhere') { bar('failed'); say('Not saved. It was changed on another device.', 'bad'); keepDraft(true); clash(out.theirs); }
    else { if (out.error === 'not_found') { show.id = null; show.updatedAt = null; show.shareCode = null; } keepDraft(true); fail(out.error); }
    return out;
  }
  function changed() {
    if (quiet) return;
    touched = true;
    edits += 1;
    keepDraft(true);
    if (!show.id) return;
    bar('saving');
    clearTimeout(timer);
    timer = setTimeout(save, 800);
  }
  window.addEventListener('online', () => { if (show.id && touched) save(); });
  window.addEventListener('beforeunload', (e) => { if (show.id && (touched || sending)) { keepDraft(true); e.preventDefault(); } });

  async function open(full, plan = { state: full.state }) {
    quiet = true;
    clearTimeout(timer);
    const { state, totals, ...facts } = full;
    show = { ...blank(), ...facts, venue: facts.venue || '', firstDay: facts.firstDay || '', lastDay: facts.lastDay || '' };
    try { await openPlan(plan.state); } finally { quiet = false; }
    touched = false;
  }

  // ---- sheets
  const sheet = $('sheet');
  function showSheet(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); }
  const close = () => sheet.close();
  sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });

  // Resolves true once somebody is signed in, false when they back out.
  function signIn(why) {
    return new Promise((done) => {
      showSheet(`<form novalidate><h2 class="sheet-title" id="sheetTitle">Sign in once to save</h2>
        <p class="note">${esc(why || 'Your plan stays open while you do. After this, saving is one tap on this device.')}</p>
        <div><label for="em">Career Navigator email</label><input id="em" type="email" autocomplete="username" autocapitalize="none" required></div>
        <div><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
        <p class="note bad" role="alert" id="inErr" hidden></p>
        <div class="acts"><button type="button" class="secondary small" id="inNo">Not now</button><button id="inGo">Sign in</button></div></form>`);
      const err = (t) => { $('inErr').textContent = t; $('inErr').hidden = false; };
      let ok = false;
      sheet.addEventListener('close', () => done(ok), { once: true });
      $('inNo').onclick = close;
      sheet.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        if (!$('em').value.trim() || !$('pw').value) return err('Type your email and password.');
        $('inGo').disabled = true;
        const out = await post('/api/session', { do: 'in', email: $('em').value, password: $('pw').value });
        $('inGo').disabled = false;
        if (out.signedIn) { ok = true; return close(); }
        err({ no_match: 'That email and password do not match.', slow_down: 'Too many tries. Wait a minute, then try again.', offline: 'No connection. Your plan is still here.' }[out.error] || 'Sign-in is not answering. Try again in a moment.');
      };
      $('em').focus();
    });
  }
  async function signedIn(why) {
    const who = await post('/api/session', { do: 'who' });
    if (who.signedIn) return true;
    if (who.error === 'offline') { keepDraft(true); fail('offline'); return false; }
    return signIn(why);
  }

  // Name, dates, venue and spaces. Resolves true when the show is saved.
  async function saveSheet() {
    if (!getPlan()) { toast('Plan a show first.'); return false; }
    if (!(await signedIn())) return false;
    return new Promise((done) => {
      const spaces = [...show.spaces];
      showSheet(`<form novalidate><h2 class="sheet-title" id="sheetTitle">Save this show</h2>
        <div><label for="nm">Show name</label><input id="nm" maxlength="120" value="${esc(show.name || nameFrom(getPlan().state.concept))}"></div>
        <div class="two"><div><label for="d1">First day</label><input id="d1" type="date" value="${esc(show.firstDay)}"></div><div><label for="d2">Last day</label><input id="d2" type="date" value="${esc(show.lastDay)}"></div></div>
        <div><label for="ve">Venue address</label><input id="ve" maxlength="300" autocomplete="off" value="${esc(show.venue)}"></div>
        <div><label for="sp">Spaces in this show</label><div class="chips" id="chips"></div></div>
        <p class="note">Vendors need the dates and address to give a price. Leave them blank and add them later. Extra spaces are names for now: the plan covers the first one.</p>
        <p class="note bad" role="alert" id="svErr" hidden></p>
        <div class="acts"><button type="button" class="secondary small" id="svNo">Not now</button><button id="svGo">Save show</button></div></form>`);
      const draw = () => {
        $('chips').innerHTML = spaces.map((s, i) => `<span class="chip${spaces.length === 1 ? ' only' : ''}">${esc(s)}${spaces.length > 1 ? `<button type="button" data-i="${i}" aria-label="Remove ${esc(s)}">&times;</button>` : ''}</span>`).join('') + '<input id="sp" maxlength="80" placeholder="Add a space">';
        $('chips').querySelectorAll('button').forEach((b) => { b.onclick = () => { spaces.splice(+b.dataset.i, 1); draw(); }; });
        const add = () => { const v = $('sp').value.trim(); if (v && spaces.length < 20) { spaces.push(v); draw(); return true; } return false; };
        $('sp').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (add()) $('sp').focus(); } };
        $('sp').onchange = add;
      };
      draw();
      let ok = false;
      sheet.addEventListener('close', () => done(ok), { once: true });
      $('svNo').onclick = close;
      sheet.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const err = (t) => { $('svErr').textContent = t; $('svErr').hidden = false; };
        const [a, b] = [$('d1').value, $('d2').value];
        if (a && b && b < a) return err('The last day is before the first day.');
        Object.assign(show, { name: $('nm').value.trim() || 'Untitled show', firstDay: a, lastDay: b, venue: $('ve').value.trim(), spaces });
        $('svGo').disabled = true;
        const out = await save();
        if (!out.error && show.id) { ok = true; return close(); }
        if (out.error === 'changed_elsewhere') return undefined; // that has its own sheet
        if ($('svGo')) $('svGo').disabled = false;
        return err({ offline: 'No connection. Your show is still on this phone.', too_many_shows: 'You have 300 saved shows. Delete one to save another.' }[out.error] || 'That did not save. Your show is still on this phone, so try again.');
      };
    });
  }

  function clash(theirs) {
    showSheet(`<div class="stack"><h2 class="sheet-title" id="sheetTitle">Two versions of this show</h2>
      <p class="note">It was changed on another device after you opened it here. Nothing has been lost yet.</p>
      <button type="button" id="clMine">Keep both, save mine as a copy</button><button type="button" class="secondary" id="clNew">Open the newer one</button></div>`);
    $('clMine').onclick = async () => { close(); show = { ...show, id: null, updatedAt: null, shareCode: null, name: `${show.name} (copy)`.slice(0, 120) }; await save(); };
    $('clNew').onclick = async () => { close(); if (theirs) { await open(theirs); keepDraft(false); bar('saved'); } };
  }

  async function share() {
    if (!show.id && !(await saveSheet())) return;
    if (touched) await save();
    if (!show.shareCode) {
      const out = await api('share', { id: show.id, on: true, prices: show.sharePrices });
      if (out.error === 'sign_in_needed') { if (await signIn()) share(); return; }
      if (out.error) { toast('The link could not be made. Try again in a moment.'); return; }
      Object.assign(show, out);
    }
    drawShare();
  }
  function drawShare() {
    const on = Boolean(show.shareCode);
    const link = `${location.origin}/show.html#${show.shareCode}`;
    const sw = (id, title, sub, v) => `<div class="switch"><span><b>${title}</b><small>${sub}</small></span><button type="button" id="${id}" aria-pressed="${v}" aria-label="${title}"><i></i></button></div>`;
    showSheet(`<div class="stack"><div class="top"><h2 class="sheet-title" id="sheetTitle">Share this show</h2><button type="button" class="plain" id="shDone">Done</button></div>
      <div>${sw('shOn', 'Private link', 'Anyone holding it can look. Nobody can change it.', on)}${sw('shCost', 'Include prices', 'When off, a client sees the stage and not the budget.', show.sharePrices)}</div>
      ${on ? `<input class="link" id="shLink" readonly aria-label="Private link" value="${esc(link)}"><div class="acts"><button type="button" id="shCopy">Copy link</button><button type="button" class="secondary" id="shView">Preview</button></div>`
    : '<p class="note">The old link has stopped working. Switching it back on makes a new one.</p>'}
      <p class="note bad" role="alert" id="shErr" hidden></p></div>`);
    $('shDone').onclick = close;
    const set = async (nextOn, prices) => {
      const out = await api('share', { id: show.id, on: nextOn, prices });
      if (out.error) { $('shErr').textContent = 'That did not change. Try again in a moment.'; $('shErr').hidden = false; return; }
      Object.assign(show, out);
      drawShare();
    };
    $('shOn').onclick = () => set(!on, show.sharePrices);
    $('shCost').onclick = () => set(on, !show.sharePrices);
    if (!on) return;
    $('shCopy').onclick = async () => {
      try { await navigator.clipboard.writeText(link); $('shCopy').textContent = 'Copied'; } catch { $('shLink').select(); $('shCopy').textContent = 'Press copy on your keyboard'; }
    };
    $('shView').onclick = () => window.open(link, '_blank', 'noopener');
  }

  // ---- My shows
  const shelf = $('shelf');
  let list = [];
  async function openShelf() {
    if (!(await signedIn('Sign in to see the shows you saved.'))) return;
    shelf.innerHTML = '<div class="shelf-in"><p class="note">Opening your shows</p></div>';
    if (!shelf.open) shelf.showModal();
    await refreshShelf();
  }
  async function refreshShelf() {
    const out = await api('list');
    if (out.error) {
      if (out.error === 'sign_in_needed') { shelf.close(); if (await signIn('Sign in to see the shows you saved.')) openShelf(); return; }
      shelf.innerHTML = '<div class="shelf-in"><div class="top"><h1>Downbeat</h1><button type="button" class="plain" id="sfBack">Planner</button></div><h2 class="shelf-title" id="shelfTitle">My shows</h2><p class="note bad">Your shows are not loading. Check the connection and try again.</p><div class="shelf-foot"><button type="button" id="sfTry">Try again</button></div></div>';
      $('sfBack').onclick = () => shelf.close(); $('sfTry').onclick = refreshShelf;
      return;
    }
    list = out.shows;
    drawShelf();
  }
  function drawShelf(openId = null, renaming = false) {
    const price = (t) => (Number.isFinite(t?.low) ? `$${t.low.toLocaleString('en-US')} to $${t.high.toLocaleString('en-US')} so far` : '');
    shelf.innerHTML = `<div class="shelf-in"><div class="top"><h1>Downbeat</h1><button type="button" class="plain" id="sfBack">Planner</button></div><h2 class="shelf-title" id="shelfTitle">My shows</h2>
      ${list.length ? list.map((s) => `<div class="show-row" data-id="${esc(s.id)}"><button type="button" class="show-open">${thumb(s.items)}<span><b>${esc(s.name)}</b><small>${esc(dayRange(s.firstDay, s.lastDay) || 'No dates yet')}</small>${price(s.totals) ? `<small>${price(s.totals)}</small>` : ''}<small class="${s.shared ? 'on' : ''}">${s.shared ? 'Link on' : 'Private'}</small></span></button>
        <button type="button" class="secondary more" aria-label="More for ${esc(s.name)}" aria-expanded="${s.id === openId}">&middot;&middot;&middot;</button>
        ${s.id === openId ? `<div class="row-acts">${renaming ? `<form><input aria-label="New name" maxlength="120" value="${esc(s.name)}"><button>Save</button></form>` : '<button type="button" data-a="rename">Rename</button><button type="button" data-a="copy">Duplicate</button><button type="button" data-a="share">Share</button><button type="button" class="del" data-a="delete">Delete</button>'}</div>` : ''}</div>`).join('') : '<p class="note">Nothing saved yet. Plan a show and tap Save show.</p>'}
      <div class="shelf-foot"><button type="button" id="sfNew">Plan a new show</button><button type="button" class="plain" id="sfOut">Sign out</button></div></div>`;
    $('sfBack').onclick = () => shelf.close();
    $('sfNew').onclick = async () => { if (!(await settle())) return; shelf.close(); show = blank(); touched = false; dropDraft(); history.replaceState(null, '', location.pathname); bar(); newPlan(); };
    $('sfOut').onclick = async () => { if (!(await settle())) return; await post('/api/session', { do: 'out' }); dropDraft(); shelf.close(); show = blank(); touched = false; history.replaceState(null, '', location.pathname); bar(); toast('Signed out on this device.'); };
    shelf.querySelectorAll('.show-row').forEach((row) => {
      const s = list.find((x) => x.id === row.dataset.id);
      row.querySelector('.show-open').onclick = async () => { if (await openById(s.id)) shelf.close(); };
      row.querySelector('.more').onclick = () => drawShelf(openId === s.id ? null : s.id);
      row.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => act(b.dataset.a, s); });
      const form = row.querySelector('form');
      if (form) {
        form.querySelector('input').focus();
        form.onsubmit = async (e) => {
          e.preventDefault();
          const out = await api('rename', { id: s.id, name: form.querySelector('input').value });
          if (out.error) return toast(out.error === 'name_needed' ? 'Type a name first.' : 'That did not change. Try again in a moment.');
          if (show.id === s.id) { show.name = out.show.name; show.updatedAt = out.show.updatedAt; bar(touched ? 'saving' : 'saved'); }
          return refreshShelf();
        };
      }
    });
  }
  async function act(what, s) {
    if (what === 'rename') return drawShelf(s.id, true);
    if (what === 'share') { if (await openById(s.id)) { shelf.close(); share(); } return undefined; }
    if (what === 'copy') {
      const full = await api('open', { id: s.id });
      const out = full.show ? await api('save', { show: { ...full.show, id: null, name: `${s.name} (copy)`.slice(0, 120) } }) : full;
      if (out.error) return toast('That did not copy. Try again in a moment.');
      return refreshShelf();
    }
    if (show.id === s.id && !(await settle())) return undefined;
    const out = await api('delete', { id: s.id });
    if (out.error) return toast('That did not delete. Try again in a moment.');
    const wasOpen = show.id === s.id;
    if (wasOpen) { clearTimeout(timer); show = { ...show, id: null, updatedAt: null, shareCode: null }; touched = false; history.replaceState(null, '', location.pathname); bar(); }
    await refreshShelf();
    toast(s.shared ? 'Show deleted and its link is off' : 'Show deleted', 'Undo', async () => {
      const back = await api('undelete', { id: s.id });
      if (back.error) return toast('That could not be undone. Try again in a moment.');
      if (wasOpen) await openById(s.id);
      return refreshShelf();
    });
    return undefined;
  }
  // Finish saving the open show before leaving it. False means it is not safe to leave.
  async function settle() {
    if (!show.id || (!touched && !sending)) return true;
    const out = await save();
    if (!out.error) return true;
    if (out.error !== 'changed_elsewhere') toast('Your last change is not saved yet, so this show stays open.');
    return false;
  }
  async function openById(id) {
    if (!(await settle())) return false;
    let out = await api('open', { id });
    if (out.error === 'sign_in_needed' && await signIn('Sign in to open this show.')) out = await api('open', { id });
    if (out.error) { toast(out.error === 'not_found' ? 'That show is not here any more.' : 'That show did not open. Try again in a moment.'); return false; }
    await open(out.show);
    keepDraft(false);
    bar('saved');
    history.replaceState(null, '', `#show=${id}`);
    return true;
  }

  let toastTimer = null;
  function toast(text, label, fn) {
    const t = $('toast') || Object.assign(document.createElement('div'), { id: 'toast' }); // redrawing a sheet can take the old one with it
    t.setAttribute('role', 'status');
    t.innerHTML = `<span>${esc(text)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}`;
    // A page's top layer (an open sheet or My shows) hides everything under it, so the message goes inside it.
    (sheet.open ? sheet : shelf.open ? shelf : document.body).append(t);
    t.hidden = false;
    if (label) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, label ? 10000 : 5000);
  }
  $('saveBtn').onclick = async () => { if (show.id) { if (await signedIn()) save(); } else saveSheet(); };
  $('shareBtn').onclick = share;
  $('myShows').onclick = openShelf;
  bar();

  return {
    changed,
    // Opens the show in the address or the work left on this phone. False means there was neither.
    async start() {
      try {
        const id = new URLSearchParams(location.hash.slice(1)).get('show');
        const draft = readDraft();
        if (draft?.dirty && draft.plan?.state && (!id || draft.show?.id === id)) {
          await open({ ...draft.show, state: draft.plan.state });
          touched = true;
          if (show.id) save(); else { bar(); say('Not saved yet. Picked up where you left off.', 'wait'); }
          return true;
        }
        if (id && await openById(id)) return true;
      } catch { /* fall through to the example */ }
      return false;
    },
    ready() { quiet = false; },
  };
}
