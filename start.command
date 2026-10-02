#!/bin/bash
# Doppelklick: liest die Projekt-Ordner neu ein und öffnet die Seite im Browser.
cd "$(dirname "$0")" || exit 1

python3 update_projekte.py || { echo "Fehler beim Einlesen der Projekte."; read -r -p "Enter zum Schliessen..."; exit 1; }

open index.html
