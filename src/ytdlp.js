const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

let exe;
let ffmpegDir;
let ready = Promise.resolve();

// yt-dlp.exe se kopíruje do userData, aby se mohl sám aktualizovat.
function init({ binDir, dataDir }) {
  const bundled = path.join(binDir, 'yt-dlp.exe');
  exe = path.join(dataDir, 'yt-dlp.exe');
  ffmpegDir = path.join(binDir, 'ffmpeg');
  fs.mkdirSync(dataDir, { recursive: true });
  try {
    if (!fs.existsSync(exe) || fs.statSync(bundled).mtimeMs > fs.statSync(exe).mtimeMs) {
      fs.copyFileSync(bundled, exe);
    }
  } catch {
    exe = bundled;
    return;
  }
  ready = new Promise((resolve) => {
    execFile(exe, ['--ignore-config', '-U'], { timeout: 60000, windowsHide: true }, () => resolve());
  });
}

function killTree(child) {
  if (child.exitCode === null) {
    execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }, () => {});
  }
}

function errorText(stderr) {
  const line = stderr.split('\n').reverse().find((l) => l.startsWith('ERROR:'));
  return line ? line.replace(/^ERROR:\s*(\[[^\]]+\]\s*[\w-]+:\s*)?/, '').trim() : 'yt-dlp selhal';
}

async function run(args, { onLine, signal } = {}) {
  await ready;
  if (signal?.aborted) throw new Error('Zrušeno');
  const base = [
    '--ignore-config', '--encoding', 'utf-8', '--ffmpeg-location', ffmpegDir,
    // YouTube potřebuje JS runtime; poslouží Node zabudovaný v Electronu
    '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [...base, ...args], {
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    const abort = () => killTree(child);
    signal?.addEventListener('abort', abort, { once: true });
    let stdout = '';
    let stderr = '';
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (!onLine) {
        stdout += chunk;
        return;
      }
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop();
      lines.forEach(onLine);
    });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(new Error('Zrušeno'));
      else if (code === 0) resolve(stdout);
      else reject(Object.assign(new Error(errorText(stderr)), { detail: stderr.slice(-4000) }));
    });
  });
}

const videoUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

async function videoInfo(id, signal) {
  return JSON.parse(await run(['-J', '--no-playlist', '--', videoUrl(id)], { signal }));
}

// Uloží MP3 s tagy a čtvercovým obalem; zvuk se jen kopíruje
function tagMp3({ input, output, cover, tags }, signal) {
  const args = ['-v', 'error', '-y', '-i', input];
  if (cover) args.push('-i', cover);
  args.push('-map', '0:a', '-c:a', 'copy');
  if (cover) {
    args.push('-map', '1:v', '-c:v', 'mjpeg', '-q:v', '4',
      '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale='min(600,iw)':-1",
      '-disposition:v', 'attached_pic', '-metadata:s:v', 'comment=Cover (front)');
  }
  for (const [key, value] of Object.entries(tags)) {
    if (value) args.push('-metadata', `${key}=${value}`);
  }
  args.push('-id3v2_version', '3', output);
  return new Promise((resolve, reject) => {
    execFile(path.join(ffmpegDir, 'ffmpeg.exe'), args, { windowsHide: true, signal },
      (err, _out, stderr) => (err ? reject(Object.assign(new Error('Uložení MP3 selhalo'), { detail: stderr })) : resolve()));
  });
}

// Náhled videa jako obal; když není, obejdeme se bez něj
async function fetchCover(id, file, signal) {
  for (const name of ['maxresdefault', 'mqdefault']) {
    try {
      const res = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`,
        { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
      if (!res.ok) continue;
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return file;
    } catch {
      if (signal.aborted) break;
    }
  }
  return null;
}

// Samotný název je k dispozici mnohem dřív než formáty z yt-dlp
async function quickTitle(id) {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl(id))}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return res.ok ? (await res.json()).title || null : null;
  } catch {
    return null;
  }
}

// Jeden dotaz vrátí ID, názvy i délky všech videí
async function playlistEntries(list, signal) {
  const url = `https://www.youtube.com/playlist?list=${list}`;
  const out = await run(['-J', '--flat-playlist', '--', url], { signal });
  return (JSON.parse(out).entries || [])
    .filter((e) => e.id)
    .map((e) => ({ id: e.id, title: e.title || e.id, duration: e.duration || null }));
}

module.exports = { init, run, videoUrl, videoInfo, quickTitle, playlistEntries, tagMp3, fetchCover };
