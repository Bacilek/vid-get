const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('./lib');
const ytdlp = require('./ytdlp');

const METADATA_PARALLEL = 3;
const DOWNLOAD_PARALLEL = 2;

const videos = new Map(); // id -> { title, duration, formats }
const jobs = new Map(); // id -> AbortController
const reserved = new Set(); // názvy souborů, které se právě stahují
let win;
let lastFolder = null;

function limiter(max) {
  let active = 0;
  const waiting = [];
  const next = () => {
    if (active >= max || !waiting.length) return;
    active++;
    const { task, resolve, reject } = waiting.shift();
    task().then(resolve, reject).finally(() => {
      active--;
      next();
    });
  };
  return (task) => new Promise((resolve, reject) => {
    waiting.push({ task, resolve, reject });
    next();
  });
}

const metadataQueue = limiter(METADATA_PARALLEL);
const downloadQueue = limiter(DOWNLOAD_PARALLEL);

const send = (data) => {
  if (win && !win.isDestroyed()) win.webContents.send('progress', data);
};

async function loadVideo(id) {
  const info = await metadataQueue(() => ytdlp.videoInfo(id));
  const duration = info.is_live ? null : info.duration || null;
  const formats = info.formats || [];
  videos.set(id, { title: info.title || id, duration, formats });
  const sizes = {};
  for (const h of lib.HEIGHTS) sizes[h] = lib.videoEstimate(formats, h, duration);
  return { id, title: info.title || id, duration, sizes, live: Boolean(info.is_live) };
}

async function download(id, format, quality, folder) {
  const { title, duration, formats } = videos.get(id);
  const { signal } = jobs.get(id);
  if (signal.aborted) throw new Error('Zrušeno');

  const ext = format;
  let label;
  let args;
  let weights = [1];
  if (format === 'mp3') {
    label = `${quality}k`;
    args = ['-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', `${quality}K`];
  } else {
    const pick = lib.pickVideo(formats, quality);
    if (!pick) throw new Error('Video nemá žádnou obrazovou stopu');
    label = `${pick.res}p`;
    const ids = [pick.video, pick.audio].filter(Boolean).map((f) => f.format_id).join('+');
    const fallback = `bv*[height<=${quality}]+ba/b[height<=${quality}]/bv*+ba/b`;
    args = ['-f', `${ids}/${fallback}`, '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
    const sizes = [pick.video, pick.audio].filter(Boolean).map((f) => lib.formatSize(f, duration) || 0);
    const total = sizes.reduce((a, b) => a + b, 0);
    if (total) weights = sizes.map((s) => s / total);
  }

  fs.mkdirSync(folder, { recursive: true });
  const key = (file) => path.join(folder, file).toLowerCase();
  const name = lib.uniqueName(`${lib.sanitizeName(title)} (${label})`, ext,
    (file) => reserved.has(key(file)) || fs.existsSync(path.join(folder, file)));
  reserved.add(key(`${name}.${ext}`));
  const temp = path.join(app.getPath('userData'), 'tmp', id);

  let stream = -1;
  let current = null;
  const onLine = (line) => {
    if (line.startsWith('PROGRESS ')) {
      const [, formatId, done, total, estimate] = line.split(' ');
      if (formatId !== current) {
        current = formatId;
        stream++;
      }
      const size = Number(total) || Number(estimate);
      if (!size) return;
      const before = weights.slice(0, stream).reduce((a, b) => a + b, 0);
      const part = Math.min(1, Number(done) / size) * (weights[stream] ?? 0);
      send({ id, state: 'downloading', percent: Math.min(99, Math.round((before + part) * 100)) });
    } else if (/^\[(Merger|ExtractAudio|VideoRemuxer)\]/.test(line)) {
      send({ id, state: 'processing' });
    }
  };

  try {
    send({ id, state: 'downloading', percent: 0 });
    await ytdlp.run([
      ...args, '--no-playlist', '--newline', '--no-mtime',
      '--progress-template',
      'download:PROGRESS %(info.format_id)s %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
      '-P', `home:${folder}`, '-P', `temp:${temp}`,
      '-o', `${name.replace(/%/g, '%%')}.%(ext)s`,
      '--', ytdlp.videoUrl(id),
    ], { onLine, signal });
    const size = fs.statSync(path.join(folder, `${name}.${ext}`)).size;
    send({ id, state: 'done', size });
  } finally {
    reserved.delete(key(`${name}.${ext}`));
    fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }, () => {});
  }
}

ipcMain.handle('video', async (_e, id) => {
  const link = lib.parseInput(`youtu.be/${id}`).links[0];
  if (!link) return { error: 'Neplatné ID videa' };
  try {
    return await loadVideo(link.id);
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('title', (_e, id) => (/^[A-Za-z0-9_-]{11}$/.test(id) ? ytdlp.quickTitle(id) : null));

ipcMain.handle('playlist', async (_e, list) => {
  if (!/^[A-Za-z0-9_-]+$/.test(list)) return { error: 'Neplatný playlist' };
  try {
    return { ids: await metadataQueue(() => ytdlp.playlistIds(list)) };
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('download', async (_e, { ids, format, quality }) => {
  const valid = format === 'mp3' ? lib.BITRATES : format === 'mp4' ? lib.HEIGHTS : [];
  if (!valid.includes(quality)) return { error: 'Neplatný formát' };
  const folder = path.join(app.getPath('downloads'), lib.folderName(new Date()));
  lastFolder = folder;
  const batch = ids.filter((id) => videos.has(id) && !jobs.has(id));
  batch.forEach((id) => {
    jobs.set(id, new AbortController());
    send({ id, state: 'queued' });
  });
  await Promise.all(batch.map((id) => downloadQueue(async () => {
    try {
      await download(id, format, quality, folder);
    } catch (err) {
      send({ id, state: jobs.get(id).signal.aborted ? 'cancelled' : 'error', message: err.message });
    } finally {
      jobs.delete(id);
    }
  })));
  return { folder };
});

ipcMain.handle('cancel', (_e, id) => {
  if (id) jobs.get(id)?.abort();
  else jobs.forEach((job) => job.abort());
});

ipcMain.handle('open-folder', () => {
  if (lastFolder) shell.openPath(lastFolder);
});

function createWindow() {
  win = new BrowserWindow({
    width: 640,
    height: 680,
    minWidth: 460,
    minHeight: 480,
    backgroundColor: '#111216',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    title: 'vid-get',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    ytdlp.init({
      binDir: app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, '..', 'bin'),
      dataDir: app.getPath('userData'),
    });
    fs.rmSync(path.join(app.getPath('userData'), 'tmp'), { recursive: true, force: true });
    createWindow();
  });
  app.on('before-quit', () => jobs.forEach((job) => job.abort()));
  app.on('window-all-closed', () => app.quit());
}
