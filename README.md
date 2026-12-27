# vid-get

<img src="assets/icon.png" width="96" alt="">

Desktopová appka pro Windows na hromadné stahování videí (MP4) a zvuku (MP3) z YouTube.

- Vlož jeden nebo víc odkazů (Ctrl+V). Každé video se objeví jako bublinka s názvem, kliknutím ji odstraníš.
- Odkaz na playlist se rozbalí na jednotlivá videa. U videa z playlistu se bere jen to video.
- MP4 až do 4K (nabízejí se jen rozlišení, která videa opravdu mají), MP3 128 až 320 kbps. U každé položky i celkem vidíš odhadovanou velikost.
- Stahuje se do `Downloads\vid-get_dd-mm-yy`. Soubor se jmenuje podle titulu videa.

## Spuštění a instalace

Potřebuješ [Node.js](https://nodejs.org) 22 nebo novější.

```bash
npm install
npm run fetch-bins   # stáhne yt-dlp a ffmpeg do bin/
npm start            # spustí appku
npm run dist         # vytvoří instalátor v dist/
```

Instalátor přidá zástupce na plochu a do nabídky Start. Není podepsaný, takže Windows SmartScreen může zobrazit varování.

Když stahování po čase přestane fungovat, appku restartuj: yt-dlp se při startu sám aktualizuje.

## Vývoj

```bash
npm test             # testy
npm run icon         # přegeneruje ikonku z assets/icon.svg
```

Stahuj jen obsah, ke kterému máš práva. Stahování z YouTube upravují jeho podmínky služby.

## Licence

MIT. Appka používá [yt-dlp](https://github.com/yt-dlp/yt-dlp) a [FFmpeg](https://ffmpeg.org), které mají vlastní licence.
