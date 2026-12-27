# vid-get

Desktopová appka (Electron, Windows) na hromadné stahování z YouTube do MP4/MP3. UI texty i komunikace s uživatelem česky, minimalistické UI.

## Architektura
- `src/main.js`: okno, IPC, fronty (metadata 3, stahování 2 souběžně), opakovaný pokus, log, dotaz při zavření.
- `src/ytdlp.js`: spouštění yt-dlp (kopie v userData, `-U` při startu), JS runtime je Node z Electronu, tagy a obal MP3 přes ffmpeg.
- `src/lib.js`: čisté funkce (odkazy, výběr formátu, odhady, názvy), sdílené s rendererem. Testy v `test/lib.test.js`.
- `src/preload.js`, `src/renderer/`: izolovaný renderer, CSP `default-src 'self'`.
- `scripts/`: stažení binárek s kontrolou SHA-256, generování ikonky.

## Rozhodnutí uživatele
- Složka `Downloads\vid-get_dd-mm-yy`; MP4 podle titulu, MP3 `Interpret - Název`.
- Z videa v playlistu jen to video. Nabízet jen rozlišení, která existují.
- Položky se odebírají jen křížkem. Historie stažených ani náhledy v bublinkách se nechtějí.

## Vydání
1. `npm version X.Y.Z --no-git-tag-version`, `npm test`, commit, push na `main`.
2. `npm run fetch-bins` (při čerstvém klonu), `npm run dist`.
3. Instalátor zkopírovat jako `vid-get-Setup-X.Y.Z.exe` (bez mezer) a `gh release create vX.Y.Z <soubor>`; do poznámek uvést yt-dlp a FFmpeg (GPL).
4. Nainstalovat `dist/vid-get Setup X.Y.Z.exe /S`, jinak zástupce spouští starou verzi.
