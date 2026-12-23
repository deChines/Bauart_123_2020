#!/usr/bin/env python3
"""
Liest die Bild-Ordner, erzeugt web-optimierte Kopien und schreibt
assets/js/projekte-data.js.

Ablauf
------
1. Jeder Unterordner von images/gallery/projekte/ wird ein Projekt auf der Website.
2. Jedes Bild darin wird verkleinert und als JPEG nach images/web/projekte/ gelegt.
3. Die Team-Fotos aus images/gallery/team/ landen in images/web/team/.
4. Die Website laedt ausschliesslich aus images/web/.
5. Die Projektliste wird zusaetzlich als Text in index.html (fuer Besucher und
   Crawler ohne JavaScript) und in llms.txt (fuer KI-Assistenten) nachgefuehrt,
   und images/og.jpg (Vorschaubild beim Teilen) wird aus dem ersten Titelbild
   erzeugt.

WICHTIG
-------
* images/gallery/  = deine Originale. Werden NIE veraendert oder geloescht.
* images/web/      = wird von diesem Skript erzeugt. Nicht von Hand bearbeiten,
                     der Inhalt wird bei jedem Lauf neu abgeglichen. Dateien,
                     deren Original geloescht wurde, werden hier mit entfernt.

Regeln
------
* Ordner und Bilder werden "natuerlich" sortiert: 1, 2, 10 (nicht 1, 10, 2),
  Gross-/Kleinschreibung egal. "Bild_2.jpg" kommt also vor "Bild_10.jpg".
* Die Reihenfolge der Projekte steuerst du mit einer Zahl im Ordnernamen,
  z.B. "01_Haus Meier". Die Zahl wird im Titel auf der Website weggelassen,
  Unterstriche werden zu Leerzeichen.
* Das erste Bild (in dieser Reihenfolge) ist das Titelbild der Kachel.
* Versteckte Dateien und Nicht-Bilder werden ignoriert, leere Ordner ausgelassen.
* Schon erzeugte Bilder werden uebersprungen, solange sich das Original nicht
  geaendert hat. Der erste Lauf dauert also laenger als die spaeteren.

Aufruf:  python3 update_projekte.py [--force]
         (oder einfach start.command doppelklicken)
         --force erzeugt alle Web-Bilder neu, auch unveraenderte.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent

PROJEKTE_SRC = ROOT / "images" / "gallery" / "projekte"
PROJEKTE_OUT = ROOT / "images" / "web" / "projekte"
TEAM_SRC = ROOT / "images" / "gallery" / "team"
TEAM_OUT = ROOT / "images" / "web" / "team"
LOGO_SRC = ROOT / "images" / "gallery" / "logo" / "logo.png"
LOGO_OUT = ROOT / "images" / "web" / "logo" / "logo.png"
WEB_ROOT = ROOT / "images" / "web"
MANIFEST = WEB_ROOT / ".manifest.json"
OUTPUT = ROOT / "assets" / "js" / "projekte-data.js"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".tif", ".tiff", ".bmp", ".heic"}

# Laengste Bildkante in Pixeln und JPEG-Qualitaet.
# Projektbilder werden in der Lightbox gross gezeigt, Team-Fotos nur klein.
PROJEKT_MAX_EDGE, PROJEKT_QUALITY = 1600, 80
TEAM_MAX_EDGE, TEAM_QUALITY = 1600, 80
# Das Logo bleibt PNG (es braucht den transparenten Hintergrund), wird aber
# verkleinert und auf wenige Farben reduziert - es ist ohnehin einfarbig.
LOGO_MAX_EDGE, LOGO_COLORS = 800, 64

# Aendert sich dieser Wert, werden alle Bilder neu erzeugt.
SETTINGS = (f"v2 p={PROJEKT_MAX_EDGE}/{PROJEKT_QUALITY} t={TEAM_MAX_EDGE}/{TEAM_QUALITY}"
            f" l={LOGO_MAX_EDGE}/{LOGO_COLORS}")


def natural_key(text):
    """Sortierung, bei der 'img2' vor 'img10' kommt und Gross/Klein egal ist."""
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", text)]


def title_from_folder(name):
    """'01_Haus Meier' -> 'Haus Meier'; 'Haus_2' -> 'Haus 2'."""
    title = re.sub(r"^\d+[\s._-]*", "", name).replace("_", " ").strip()
    return title or name


def human(size):
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024 or unit == "GB":
            return f"{size:.0f} {unit}" if unit != "GB" else f"{size:.1f} GB"
        size /= 1024


def images_in(folder):
    return sorted(
        (f for f in folder.iterdir()
         if f.is_file() and not f.name.startswith(".")
         and f.suffix.lower() in IMAGE_EXTENSIONS),
        key=lambda f: natural_key(f.name),
    )


# ---------------------------------------------------------------- Konvertierung

try:
    from PIL import Image, ImageOps
    HAVE_PIL = True
except ImportError:
    HAVE_PIL = False

HAVE_SIPS = shutil.which("sips") is not None


def convert_pil(src, dst, max_edge, quality):
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)          # gedrehte Handy-/Kamerafotos richtig stellen
        if im.mode in ("RGBA", "LA", "P"):        # Transparenz auf Weiss legen (JPEG kann kein Alpha)
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (255, 255, 255))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        elif im.mode != "RGB":
            im = im.convert("RGB")
        if max(im.size) > max_edge:
            im.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
        im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)


def convert_sips(src, dst, max_edge, quality):
    subprocess.run(
        ["sips", "-Z", str(max_edge), "-s", "format", "jpeg",
         "-s", "formatOptions", str(quality), str(src), "--out", str(dst)],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def convert(src, dst, max_edge, quality):
    dst.parent.mkdir(parents=True, exist_ok=True)
    if HAVE_PIL:
        convert_pil(src, dst, max_edge, quality)
    elif HAVE_SIPS:
        convert_sips(src, dst, max_edge, quality)
    else:
        sys.exit("Weder Pillow noch sips gefunden - kann keine Bilder umrechnen.")


# ---------------------------------------------------------------- Hauptlogik

class Builder:
    def __init__(self, force=False):
        self.force = force
        self.old = {}
        if MANIFEST.is_file() and not force:
            try:
                data = json.loads(MANIFEST.read_text(encoding="utf-8"))
                if data.get("settings") == SETTINGS:
                    self.old = data.get("files", {})
            except (ValueError, OSError):
                pass
        self.new = {}
        self.made = self.kept = 0
        self.src_bytes = self.out_bytes = 0

    def build(self, src, out_dir, max_edge, quality, used_names):
        """Erzeugt die Web-Version von 'src' und gibt den Pfad ab ROOT zurueck."""
        stem = src.stem
        name = stem + ".jpg"
        n = 2
        while name.lower() in used_names:          # a.png und a.jpg wuerden kollidieren
            name = f"{stem}-{n}.jpg"
            n += 1
        used_names.add(name.lower())

        dst = out_dir / name
        rel_src = src.relative_to(ROOT).as_posix()
        rel_dst = dst.relative_to(ROOT).as_posix()
        stat = src.stat()
        stamp = [int(stat.st_mtime), stat.st_size, rel_dst]

        if not self.force and self.old.get(rel_src) == stamp and dst.is_file():
            self.kept += 1
        else:
            convert(src, dst, max_edge, quality)
            self.made += 1

        self.new[rel_src] = stamp
        self.src_bytes += stat.st_size
        self.out_bytes += dst.stat().st_size
        return rel_dst

    def projects(self):
        if not PROJEKTE_SRC.is_dir():
            sys.exit(f"Ordner nicht gefunden: {PROJEKTE_SRC}")

        folders = sorted(
            (d for d in PROJEKTE_SRC.iterdir() if d.is_dir() and not d.name.startswith(".")),
            key=lambda d: natural_key(d.name),
        )

        projects = []
        for folder in folders:
            sources = images_in(folder)
            if not sources:
                print(f"  uebersprungen (keine Bilder)  {folder.name}")
                continue
            used = set()
            out_dir = PROJEKTE_OUT / folder.name
            paths = [self.build(s, out_dir, PROJEKT_MAX_EDGE, PROJEKT_QUALITY, used) for s in sources]
            projects.append({
                "folder": folder.name,
                "title": title_from_folder(folder.name),
                "images": paths,
            })
            print(f"  {folder.name:<28} {len(paths):>3} Bilder")
        return projects

    def team(self):
        if not TEAM_SRC.is_dir():
            return
        sources = images_in(TEAM_SRC)
        if not sources:
            return
        used = set()
        for s in sources:
            self.build(s, TEAM_OUT, TEAM_MAX_EDGE, TEAM_QUALITY, used)
        print(f"  {'team':<28} {len(sources):>3} Fotos")

    def logo(self):
        """Logo verkleinern, aber als PNG mit Transparenz behalten."""
        if not LOGO_SRC.is_file():
            return
        rel_src = LOGO_SRC.relative_to(ROOT).as_posix()
        rel_dst = LOGO_OUT.relative_to(ROOT).as_posix()
        stat = LOGO_SRC.stat()
        stamp = [int(stat.st_mtime), stat.st_size, rel_dst]

        if not self.force and self.old.get(rel_src) == stamp and LOGO_OUT.is_file():
            self.kept += 1
        elif HAVE_PIL:
            LOGO_OUT.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(LOGO_SRC) as im:
                im = im.convert("RGBA")
                if max(im.size) > LOGO_MAX_EDGE:
                    im.thumbnail((LOGO_MAX_EDGE, LOGO_MAX_EDGE), Image.Resampling.LANCZOS)
                im = im.quantize(colors=LOGO_COLORS, method=Image.Quantize.FASTOCTREE)
                im.save(LOGO_OUT, "PNG", optimize=True)
            self.made += 1
        else:
            LOGO_OUT.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(LOGO_SRC, LOGO_OUT)   # ohne Pillow unveraendert uebernehmen
            self.made += 1

        self.new[rel_src] = stamp
        self.src_bytes += stat.st_size
        self.out_bytes += LOGO_OUT.stat().st_size
        print(f"  {'logo':<28} {1:>3} Datei")

    def cleanup(self):
        """Entfernt erzeugte Bilder, deren Original nicht mehr existiert."""
        if not WEB_ROOT.is_dir():
            return 0
        keep = {ROOT / v[2] for v in self.new.values()}
        removed = 0
        for f in WEB_ROOT.rglob("*"):
            if f.is_file() and f != MANIFEST and f not in keep:
                f.unlink()
                removed += 1
        for d in sorted((d for d in WEB_ROOT.rglob("*") if d.is_dir()), reverse=True):
            if not any(d.iterdir()):
                d.rmdir()
        return removed

    def save_manifest(self):
        WEB_ROOT.mkdir(parents=True, exist_ok=True)
        MANIFEST.write_text(
            json.dumps({"settings": SETTINGS, "files": self.new}, indent=1),
            encoding="utf-8",
        )


# ------------------------------------------------- Text fuer Suchmaschinen und KI

INDEX_HTML = ROOT / "index.html"
LLMS_TXT = ROOT / "llms.txt"
OG_IMAGE = ROOT / "images" / "og.jpg"
OG_SIZE = (1200, 630)


def replace_between(path, start, end, body):
    """Ersetzt in einer Datei den Text zwischen zwei Marken. Aendert nichts,
    wenn die Datei oder die Marken fehlen oder der Inhalt schon stimmt."""
    if not path.is_file():
        return False
    text = path.read_text(encoding="utf-8")
    a, b = text.find(start), text.find(end)
    if a < 0 or b < a:
        return False
    new = text[:a + len(start)] + body + text[b:]
    if new == text:
        return False
    path.write_text(new, encoding="utf-8")
    return True


def update_static(projects):
    """Projektliste als Text nachfuehren: Die Kacheln entstehen erst per
    JavaScript, viele Crawler (vor allem die von KI-Assistenten) fuehren aber
    keines aus und saehen sonst kein einziges Projekt."""
    esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    tabs = "\t" * 8
    items = "".join(f"{tabs}\t\t<li>{esc(p['title'])}</li>\n" for p in projects)
    html = (f"\n{tabs}<noscript>\n{tabs}\t<ul class=\"pj-liste\">\n{items}"
            f"{tabs}\t</ul>\n{tabs}</noscript>\n{tabs}")
    changed = []
    if replace_between(INDEX_HTML, "<!-- PROJEKTE:START -->", "<!-- PROJEKTE:END -->", html):
        changed.append(INDEX_HTML.name)

    md = "\n" + "".join(f"- {p['title']}\n" for p in projects)
    if replace_between(LLMS_TXT, "<!-- PROJEKTE:START -->", "<!-- PROJEKTE:END -->", md):
        changed.append(LLMS_TXT.name)
    return changed


def update_og_image(projects):
    """Vorschaubild fuer geteilte Links: erstes Titelbild, auf 1200 x 630 beschnitten."""
    if not HAVE_PIL or not projects:
        return False
    src = ROOT / projects[0]["images"][0]
    if not src.is_file():
        return False
    if OG_IMAGE.is_file() and OG_IMAGE.stat().st_mtime >= src.stat().st_mtime:
        return False
    with Image.open(src) as im:
        im = ImageOps.fit(im.convert("RGB"), OG_SIZE, Image.Resampling.LANCZOS)
        im.save(OG_IMAGE, "JPEG", quality=82, optimize=True, progressive=True)
    return True


def main():
    force = "--force" in sys.argv
    print(f"Lese {PROJEKTE_SRC.relative_to(ROOT)}/ ...")

    b = Builder(force)
    projects = b.projects()
    # Die Originale liegen nicht im Repository (.gitignore). Fehlen sie, etwa
    # nach einem frischen Klon, bleibt der bestehende Stand unangetastet -
    # sonst wuerden alle Web-Bilder als "veraltet" geloescht.
    if not projects:
        print("\nKeine Projektordner mit Originalfotos gefunden - nichts geaendert.")
        print("Die Seite nutzt weiter die vorhandenen Bilder in images/web/.")
        return
    b.team()
    b.logo()
    removed = b.cleanup()
    b.save_manifest()

    payload = json.dumps(projects, ensure_ascii=False, indent=2)
    OUTPUT.write_text(
        "// Automatisch erzeugt von update_projekte.py - NICHT von Hand bearbeiten.\n"
        "// Bilder in images/gallery/projekte/<Ordner>/ legen und start.command ausfuehren.\n"
        f"window.PROJEKTE = {payload};\n",
        encoding="utf-8",
    )

    static = update_static(projects)
    og = update_og_image(projects)

    saved = b.src_bytes - b.out_bytes
    pct = (saved / b.src_bytes * 100) if b.src_bytes else 0
    print()
    print(f"{len(projects)} Projekte -> {OUTPUT.relative_to(ROOT)}")
    print(f"Bilder: {b.made} neu erzeugt, {b.kept} unveraendert"
          + (f", {removed} veraltete geloescht" if removed else ""))
    print(f"Original {human(b.src_bytes)}  ->  Web {human(b.out_bytes)}   ({pct:.0f} % kleiner)")
    if static:
        print("Projektliste nachgefuehrt in: " + ", ".join(static))
    if og:
        print(f"Vorschaubild neu: {OG_IMAGE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
