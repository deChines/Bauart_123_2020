#!/bin/bash
# Doppelklick: laedt die Webseite (Stand des letzten Commits) auf den Webserver.
# Nur geaenderte Dateien werden uebertragen. Einzelheiten in deploy.py.
cd "$(dirname "$0")" || exit 1

python3 deploy.py "$@"
status=$?
echo
read -r -p "Enter zum Schliessen..."
exit $status
