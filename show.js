// What a client sees from a private link: the stage at true size, and prices only when the owner included them.
// The code sits after the # so it never reaches a server log or another site.
import { fromState, dayRange } from './saved.js';
import { loadGear } from './gear.js';
import { post } from './shows.js';

const page = document.getElementById('page');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fact = (a, b) => `<div class="fact"><b>${esc(a)}</b><span>${esc(b)}</span></div>`;
// The day it was planned, in the reader's own time zone.
const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ft = (m) => Math.round(m / 0.3048);

function off(title, text, again) {
  page.innerHTML = `<div class="off"><div class="brand">Downbeat</div><main style="padding:0"><h1>${esc(title)}</h1><p>${esc(text)}</p>${again ? '<button type="button" class="ar" id="again">Try again</button>' : ''}</main></div>`;
  if (again) document.getElementById('again').onclick = start;
}

async function start() {
  const [out] = await Promise.all([post('/api/shows', { do: 'shared', code: location.hash.slice(1) }), loadGear()]);
  if (out.error === 'link_off') return off('This link is switched off', 'Ask the person who sent it for a new one.');
  if (!out.show) return off('The plan is not opening', 'Check your connection and try again.', true);
  const s = out.show;
  const { show } = fromState(s);
  const people = show.checks.find((c) => c.name === 'Standing capacity')?.value;
  const t = s.totals;
  document.title = s.name;
  page.innerHTML = `<header><span class="brand">Downbeat</span><span class="view">View only</span></header>
    <model-viewer id="mv" ar ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" camera-controls environment-image="neutral" shadow-intensity="1" tone-mapping="aces" alt="The planned stage in 3D">
      <button slot="ar-button" id="arGo" hidden></button></model-viewer>
    <main><h1>${esc(s.name)}</h1><p class="when">${esc([dayRange(s.firstDay, s.lastDay), `Planned ${dayRange(dayOf(s.plannedOn))}`].filter(Boolean).join(' · '))}</p>
    <div style="margin-top:8px">${fact('Stage', `${ft(show.W)} by ${ft(show.D)} ft`)}${show.room.crowd === 'standing' && people ? fact('Standing room', `about ${people}`) : ''}
    ${t && Number.isFinite(t.low) ? fact('Priced so far', `$${t.low.toLocaleString('en-US')} to $${t.high.toLocaleString('en-US')}`) + fact('Still to quote', `${t.quoteOnly} items`) : ''}</div>
    <button type="button" class="ar" id="walk">Walk it in AR</button>
    <p class="note" id="arNote">This is a plan, not an approval. The fire marshal sets the real crowd number.</p></main>`;
  const mv = document.getElementById('mv');
  document.getElementById('walk').onclick = () => {
    if (mv.canActivateAR) mv.activateAR();
    else document.getElementById('arNote').textContent = 'Open this link on a phone to walk the stage in AR. Here you can drag the stage to turn it.';
  };
  const { toGlbUrl } = await import('./ar.js');
  mv.src = await toGlbUrl(show);
  return undefined;
}
start();
