const test = require('node:test');
const assert = require('node:assert');
const lib = require('../src/lib');

test('rozpozná tvary odkazů na video', () => {
  const id = 'dQw4w9WgXcQ';
  for (const url of [
    `https://www.youtube.com/watch?v=${id}&list=PL123&index=2`,
    `youtu.be/${id}?t=10`,
    `https://youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://music.youtube.com/watch?v=${id}`,
  ]) {
    assert.deepStrictEqual(lib.parseInput(url).links, [{ type: 'video', id }], url);
  }
});

test('rozpozná playlist a odmítne cizí nebo poškozené odkazy', () => {
  assert.deepStrictEqual(lib.parseInput('https://youtube.com/playlist?list=PLab_c-1').links,
    [{ type: 'playlist', id: 'PLab_c-1' }]);
  const bad = lib.parseInput('https://example.com/watch?v=dQw4w9WgXcQ youtu.be/kratke ahoj');
  assert.strictEqual(bad.links.length, 0);
  assert.strictEqual(bad.invalid.length, 3);
});

test('název složky je dd-mm-yy', () => {
  assert.strictEqual(lib.folderName(new Date(2027, 0, 5)), 'vid-get_05-01-27');
});

test('názvy souborů jsou bezpečné a unikátní', () => {
  assert.strictEqual(lib.sanitizeName('A/B: "c"? *'), 'A B c');
  assert.strictEqual(lib.sanitizeName('CON'), '_CON');
  assert.strictEqual(lib.sanitizeName('...'), 'video');
  const taken = new Set(['x.mp4', 'x (2).mp4']);
  assert.strictEqual(lib.uniqueName('x', 'mp4', (f) => taken.has(f)), 'x (3)');
});

const formats = [
  { format_id: '137', vcodec: 'avc1', acodec: 'none', width: 1920, height: 1080, filesize: 900, protocol: 'https' },
  { format_id: '248', vcodec: 'vp9', acodec: 'none', width: 1920, height: 1080, filesize: 700, protocol: 'https' },
  { format_id: '136', vcodec: 'avc1', acodec: 'none', width: 1280, height: 720, tbr: 8, protocol: 'https' },
  { format_id: '140', vcodec: 'none', acodec: 'mp4a', abr: 128, filesize: 100, protocol: 'https' },
  { format_id: '251', vcodec: 'none', acodec: 'opus', abr: 160, filesize: 120, protocol: 'https' },
];

test('vybere H.264 a m4a, jinak nejbližší nižší rozlišení', () => {
  const pick = lib.pickVideo(formats, 2160);
  assert.deepStrictEqual([pick.res, pick.video.format_id, pick.audio.format_id], [1080, '137', '140']);
  assert.strictEqual(lib.pickVideo(formats, 360).res, 720);
});

test('odhad velikosti', () => {
  assert.strictEqual(lib.videoEstimate(formats, 1080, 60).size, 1000);
  assert.strictEqual(lib.videoEstimate(formats, 720, 60).size, 60100);
  assert.strictEqual(lib.audioEstimate(192, 60), 1440000);
  assert.strictEqual(lib.audioEstimate(192, null), null);
});

test('čitelná velikost', () => {
  assert.strictEqual(lib.humanSize(1440000), '1,4 MB');
  assert.strictEqual(lib.humanSize(null), '?');
});

test('nabídne jen rozlišení, která videa opravdu mají', () => {
  const sizes = (max) => Object.fromEntries(lib.HEIGHTS.map((h) => [h, { res: Math.min(h, max) }]));
  const values = (list) => lib.videoOptions(list).map((o) => `${o.value}:${o.res}`);
  assert.deepStrictEqual(values([sizes(720)]), ['360:360', '480:480', '720:720']);
  assert.deepStrictEqual(values([sizes(240)]), ['360:240']);
  assert.deepStrictEqual(values([sizes(240), sizes(1080)]),
    ['360:360', '480:480', '720:720', '1080:1080']);
});

test('postup dávky a zbývající čas', () => {
  const parts = [{ weight: 300, fraction: 1 }, { weight: 100, fraction: 0 }];
  assert.deepStrictEqual(lib.progress(parts, 30000), { percent: 75, remaining: 10000 });
  assert.strictEqual(lib.progress(parts, 500).remaining, null);
  assert.strictEqual(lib.formatTime(10000), '10 s');
  assert.strictEqual(lib.formatTime(125000), '2 min 5 s');
});

test('čas souboru se počítá z nedávné rychlosti', () => {
  const samples = [{ at: 10000, percent: 40 }, { at: 20000, percent: 60 }];
  assert.strictEqual(lib.recentEta(samples, 20000), 20000);
  assert.strictEqual(lib.recentEta(samples, 11000), null);
  assert.strictEqual(lib.recentEta([], 11000), null);
});

test('interpret a název skladby', () => {
  const info = (meta) => { const s = lib.songInfo(meta); return [s.artist, s.title]; };
  assert.deepStrictEqual(info({ title: 'x', artists: ['Olympic', 'Olympic'], track: 'Dávno' }), ['Olympic', 'Dávno']);
  assert.deepStrictEqual(info({ title: 'Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)' }),
    ['Rick Astley', 'Never Gonna Give You Up']);
  assert.deepStrictEqual(info({ title: 'Dávno', channel: 'Olympic - Topic' }), ['Olympic', 'Dávno']);
  assert.deepStrictEqual(info({ title: 'Song (feat. X)', uploader: 'BandVEVO' }), ['Band', 'Song (feat. X)']);
});
