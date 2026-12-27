# <img src="assets/icon.png" width="40" alt=""> vid-get

Desktopová appka pro Windows na hromadné stahování videí (MP4) a zvuku (MP3) z YouTube.

<img src="docs/screenshot.png" width="520" alt="Okno appky se třemi videi v zásobníku">

## Instalace

1. Stáhni `vid-get-Setup-<verze>.exe` z [posledního vydání](https://github.com/Bacilek/vid-get/releases/latest) (64bitové Windows).
2. Spusť ho. Instalátor není podepsaný, takže se může ukázat SmartScreen: „Další informace“ → „Přesto spustit“.
3. Nainstaluje se jen pro tvůj účet, bez administrátora, se zástupcem na ploše a v nabídce Start. Nic dalšího není potřeba.

**Odinstalace:** Nastavení → Aplikace → Nainstalované aplikace → vid-get. Stažené soubory zůstanou.

## Použití

- **Vkládání:** Ctrl+V kdekoli v okně, klidně víc odkazů najednou. Každé video je bublinka s názvem, křížkem ji odstraníš.
- **Playlisty:** odkaz na playlist se rozbalí na jednotlivá videa. U videa z playlistu (`&list=`) se bere jen to video.
- **Formát:** MP4 až do 4K (nabízejí se jen rozlišení, která videa opravdu mají), nebo MP3 128 až 320 kbps.
- **Velikost:** odhad u každé položky i celkem.
- **Stahování:** postup a zbývající čas u souborů i celkem. Po dokončení se otevře složka.

### Kam se ukládá

`Downloads\vid-get_dd-mm-yy`

- MP4 se jmenuje podle titulu videa.
- MP3 se jmenuje `Interpret - Název` a má vložené tagy a obal z náhledu videa. Když interpreta nejde zjistit, použije se jméno kanálu.
- Existující soubory se nepřepisují, nový dostane ` (2)`.

## Když něco nefunguje

- Appku restartuj. yt-dlp se při každém startu sám aktualizuje, což po změnách na YouTube obvykle stačí.
- Chyby se zapisují do `%APPDATA%\vid-get\log.txt`.
- 1440p a 4K jsou v kodecích VP9/AV1. Pokud je přehrávač neotevře, pomůže VLC.
- Samotná appka se neaktualizuje, novou verzi nainstaluješ stejným postupem přes starou.

## Vývoj

Potřebuješ [Node.js](https://nodejs.org) 22 nebo novější.

```bash
git clone https://github.com/Bacilek/vid-get
cd vid-get
npm install
npm run fetch-bins   # yt-dlp a ffmpeg do bin/
npm start            # spuštění
npm test             # testy
npm run dist         # instalátor v dist/
npm run icon         # ikonka z assets/icon.svg
```

Architektura a postup vydání jsou v [CLAUDE.md](CLAUDE.md).

## Licence

MIT. Instalátor obsahuje [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) a [FFmpeg](https://ffmpeg.org) (GPL, [sestavení a zdrojové kódy](https://github.com/yt-dlp/FFmpeg-Builds)).

Stahuj jen obsah, ke kterému máš práva. Stahování z YouTube upravují jeho podmínky služby.
