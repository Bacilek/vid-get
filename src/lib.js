// Čisté funkce sdílené hlavním procesem, rendererem a testy.
(function () {
  const HEIGHTS = [360, 480, 720, 1080, 1440, 2160];
  const BITRATES = [128, 192, 256, 320];
  const ID = /^[A-Za-z0-9_-]{11}$/;

  function parseLink(token) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(token) ? token : `https://${token}`);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    let id = null;
    if (host === 'youtu.be') {
      id = parts[0];
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parts[0] === 'watch') id = url.searchParams.get('v');
      else if (['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1];
      else if (parts[0] === 'playlist') {
        const list = url.searchParams.get('list');
        return list && /^[A-Za-z0-9_-]+$/.test(list) ? { type: 'playlist', id: list } : null;
      }
    }
    return id && ID.test(id) ? { type: 'video', id } : null;
  }

  function parseInput(text) {
    const links = [];
    const invalid = [];
    for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
      const link = parseLink(token);
      if (link) links.push(link);
      else invalid.push(token);
    }
    return { links, invalid };
  }

  function folderName(date) {
    const two = (n) => String(n).padStart(2, '0');
    return `vid-get_${two(date.getDate())}-${two(date.getMonth() + 1)}-${two(date.getFullYear() % 100)}`;
  }

  function sanitizeName(title) {
    let name = String(title)
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120)
      .replace(/[. ]+$/, '');
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) name = `_${name}`;
    return name || 'video';
  }

  // taken(název souboru) říká, jestli už je jméno obsazené
  function uniqueName(base, ext, taken) {
    let name = base;
    for (let i = 2; taken(`${name}.${ext}`); i++) name = `${base} (${i})`;
    return name;
  }

  // U videí na výšku (shorts) rozhoduje kratší strana
  const resolution = (f) => Math.min(f.width || f.height || 0, f.height || f.width || 0);

  function formatSize(f, duration) {
    if (!f) return 0;
    if (f.filesize || f.filesize_approx) return f.filesize || f.filesize_approx;
    return f.tbr && duration ? (f.tbr * 1000 / 8) * duration : null;
  }

  const hasVideo = (f) => f.vcodec && f.vcodec !== 'none' && resolution(f) > 0;
  const hasAudio = (f) => f.acodec && f.acodec !== 'none';

  function best(list, score) {
    return list.reduce((top, f) => {
      if (!top) return f;
      const a = score(f);
      const b = score(top);
      const i = a.findIndex((v, k) => v !== b[k]);
      return i >= 0 && a[i] > b[i] ? f : top;
    }, null);
  }

  // Vybere stopy pro MP4 v požadovaném rozlišení (nebo nejbližším nižším).
  function pickVideo(formats, height) {
    const direct = (list) => {
      const https = list.filter((f) => String(f.protocol || '').startsWith('http'));
      return https.length ? https : list;
    };
    const videos = direct(formats.filter(hasVideo));
    if (!videos.length) return null;
    const all = videos.map(resolution);
    const lower = all.filter((r) => r <= height);
    const res = lower.length ? Math.max(...lower) : Math.min(...all);
    const codec = (f) => {
      const c = f.vcodec || '';
      if (res <= 1080 && c.startsWith('avc')) return 3;
      return c.startsWith('vp') ? 2 : 1;
    };
    const video = best(videos.filter((f) => resolution(f) === res), (f) => [
      hasAudio(f) ? 0 : 1, codec(f), f.fps || 0, f.tbr || 0,
    ]);
    let audio = null;
    if (!hasAudio(video)) {
      audio = best(direct(formats.filter((f) => hasAudio(f) && !hasVideo(f))), (f) => [
        f.language_preference || 0,
        /drc/.test(f.format_id) ? 0 : 1,
        String(f.acodec).startsWith('mp4a') ? 1 : 0,
        f.abr || f.tbr || 0,
      ]);
    }
    return { res, video, audio };
  }

  function videoEstimate(formats, height, duration) {
    const pick = pickVideo(formats, height);
    if (!pick) return null;
    const v = formatSize(pick.video, duration);
    const a = formatSize(pick.audio, duration);
    return { res: pick.res, size: v === null || a === null ? null : v + a };
  }

  // Nabídka rozlišení podle toho, co videa v zásobníku opravdu mají.
  // sizes: pro každé video výsledky videoEstimate podle HEIGHTS
  function videoOptions(sizes) {
    const options = [];
    let previous = null;
    for (const height of HEIGHTS) {
      const found = sizes.map((s) => s[height]?.res || 0);
      if (!found.some((res, i) => res && (!previous || res > previous[i]))) continue;
      options.push({ value: height, res: Math.max(...found) });
      previous = found;
    }
    return options;
  }

  const audioEstimate = (kbps, duration) => (duration ? (kbps * 1000 / 8) * duration : null);

  function humanSize(bytes) {
    if (bytes === null || bytes === undefined) return '?';
    const units = ['B', 'kB', 'MB', 'GB'];
    let i = 0;
    while (bytes >= 1000 && i < units.length - 1) {
      bytes /= 1000;
      i++;
    }
    return `${bytes.toFixed(i < 2 || bytes >= 100 ? 0 : 1).replace('.', ',')} ${units[i]}`;
  }

  // Celkový postup dávky: parts = [{ weight, fraction }], zbývající čas z dosavadní rychlosti
  function progress(parts, elapsedMs) {
    const total = parts.reduce((sum, p) => sum + p.weight, 0);
    const done = parts.reduce((sum, p) => sum + p.weight * p.fraction, 0);
    const fraction = total ? done / total : 0;
    const known = fraction >= 0.02 && elapsedMs >= 2000;
    return {
      percent: Math.floor(fraction * 100),
      remaining: known ? (elapsedMs * (1 - fraction)) / fraction : null,
    };
  }

  // Zbývající čas souboru z nedávné rychlosti; samples = [{ at, percent }]
  function recentEta(samples, now) {
    const first = samples?.[0];
    const last = samples?.[samples.length - 1];
    if (!first || now - first.at < 2000 || last.percent <= first.percent) return null;
    return ((now - first.at) * (100 - last.percent)) / (last.percent - first.percent);
  }

  function formatTime(ms) {
    const seconds = Math.max(1, Math.round(ms / 1000));
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }

  // Interpret a název skladby: údaje z YouTube Music, jinak "Interpret - Název" z titulu,
  // jinak jako zdroj poslouží jméno kanálu
  function songInfo(meta) {
    const list = meta.artists?.length ? meta.artists : [meta.artist];
    const known = [...new Set(list.filter(Boolean))].join(', ');
    const album = meta.album || '';
    if (known && meta.track) return { artist: known, title: meta.track, album };
    const junk = /\s*[([][^)\]]*\b(official|oficial|oficiální|video|audio|lyrics?|visuali[sz]er|klip|videoklip|hd|hq|4k|remaster(ed)?)\b[^)\]]*[)\]]/gi;
    const clean = String(meta.title || '').replace(junk, '').trim() || String(meta.title || '');
    const split = clean.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (split) return { artist: split[1].trim(), title: split[2].trim(), album };
    const channel = String(meta.channel || meta.uploader || '')
      .replace(/(\s+-\s+Topic|VEVO|\s+Official)$/i, '').trim();
    return { artist: known || channel, title: meta.track || clean, album };
  }

  const api = {
    HEIGHTS, BITRATES, parseInput, folderName, sanitizeName, uniqueName,
    pickVideo, formatSize, videoEstimate, videoOptions, audioEstimate, humanSize, progress, recentEta, formatTime, songInfo,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else window.lib = api;
})();
