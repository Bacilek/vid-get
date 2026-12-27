const $ = (id) => document.getElementById(id);
const { HEIGHTS, BITRATES, videoOptions, progress, recentEta, formatTime, parseInput, audioEstimate, humanSize } = window.lib;

const items = new Map(); // id -> položka zásobníku
const settings = {
  format: localStorage.getItem('format') === 'mp3' ? 'mp3' : 'mp4',
  mp4: Number(localStorage.getItem('mp4')) || 1080,
  mp3: Number(localStorage.getItem('mp3')) || 192,
};
let busy = false;
let batch = null; // právě stahovaná dávka: { ids, startedAt }

// Dokud není co nabídnout, ukazují se všechna rozlišení
function mp4Options() {
  const found = videoOptions([...items.values()].filter((i) => i.info?.sizes).map((i) => i.info.sizes));
  return found.length ? found : HEIGHTS.map((h) => ({ value: h, res: h }));
}

// Uložená volba zůstává, jen se ořízne na to, co je k dispozici
function quality() {
  if (settings.format === 'mp3') return settings.mp3;
  const values = mp4Options().map((o) => o.value);
  return values.filter((v) => v <= settings.mp4).pop() ?? values[0];
}

function estimate(item) {
  if (!item.info) return null;
  if (settings.format === 'mp3') return audioEstimate(settings.mp3, item.info.duration);
  return item.info.sizes?.[quality()]?.size ?? null;
}

function meta(item) {
  switch (item.state) {
    case 'loading': return 'zjišťuji velikost…';
    case 'queued': return 've frontě';
    case 'downloading': {
      const remaining = recentEta(item.samples, Date.now());
      return remaining === null ? `↓ ${item.percent} %` : `↓ ${item.percent} % · zbývá ${formatTime(remaining)}`;
    }
    case 'processing': return 'zpracovávám…';
    case 'done': return `✓ ${humanSize(item.size)}`;
    case 'error': return item.message;
    default: {
      if (item.info.live) return 'živé vysílání · ?';
      if (settings.format === 'mp4' && !item.info.sizes) return 'zjišťuji velikost…';
      const size = estimate(item);
      const res = settings.format === 'mp4' ? item.info.sizes[quality()]?.res : null;
      const prefix = res ? `${res}p · ` : '';
      return size === null ? `${prefix}?` : `${prefix}~${humanSize(size)}`;
    }
  }
}

function renderItem(item) {
  const { el } = item;
  el.className = `chip ${item.state}`;
  el.querySelector('.title').textContent = item.info ? item.info.title : item.label;
  el.querySelector('.meta').textContent = meta(item);
  el.querySelector('.fill').style.width = item.state === 'downloading' ? `${item.percent}%` : '0';
  el.title = item.message || item.info?.title || item.label;
}

// Položky, které se stáhnou po stisku tlačítka
const pending = () => [...items.values()].filter((i) => i.info && !i.info.live && i.state !== 'done');

function renderFooter() {
  renderQuality();
  items.forEach(renderItem);
  const list = pending();
  const sizes = list.map(estimate);
  const known = sizes.reduce((sum, s) => sum + (s || 0), 0);
  const unknown = sizes.includes(null) ? ' + ?' : '';
  $('total').innerHTML = '';
  if (list.length) {
    const strong = document.createElement('strong');
    strong.textContent = `~${humanSize(known)}${unknown}`;
    $('total').append(strong, `celkem · ${list.length}×`);
  }
  const loading = [...items.values()].some((i) => i.state === 'loading'
    || (settings.format === 'mp4' && i.state === 'ready' && !i.info.sizes));
  renderBatch();
  $('go').textContent = busy ? 'Zrušit' : loading ? 'Načítám…' : 'Stáhnout';
  $('go').classList.toggle('stop', busy);
  $('go').disabled = !busy && (loading || !list.length);
  $('quality').disabled = busy;
  $('clear').disabled = busy || !items.size;
  document.querySelectorAll('#formats button').forEach((b) => {
    b.disabled = busy;
    b.classList.toggle('active', b.dataset.format === settings.format);
  });
  $('empty').hidden = items.size > 0;
}

function renderBatch() {
  $('batch').hidden = !batch;
  if (!batch) return;
  const list = batch.ids.map((id) => items.get(id)).filter(Boolean);
  const counted = list.filter((i) => !['error', 'ready'].includes(i.state));
  const fraction = (i) => ({ done: 1, processing: 0.99, downloading: (i.percent || 0) / 100 })[i.state] || 0;
  const { percent, remaining } = progress(
    counted.map((i) => ({ weight: estimate(i) || 1, fraction: fraction(i) })),
    Date.now() - batch.startedAt);
  const done = list.filter((i) => i.state === 'done').length;
  const failed = list.filter((i) => i.state === 'error').length;
  const active = list.filter((i) => ['downloading', 'processing'].includes(i.state));
  // Celek nesmí slibovat kratší dobu než nejdelší rozběhnutý soubor
  let total = null;
  if (done + failed < list.length) {
    const longest = Math.max(0, ...active.map((i) => recentEta(i.samples, Date.now()) || 0));
    total = remaining === null ? 'počítám čas…' : `vše za ${formatTime(Math.max(remaining, longest))}`;
  }
  $('bar').style.width = `${percent}%`;
  $('batch-text').textContent = [
    `${percent} %`,
    `hotovo ${done} z ${list.length}`,
    failed ? `chyby: ${failed}` : null,
    total,
  ].filter(Boolean).join(' · ');
  $('batch-now').textContent = active.length ? `Právě stahuji: ${active.map((i) => i.info.title).join(', ')}` : '';
}

function renderQuality() {
  const options = settings.format === 'mp4'
    ? mp4Options().map((o) => [o.value, `${o.res}p${o.res >= 2160 ? ' (4K)' : ''}`])
    : BITRATES.map((b) => [b, `${b} kbps`]);
  // Seznam se přestavuje jen při změně, aby se nezavíral pod rukou
  const key = JSON.stringify(options);
  if ($('quality').dataset.key !== key) {
    $('quality').replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    $('quality').dataset.key = key;
  }
  $('quality').value = quality();
}

// Po změně formátu jde už stažené stáhnout znovu
function settingsChanged() {
  localStorage.setItem('format', settings.format);
  localStorage.setItem(settings.format, settings[settings.format]);
  for (const item of items.values()) {
    if (item.info && ['done', 'error'].includes(item.state)) {
      item.state = 'ready';
      item.message = null;
    }
  }
  $('open').hidden = true;
  batch = null;
  loadMissingSizes();
  renderFooter();
}

function remove(id) {
  const item = items.get(id);
  if (!item) return;
  window.api.forget(id);
  item.el.remove();
  items.delete(id);
  renderFooter();
}

function createChip(id, label) {
  const el = document.createElement('div');
  for (const name of ['fill', 'title', 'meta']) {
    const span = document.createElement('span');
    span.className = name;
    el.append(span);
  }
  // Odebírá jen křížek, ať omylem kliknutí nezruší stahování
  const x = document.createElement('button');
  x.className = 'x';
  x.textContent = '×';
  x.title = 'Odstranit';
  x.addEventListener('click', () => remove(id));
  el.append(x);
  $('chips').append(el);
  const item = { el, label, state: 'loading' };
  items.set(id, item);
  renderItem(item);
  return item;
}

async function addVideo(id) {
  if (items.has(id)) return false;
  const item = createChip(id, 'načítám…');
  renderFooter();
  window.api.title(id).then((title) => {
    if (!title || item.state !== 'loading') return;
    item.label = title;
    renderItem(item);
  });
  const result = await window.api.video(id);
  if (items.get(id) !== item) return true; // mezitím odstraněno
  if (result.error) {
    item.state = 'error';
    item.message = result.error;
    if (item.label === 'načítám…') item.label = `youtu.be/${id}`;
  } else {
    item.state = 'ready';
    item.info = result;
  }
  renderItem(item);
  renderFooter();
  return true;
}

// Video z playlistu má název a délku hned; formáty se dočítají jen pro MP4
function addEntry({ id, title, duration }) {
  if (items.has(id)) return;
  if (!duration) {
    addVideo(id);
    return;
  }
  const item = createChip(id, title);
  item.state = 'ready';
  item.info = { id, title, duration, sizes: null };
}

async function loadSizes(item) {
  item.requested = true;
  const { id } = item.info;
  const result = await window.api.video(id);
  if (items.get(id) !== item) return;
  if (!result.error) {
    item.info = result;
  } else if (item.state === 'ready') {
    item.label = item.info.title;
    item.info = null;
    item.state = 'error';
    item.message = result.error;
  }
  renderFooter();
}

function loadMissingSizes() {
  if (settings.format !== 'mp4') return;
  for (const item of items.values()) {
    if (item.info && !item.info.sizes && !item.requested) loadSizes(item);
  }
}

async function addPlaylist(list) {
  const key = `list:${list}`;
  if (items.has(key)) return;
  const item = createChip(key, 'playlist…');
  renderFooter();
  const result = await window.api.playlist(list);
  if (items.get(key) !== item) return;
  if (result.error || !result.entries.length) {
    item.state = 'error';
    item.message = result.error || 'Playlist je prázdný';
    item.label = 'playlist';
    renderItem(item);
  } else {
    remove(key);
    result.entries.forEach(addEntry);
    loadMissingSizes();
  }
  renderFooter();
}

function add(text) {
  const { links, invalid } = parseInput(text);
  let duplicates = 0;
  for (const link of links) {
    if (link.type === 'playlist') addPlaylist(link.id);
    else if (items.has(link.id)) duplicates++;
    else addVideo(link.id);
  }
  const notes = [];
  if (invalid.length) notes.push(`Nerozpoznáno jako odkaz na YouTube: ${invalid.length}×`);
  if (duplicates) notes.push(`Už v zásobníku: ${duplicates}×`);
  $('hint').textContent = notes.join(' · ');
}

$('input').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  add(e.target.value);
  e.target.value = '';
});

// Vložení ze schránky rovnou vytvoří bublinky, ať je fokus kdekoli
document.addEventListener('paste', (e) => {
  e.preventDefault();
  add(e.clipboardData.getData('text'));
  $('input').value = '';
});

document.querySelectorAll('#formats button').forEach((button) => {
  button.addEventListener('click', () => {
    if (settings.format === button.dataset.format) return;
    settings.format = button.dataset.format;
    settingsChanged();
  });
});

$('quality').addEventListener('change', (e) => {
  settings[settings.format] = Number(e.target.value);
  settingsChanged();
});

$('clear').addEventListener('click', () => {
  [...items.keys()].forEach(remove);
  $('hint').textContent = '';
  $('open').hidden = true;
  batch = null;
  renderFooter();
});

$('open').addEventListener('click', () => window.api.openFolder());

$('go').addEventListener('click', async () => {
  if (busy) {
    batch.cancelled = true;
    window.api.cancel();
    return;
  }
  busy = true;
  $('hint').textContent = '';
  const ids = pending().map((i) => i.info.id);
  const current = { ids, startedAt: Date.now() };
  batch = current;
  $('open').hidden = true;
  renderFooter();
  const timer = setInterval(renderFooter, 1000);
  const result = await window.api.download({ ids, format: settings.format, quality: quality() });
  clearInterval(timer);
  busy = false;
  if (current.cancelled) batch = null;
  if (result.error) {
    $('hint').textContent = result.error;
  } else if (ids.some((id) => items.get(id)?.state === 'done')) {
    $('hint').textContent = `Uloženo do ${result.folder}`;
    $('open').hidden = false;
    if (!current.cancelled) window.api.openFolder();
  }
  renderFooter();
});

window.api.onProgress(({ id, state, percent, size, message }) => {
  const item = items.get(id);
  if (!item) return;
  if (state === 'downloading') {
    const now = Date.now();
    // Po opakovaném pokusu procenta začínají znovu
    if (item.state !== 'downloading' || percent < item.samples.at(-1).percent) item.samples = [];
    item.samples.push({ at: now, percent });
    while (item.samples.length > 2 && now - item.samples[0].at > 15000) item.samples.shift();
  }
  item.state = state === 'cancelled' ? 'ready' : state;
  item.percent = percent ?? item.percent;
  item.size = size ?? item.size;
  item.message = state === 'error' ? message : null;
  renderFooter();
});

renderFooter();
