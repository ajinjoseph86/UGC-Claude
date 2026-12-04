import { createViewer, FINISH } from './card3d.js';
const $ = id => document.getElementById(id);
const turn = $('turn'), spin = $('spin'), light = $('light');
const v = createViewer($('gl'), { onTurn: d => { turn.value = d; $('turnV').textContent = d + '°'; } });

turn.oninput = () => { v.setTurn(+turn.value); $('turnV').textContent = turn.value + '°'; };
spin.oninput = () => { v.setSpin(+spin.value); $('spinV').textContent = +spin.value ? spin.value + '%' : 'Off'; };
light.oninput = () => { v.setLight(+light.value); $('lightV').textContent = light.value + '°'; };
const toggle = (id, fn) => { const b = $(id); b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); fn(on); }; };
toggle('sway', on => v.setSway(on));
toggle('foil', on => v.setFoil(on));
$('flip').onclick = () => v.flip();
$('reset').onclick = () => { v.reset(); spin.value = 0; spin.oninput(); turn.value = 0; $('turnV').textContent = '0°'; light.value = 320; light.oninput(); };
if (document.referrer && new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname === '/') $('backLink').href = document.referrer;

(async () => {
  const id = new URLSearchParams(location.search).get('id');
  try {
    if (!id) throw new Error('No card chosen.');
    const r = await fetch('/api/cards/' + encodeURIComponent(id));
    const c = await r.json();
    if (!r.ok) throw new Error(c.error || 'Could not load the card.');
    $('name').textContent = c.name; document.title = c.name;
    $('meta').textContent = [c.number, c.rarity, FINISH[c.finish]?.label, c.character].filter(Boolean).join(' · ');
    await v.show(c);
    document.body.dataset.ready = '1';
  } catch (e) {
    $('name').textContent = 'Card not available'; $('msg').textContent = e.message;
    document.body.dataset.ready = 'error';
  }
})();
