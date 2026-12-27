// Stáhne yt-dlp a ffmpeg do bin/ a ověří kontrolní součty.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const BIN = path.join(__dirname, '..', 'bin');
const YTDLP = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const FFMPEG = 'https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/';
const FFMPEG_ZIP = 'ffmpeg-master-latest-win64-gpl-shared.zip';

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function downloadVerified(base, name, sumsName) {
  console.log(`Stahuji ${name}…`);
  const [data, sums] = await Promise.all([download(base + name), download(base + sumsName)]);
  const line = sums.toString().split('\n').find((l) => l.trim().split(/\s+/)[1] === name);
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  if (!line || line.split(/\s+/)[0] !== hash) throw new Error(`Nesouhlasí kontrolní součet: ${name}`);
  return data;
}

async function main() {
  fs.rmSync(BIN, { recursive: true, force: true });
  fs.mkdirSync(path.join(BIN, 'ffmpeg'), { recursive: true });

  fs.writeFileSync(path.join(BIN, 'yt-dlp.exe'), await downloadVerified(YTDLP, 'yt-dlp.exe', 'SHA2-256SUMS'));

  const zip = path.join(BIN, FFMPEG_ZIP);
  const tmp = path.join(BIN, 'tmp');
  fs.writeFileSync(zip, await downloadVerified(FFMPEG, FFMPEG_ZIP, 'checksums.sha256'));
  fs.mkdirSync(tmp);
  // tar z Windows umí rozbalit i zip
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', tmp]);
  const root = path.join(tmp, fs.readdirSync(tmp)[0]);
  for (const file of fs.readdirSync(path.join(root, 'bin'))) {
    if (file === 'ffplay.exe') continue;
    fs.copyFileSync(path.join(root, 'bin', file), path.join(BIN, 'ffmpeg', file));
  }
  fs.copyFileSync(path.join(root, 'LICENSE.txt'), path.join(BIN, 'ffmpeg', 'LICENSE.txt'));
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(zip);
  console.log('Hotovo.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
