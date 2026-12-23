/*
	Bildschutz: erschwert das Speichern der Fotos.

	- kein Kontextmenue (Rechtsklick, langes Druecken) auf Projekt- und Teambildern
	- kein Herausziehen der Bilder auf den Schreibtisch oder in einen anderen Tab

	Ergaenzt durch die blob:-Adressen in projekte.js und die CSS-Regeln in
	projekte.css. Das haelt Gelegenheitskopierer ab; wer es darauf anlegt,
	findet die Dateien weiterhin im Netzwerk-Protokoll des Browsers.
*/
(function () {
	'use strict';

	var PROTECTED = '.pj-tile, .pj-lightbox, .team-photo, .buero-bild';

	function guard(event) {
		var t = event.target;
		if (t && t.closest && t.closest(PROTECTED)) event.preventDefault();
	}

	// Capture-Phase: main.js stoppt manche Ereignisse, bevor sie hier ankaemen.
	document.addEventListener('contextmenu', guard, true);
	document.addEventListener('dragstart', guard, true);
})();
