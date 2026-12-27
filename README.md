# vid-get

<img src="assets/icon.png" width="96" alt="">

Desktopová appka pro Windows na hromadné stahování videí (MP4) a zvuku (MP3) z YouTube.

- Vlož jeden nebo víc odkazů (Ctrl+V). Každé video se objeví jako bublinka s názvem, křížkem ji odstraníš.
- Odkaz na playlist se rozbalí na jednotlivá videa. U videa z playlistu se bere jen to video.
- MP4 až do 4K (nabízejí se jen rozlišení, která videa opravdu mají), MP3 128 až 320 kbps. U každé položky i celkem vidíš odhadovanou velikost.
- Stahuje se do `Downloads\vid-get_dd-mm-yy`. MP4 se jmenuje podle titulu videa, MP3 jako `Interpret - Název` a má vložené tagy a obal.
- Během stahování vidíš postup a zbývající čas u každého souboru i celkem. Po dokončení se složka sama otevře.

## Stažení

Hotový instalátor pro 64bitové Windows najdeš v [posledním vydání](https://github.com/Bacilek/vid-get/releases/latest).

## Spuštění a instalace ze zdrojů

Potřebuješ [Node.js](https://nodejs.org) 22 nebo novější.

```bash
npm install
npm run fetch-bins   # stáhne yt-dlp a ffmpeg do bin/
npm start            # spustí appku
npm run dist         # vytvoří instalátor v dist/
```

Instalátor přidá zástupce na plochu a do nabídky Start. Není podepsaný, takže Windows SmartScreen může zobrazit varování.

Když stahování po čase přestane fungovat, appku restartuj: yt-dlp se při startu sám aktualizuje. Chyby se zapisují do `%APPDATA%\vid-get\log.txt`.

## Vývoj

```bash
npm test             # testy
npm run icon         # přegeneruje ikonku z assets/icon.svg
```

Stahuj jen obsah, ke kterému máš práva. Stahování z YouTube upravují jeho podmínky služby.

## Licence

MIT. Appka používá [yt-dlp](https://github.com/yt-dlp/yt-dlp) a [FFmpeg](https://ffmpeg.org), které mají vlastní licence.
