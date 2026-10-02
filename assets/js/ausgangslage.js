/*
	"Wo stehen Sie?" - zeigt zur gewaehlten Ausgangslage den passenden Text.
	Die Texte stehen im HTML; hier wird nur umgeschaltet.
*/
(function () {
	'use strict';

	var panel = document.querySelector('.al-panel');
	if (!panel) return;

	var options = Array.prototype.slice.call(panel.querySelectorAll('.al-option')),
		results = Array.prototype.slice.call(panel.querySelectorAll('.al-result'));

	// Die E-Mail-Adresse im Kontakt-Panel bekommt den Betreff der gewaehlten
	// Ausgangslage. So steht sie nur einmal auf der Seite, weiss aber trotzdem,
	// worum es geht.
	var kontaktMail = document.getElementById('kontakt-mail'),
		mailBase = kontaktMail ? kontaktMail.getAttribute('href').split('?')[0] : null;

	function select(id) {
		options.forEach(function (o) {
			var on = o.getAttribute('data-for') === id;
			o.classList.toggle('is-active', on);
			o.setAttribute('aria-pressed', on ? 'true' : 'false');
			if (on && kontaktMail && o.getAttribute('data-subject')) {
				kontaktMail.setAttribute('href',
					mailBase + '?subject=' + encodeURIComponent(o.getAttribute('data-subject')));
			}
		});
		results.forEach(function (r) {
			r.classList.toggle('is-active', r.id === id);
		});
	}

	options.forEach(function (o) {
		o.addEventListener('click', function () {
			select(o.getAttribute('data-for'));
		});
	});

	panel.classList.add('al-ready');

	// Erste Option ist vorgewaehlt: der markierte Eintrag mit Antwort daneben
	// zeigt, wie die Liste funktioniert - ohne erklaerenden Text.
	if (options.length) select(options[0].getAttribute('data-for'));
})();
