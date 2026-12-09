/*
	Untergrund: das Planraster laeuft beim seitwaerts Scrollen langsam mit
	(ein Fuenftel der Broschuerenbewegung). Gemessen an der Position des
	Wrappers, damit es unabhaengig davon funktioniert, welches Element scrollt,
	und auch das Wegrutschen der Visitenkarte mitnimmt. Siehe untergrund.css.
*/
(function () {
	'use strict';

	var RATE = 0.2;
	var wrapper = document.getElementById('wrapper');
	if (!wrapper) return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

	var root = document.documentElement,
		card = wrapper.querySelector('.panel'),
		wide = window.matchMedia('(min-width: 737px)'),
		last = null,
		ticking = false;

	function update() {
		ticking = false;
		if (card) root.style.setProperty('--card-w', card.offsetWidth + 'px');
		var x = wide.matches ? wrapper.getBoundingClientRect().left * RATE : 0;
		x = Math.round(x * 10) / 10;
		if (x === last) return;
		last = x;
		root.style.setProperty('--bg-x', x + 'px');
	}

	function request() {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(update);
	}

	window.addEventListener('scroll', request, { passive: true });
	window.addEventListener('wheel', request, { capture: true, passive: true });
	window.addEventListener('resize', request);

	// Waehrend die Karte nach links rutscht (CSS-Transition) gibt es keine
	// Scroll-Ereignisse; die Bewegung deshalb kurz Bild fuer Bild mitlesen.
	// Laeuft, bis intro.js "is-open" gesetzt hat (hoechstens 15 s).
	var body = document.body,
		stopAt = performance.now() + 15000;
	(function follow() {
		update();
		if (body.classList.contains('is-open')) stopAt = Math.min(stopAt, performance.now() + 300);
		if (performance.now() < stopAt) requestAnimationFrame(follow);
	})();
})();
