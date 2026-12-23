# Portfolio Terezy Velikovské

[Otevřít pracovní plochu](https://ventolinlover98.github.io/Portfolio/)

Statický web v HTML, CSS a JavaScriptu bez sestavování a knihoven v prohlížeči.
Pro místní náhled spusť v kořeni projektu `python3 -m http.server 4173` a otevři
[localhost:4173](http://localhost:4173/).

## Ovládání

Okno se přesouvá myší nebo prstem za modrou lištu. Z klávesnice přejdi
tabulátorem na lištu a použij šipky. Se Shiftem se okno posune po jednom pixelu.
Při minimalizaci se okno plynule zúží do své položky ve spodní liště.
Kliknutím na ni se vrátí na původní místo. Tlačítka X a Hello!
okno zavřou. Obnovení stránky vrátí výchozí rozložení. Motiv Start je součástí
původní grafiky plochy. V této verzi nemá nabídku.

Ikona reproduktoru vlevo nahoře vypíná a zapíná zvuk kliknutí.
Při první návštěvě je zvuk zapnutý. Prohlížeč si volbu zapamatuje,
pokud má web povolené místní úložiště.

## Kde co upravit

- `index.html` obsahuje plochu, jednotlivá okna a spodní lištu.
- `css/desktop.css` určuje ořez tapety, bezpečné okraje, lištu a kurzory. U kurzorů
  jsou za URL uvedené souřadnice aktivního bodu. Přesýpací hodiny jsou připravené
  pro prvky s `aria-busy="true"`.
- `css/windows.css` obsahuje rozměry okna, barvy, stavy tlačítek a úpravy pro dotyk.
- `css/crt.css` začíná proměnnými pro řádky (`--scanline`), RGB masku
  (`--phosphor`), ztmavení okrajů (`--vignette`), odlesk (`--glass-light`),
  záři (`--bloom-size`), kolísání jasu (`--flicker`), barevný posun textu
  (`--rgb-shift`) a délku zapnutí (`--power-time`). Systémová volba omezení
  pohybu vypne animaci zapnutí, kolísání jasu i animace minimalizace a obnovení.
- `assets/desktop.webp` je tapeta z Desktop.svg v původním rozlišení 1170 × 832
  převedená do WebP s kvalitou 95. Při změně názvu uprav i preload v HTML.
  Grafika Start a ikony jsou samostatné části dodaných SVG. `assets/cursors/`
  obsahuje optimalizované PNG. Písmo `assets/world.woff` obsahuje jen znaky
  z předlohy Hello world.svg. Pro delší české texty použij systémové písmo
  nebo doplň plnou znakovou sadu.
- `js/main.js` spouští plochu po načtení grafiky a písma. `js/window-manager.js`
  spravuje pozici, pořadí, tlačítka, přesouvání, změny rozměrů a dolní lištu.
- `js/sound.js` přehrává `assets/click.mp3` a přepíná ikony `sound_on.svg`
  a `sound_off.svg`. Při optimalizaci ponech dodané soubory beze změny
  a zachovej přesné znění textů včetně velikosti písmen a interpunkce.

## Přidání okna

V `.desktop` zkopíruj sekci `.window`. Změň její `id`, název v `data-task`,
text a `id` nadpisu i odpovídající `aria-labelledby`. Nech záhlaví `.titlebar`
a tlačítka s `data-action="minimize"` a `data-action="close"`. Doplň vlastní obsah
do `.window-body` a nahraď třídu `greeting` vlastní třídou. Případné další ovládací
prvky v záhlaví mohou vyloučit tažení atributem `data-no-drag`.

Při načtení se všechna okna na ploše zaregistrují automaticky.
Nově vložené nebo zavřené okno otevřeš voláním `manager.open(element)`.
Pro změnu šířky konkrétního okna nastav jeho CSS proměnnou `--window-width`.

## Publikování a ověření

V nastavení Pages je zdrojem GitHub Actions. Po odeslání do větve `main`
workflow publikuje jen `index.html`, `assets/`, `css/` a `js/` a otestuje
výslednou adresu v Chromu. Při přidání nové složky s obsahem ji zahrň i do
kroku kopírování v `.github/workflows/pages.yml`.

Pro volitelné testy s lokálním serverem použij Node.js, Google Chrome a příkazy
`npm install --ignore-scripts --no-save --no-package-lock playwright-core@1.58.2`
a `node tests/desktop.cjs`. Alternativní cestu k Chromiu nastav přes `CHROME_BIN`.
