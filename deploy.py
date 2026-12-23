#!/usr/bin/env python3
"""
Laedt die Webseite per verschluesseltem FTP (FTPS) auf den Webserver.

Aufruf:  Doppelklick auf deploy.command   oder   python3 deploy.py
         python3 deploy.py --probe        zeigt nur, was sich aendern wuerde

Was passiert:
1. Aus dem letzten Commit (nicht aus ungespeicherten Aenderungen) werden
   nur die Dateien genommen, die die Webseite braucht (Liste WEB unten).
   Originalbilder, Git-Daten und Werkzeuge kommen nie auf den Server.
2. Hochgeladen wird nur, was sich seit dem letzten Mal geaendert hat.
   Welche Dateien schon oben sind, merkt sich .deploy-state.json.
3. Dateien, die dieses Skript frueher hochgeladen hat und die es nicht mehr
   gibt (z. B. ein entferntes Projektfoto), werden auf dem Server geloescht.
   Alles andere im Zielordner (kalender, weihnachtskarte, ...) bleibt
   unberuehrt.
4. Beim allerersten Mal wird eine fremde index.html (die alte
   "Coming soon"-Seite) nach alt/ verschoben statt ueberschrieben.

Zugangsdaten: Server, Benutzer und Zielordner stehen in .deploy.conf
(nicht im Repository). Das Passwort liegt im Schluesselbund des Macs; beim
ersten Start fragt das Skript danach.
"""

import ftplib
import hashlib
import io
import json
import os
import posixpath
import ssl
import subprocess
import sys
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# Fuer Tests lassen sich beide Dateien per Umgebungsvariable umlenken.
CONF = Path(os.environ.get("DEPLOY_CONF", ROOT / ".deploy.conf"))
STATE = Path(os.environ.get("DEPLOY_STATE", ROOT / ".deploy-state.json"))

# Was zur Webseite gehoert. Ordner werden samt Inhalt genommen.
WEB = [
    "index.html", "favicon.svg", "apple-touch-icon.png",
    "robots.txt", "sitemap.xml", "llms.txt",
    "assets/css/", "assets/js/", "assets/webfonts/",
    "images/web/", "images/og.jpg", "images/dotted.png", "images/overlay.png",
]
SKIP = {"images/web/.manifest.json"}

# Erkennungszeichen der eigenen Startseite (fuer Schritt 4)
OWN_MARK = b"bauart 123 AG \xe2\x80\x93 Architekturb\xc3\xbcro"


def fail(msg):
    print("\nFEHLER: " + msg)
    sys.exit(1)


def load_conf():
    if not CONF.exists():
        fail(f"{CONF.name} fehlt (Server, Benutzer, Zielordner).")
    conf = json.loads(CONF.read_text(encoding="utf-8"))
    for key in ("host", "user", "dir"):
        if not conf.get(key):
            fail(f"In {CONF.name} fehlt '{key}'.")
    return conf


def wanted(path):
    if path in SKIP:
        return False
    return any(path == w or (w.endswith("/") and path.startswith(w)) for w in WEB)


def committed_files():
    """Dateien der Webseite aus dem letzten Commit: {pfad: bytes}."""
    try:
        raw = subprocess.run(["git", "archive", "--format=tar", "HEAD"], cwd=ROOT,
                             check=True, capture_output=True).stdout
    except (OSError, subprocess.CalledProcessError) as e:
        fail(f"git archive ging nicht: {e}")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
        for m in tar.getmembers():
            if m.isfile() and wanted(m.name):
                files[m.name] = tar.extractfile(m).read()
    if "index.html" not in files:
        fail("index.html fehlt im letzten Commit.")
    return files


def dirty_note():
    out = subprocess.run(["git", "status", "--porcelain"], cwd=ROOT,
                         capture_output=True, text=True).stdout
    if out.strip():
        print("Hinweis: Es gibt Aenderungen, die noch nicht committet sind. "
              "Hochgeladen wird der Stand des letzten Commits.\n")


# ---------- Passwort im Schluesselbund ----------

def password(conf):
    find = ["security", "find-internet-password", "-s", conf["host"], "-a", conf["user"], "-w"]
    r = subprocess.run(find, capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.rstrip("\n")
    if not sys.stdin.isatty():
        fail("Noch kein Passwort im Schluesselbund. Einmal deploy.command per "
             "Doppelklick starten und das FTP-Passwort eingeben.")
    print(f"Das FTP-Passwort fuer {conf['user']} wird einmal abgefragt und dann "
          "im Schluesselbund gespeichert.\n(Beim Tippen erscheinen keine Zeichen.)")
    # -w als letzte Angabe: security fragt das Passwort selbst ab (zweimal).
    add = ["security", "add-internet-password", "-s", conf["host"], "-a", conf["user"],
           "-r", "ftps", "-l", "bauart123 Webseite (FTP)", "-U", "-w"]
    if subprocess.run(add).returncode != 0:
        fail("Passwort konnte nicht gespeichert werden.")
    r = subprocess.run(find, capture_output=True, text=True)
    if r.returncode != 0:
        fail("Passwort nicht im Schluesselbund gefunden.")
    return r.stdout.rstrip("\n")


def forget_password(conf):
    subprocess.run(["security", "delete-internet-password", "-s", conf["host"], "-a", conf["user"]],
                   capture_output=True)


# ---------- FTP ----------

def tls_context():
    """Zertifikat und Servername werden geprueft. Die Python-Installation von
    python.org bringt keine eigene Liste vertrauenswuerdiger Stellen mit;
    deshalb die von macOS nehmen (dieselbe, die curl verwendet)."""
    cafile = "/etc/ssl/cert.pem" if Path("/etc/ssl/cert.pem").exists() else None
    return ssl.create_default_context(cafile=cafile)


class ReusingFTP_TLS(ftplib.FTP_TLS):
    """Viele FTP-Server (ProFTPD) verlangen, dass die Datenverbindung die
    TLS-Sitzung der Steuerverbindung weiterverwendet. ftplib tut das nicht
    von sich aus; ohne das bricht das Hochladen mit 425/522 ab."""

    def ntransfercmd(self, cmd, rest=None):
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        if self._prot_p:
            conn = self.context.wrap_socket(conn, server_hostname=self.host,
                                            session=self.sock.session)
        return conn, size


def connect(conf, pw):
    if conf.get("plain_ftp_for_local_test"):
        ftp = ftplib.FTP()
        ftp.connect(conf["host"], int(conf.get("port", 21)), timeout=30)
        ftp.login(conf["user"], pw)
    else:
        ctx = tls_context()
        ftp = ReusingFTP_TLS(context=ctx)
        ftp.connect(conf["host"], int(conf.get("port", 21)), timeout=30)
        try:
            ftp.login(conf["user"], pw)
        except ftplib.error_perm as e:
            if str(e).startswith("530"):
                forget_password(conf)
                fail("Anmeldung abgelehnt. Das gespeicherte Passwort wurde geloescht; "
                     "beim naechsten Start wird es neu abgefragt.")
            raise
        ftp.prot_p()                          # auch die Dateien verschluesselt uebertragen
    ftp.encoding = "utf-8"
    ftp.voidcmd("TYPE I")   # Binaermodus: Bilder und Schriften unveraendert uebertragen
    return ftp


def ensure_dirs(ftp, base, rel_dir, known):
    parts = [p for p in rel_dir.split("/") if p]
    cur = base
    for p in parts:
        cur = posixpath.join(cur, p)
        if cur in known:
            continue
        try:
            ftp.mkd(cur)
        except ftplib.error_perm:
            pass   # gibt es schon
        known.add(cur)


def exists(ftp, path):
    """Ueber die Liste des Ordners statt ueber SIZE: manche Server
    beantworten SIZE nicht, dann wuerde eine Datei faelschlich fehlen."""
    parent, name = posixpath.split(path)
    try:
        names = ftp.nlst(parent)
    except ftplib.error_perm:
        return False
    return any(posixpath.basename(n.rstrip("/")) == name for n in names)


def read_remote(ftp, path):
    buf = io.BytesIO()
    ftp.retrbinary("RETR " + path, buf.write)
    return buf.getvalue()


def check_live(conf, files):
    url = conf.get("url")
    if not url:
        return
    try:
        # Der Server sperrt Abrufe mit der Kennung "Python-urllib" (403),
        # deshalb wie ein Browser anfragen.
        req = urllib.request.Request(url, headers={
            "Cache-Control": "no-cache",
            "User-Agent": "Mozilla/5.0 (Macintosh) bauart123-deploy"})
        body = urllib.request.urlopen(req, timeout=20, context=tls_context()).read()
    except Exception as e:   # noqa: BLE001 - nur eine Kontrolle
        print(f"Kontrolle: {url} nicht erreichbar ({e}).")
        return
    if body == files["index.html"]:
        print(f"Kontrolle: {url} zeigt die neue Seite.")
    else:
        print(f"Kontrolle: {url} zeigt noch eine andere Fassung "
              "(Zwischenspeicher des Servers? In ein paar Minuten nochmals schauen).")


def main():
    probe = "--probe" in sys.argv
    conf = load_conf()
    base = conf["dir"].rstrip("/") or "/"

    print("Webseite hochladen")
    print("==================\n")
    dirty_note()
    files = committed_files()
    hashes = {p: hashlib.sha1(b).hexdigest() for p, b in files.items()}

    state = {}
    if STATE.exists():
        state = json.loads(STATE.read_text(encoding="utf-8")).get(f"{conf['host']}:{base}", {})

    changed = sorted(p for p in files if state.get(p) != hashes[p])
    removed = sorted(p for p in state if p not in files)
    # index.html zuletzt: erst wenn alles andere oben ist, zeigt die Seite neu.
    changed.sort(key=lambda p: p == "index.html")

    size = sum(len(files[p]) for p in changed)
    print(f"{len(files)} Dateien gehoeren zur Webseite.")
    print(f"Neu oder geaendert: {len(changed)} ({size / 1e6:.1f} MB), zu loeschen: {len(removed)}.")
    if probe:
        for p in changed:
            print("  hoch:   " + p)
        for p in removed:
            print("  loeschen: " + p)
        return
    if not changed and not removed:
        print("\nAlles ist schon aktuell.")
        check_live(conf, files)
        return

    ftp = connect(conf, password(conf))
    print(f"Verbunden mit {conf['host']}, Zielordner {base}\n")
    known = set()

    # Schritt 4: fremde Startseite beim ersten Mal sichern
    if not state:
        idx = posixpath.join(base, "index.html")
        if exists(ftp, idx) and OWN_MARK not in read_remote(ftp, idx):
            ensure_dirs(ftp, base, "alt", known)
            target = posixpath.join(base, "alt", "index-alt.html")
            n = 2
            while exists(ftp, target):
                target = posixpath.join(base, "alt", f"index-alt-{n}.html")
                n += 1
            ftp.rename(idx, target)
            print(f"Alte Startseite gesichert: {target}")

    full = {}
    if STATE.exists():
        full = json.loads(STATE.read_text(encoding="utf-8"))
    key = f"{conf['host']}:{base}"
    done = dict(state)

    def save():
        full[key] = done
        STATE.write_text(json.dumps(full, indent=1, ensure_ascii=False, sort_keys=True), encoding="utf-8")

    try:
        for i, p in enumerate(changed, 1):
            ensure_dirs(ftp, base, posixpath.dirname(p), known)
            ftp.storbinary("STOR " + posixpath.join(base, p), io.BytesIO(files[p]))
            done[p] = hashes[p]
            print(f"  [{i}/{len(changed)}] {p}")
            if i % 20 == 0:
                save()   # bei einem Abbruch muss nicht alles nochmals hoch
        for p in removed:
            try:
                ftp.delete(posixpath.join(base, p))
                print(f"  geloescht: {p}")
            except ftplib.error_perm:
                pass   # war schon weg
            done.pop(p, None)
    finally:
        save()
        try:
            ftp.quit()
        except ftplib.all_errors:
            pass

    print(f"\nFertig: {len(changed)} hochgeladen, {len(removed)} geloescht.")
    check_live(conf, files)


if __name__ == "__main__":
    try:
        main()
    except ftplib.all_errors as e:
        fail(f"Verbindung oder Uebertragung: {e}")
