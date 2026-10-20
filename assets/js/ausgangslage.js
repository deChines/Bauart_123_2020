/*
	"Wo stehen Sie?" - zeigt zur gewaehlten Ausgangslage den passenden Text und
	sorgt dafuer, dass die E-Mail-Links den passenden Betreff tragen.

	Einzige Quelle fuer den Betreff ist data-subject am jeweiligen Auswahl-Knopf.
	Die Texte stehen im HTML; hier wird nur umgeschaltet.
*/
(function () {
	'use strict';

	var panel = document.querySelector('.al-panel');
	if (!panel) return;

	var options = Array.prototype.slice.call(panel.querySelectorAll('.al-option')),
		results = Array.prototype.slice.call(panel.querySelectorAll('.al-result'));

	function mailto(address, subject) {
		return 'mailto:' + address + (subject ? '?subject=' + encodeURIComponent(subject) : '');
	}

	function addressOf(link) {
		return link.getAttribute('href').replace(/^mailto:/, '').split('?')[0];
	}

	// 1. Die Knoepfe in den Antworten: Betreff aus der zugehoerigen Option.
	//    Die hrefs im HTML bleiben als Rueckfall ohne JavaScript stehen.
	options.forEach(function (o) {
		var result = document.getElementById(o.getAttribute('data-for')),
			cta = result && result.querySelector('.al-cta');
		if (cta) cta.setAttribute('href', mailto(addressOf(cta), o.getAttribute('data-subject')));
	});

	// 2. Alle uebrigen Mail-Links der Seite (Karte vorne, Kontakt hinten).
	//    Sie bekommen erst einen Betreff, wenn der Besucher selbst eine Lage
	//    gewaehlt hat - die automatische Vorauswahl zaehlt nicht, sonst stuende
	//    bei jeder gewoehnlichen Anfrage "Idee ohne Grundstueck" im Betreff.
	var generalMail = Array.prototype.filter.call(
		document.querySelectorAll('a[href^="mailto:"]'),
		function (a) { return !a.classList.contains('al-cta'); }
	);

	function select(id, byVisitor) {
		options.forEach(function (o) {
			var on = o.getAttribute('data-for') === id;
			o.classList.toggle('is-active', on);
			o.setAttribute('aria-pressed', on ? 'true' : 'false');
			if (on && byVisitor) {
				generalMail.forEach(function (a) {
					a.setAttribute('href', mailto(addressOf(a), o.getAttribute('data-subject')));
				});
			}
		});
		results.forEach(function (r) {
			r.classList.toggle('is-active', r.id === id);
		});
	}

	options.forEach(function (o) {
		o.addEventListener('click', function () {
			select(o.getAttribute('data-for'), true);
		});
	});

	panel.classList.add('al-ready');

	// Erste Option ist vorgewaehlt: der markierte Eintrag mit Antwort daneben
	// zeigt, wie die Liste funktioniert - ohne erklaerenden Text.
	if (options.length) select(options[0].getAttribute('data-for'), false);
})();
