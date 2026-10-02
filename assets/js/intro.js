/*
	Intro: Visitenkarte -> Broschüre  (Styles: assets/css/intro.css)

	Ablauf
	1. Beim Laden steht nur die erste Panel (Logo + Adresse) mittig im Fenster,
	   wie eine Visitenkarte, die einem übergeben wird. Alle anderen Panels sind
	   nach hinten weggeklappt.
	2. Nach kurzer Zeit - oder sobald der Besucher scrollt, klickt, tippt oder
	   eine Taste drückt - rutscht die Karte nach links und die restlichen
	   Panels klappen nacheinander wie Broschüren-Seiten auf.
	3. Danach verhält sich die Seite wie gewohnt (horizontales Scrollen).

	Auf kleinen Bildschirmen und bei "Bewegung reduzieren" wird das Intro
	übersprungen.
*/
(function () {
	'use strict';

	var HOLD_AFTER_SETTLE = 900; // ms, die die Karte ruhig steht, bevor sich die Broschüre von allein öffnet

	var body = document.body,
		wrapper = document.getElementById('wrapper');

	if (!wrapper) return;
	if (!window.matchMedia('(min-width: 737px)').matches) return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

	var panels = Array.prototype.filter.call(wrapper.children, function (el) {
		return el.classList.contains('panel');
	});
	if (panels.length < 2) return;

	// Nur das erste Panel nach der Karte klappt auf ("Ueber uns"). Alle weiteren
	// werden nicht animiert; sie erscheinen ohne Uebergang, sobald es losgeht.
	var card = panels[0],
		leaves = panels.slice(1, 2),
		rest = panels.slice(2);

	card.classList.add('intro-card');
	leaves.forEach(function (leaf) { leaf.classList.add('intro-leaf'); });
	rest.forEach(function (panel) { panel.classList.add('intro-rest'); });

	// Karte horizontal in die Fenstermitte schieben.
	function updateShift() {
		var shift = (window.innerWidth - card.offsetWidth) / 2 - wrapper.offsetLeft;
		document.documentElement.style.setProperty('--card-shift', Math.round(shift) + 'px');
	}

	if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
	window.scrollTo(0, 0);
	updateShift();
	body.classList.add('is-card');
	window.addEventListener('resize', updateShift);

	var state = 'card',
		readyAt = Infinity,   // Zeitpunkt, ab dem die Karte "gelandet" ist
		openTimer = null;

	// Die Einblend-Animation der Karte startet, sobald "is-preload" vom Body
	// verschwindet. main.js macht das erst nach window.load, also erst wenn auch
	// alle grossen Projektfotos geladen sind. Deshalb entfernen wir die Klasse
	// selbst, sobald Logo und Schriften da sind. Vorher (und während der
	// Animation) wird ein Öffnen-Wunsch nur vorgemerkt, damit nichts springt.
	var CARD_SETTLE = 1000;
	new MutationObserver(function () {
		if (readyAt === Infinity && !body.classList.contains('is-preload')) {
			readyAt = Date.now() + CARD_SETTLE;
			if (openTimer === 'wanted') scheduleOpen();
			else setTimeout(open, CARD_SETTLE + HOLD_AFTER_SETTLE);
		}
	}).observe(body, { attributes: true, attributeFilter: ['class'] });

	function cardAssetsReady() {
		var logo = card.querySelector('img'),
			logoReady = (!logo || logo.complete) ? Promise.resolve() : new Promise(function (resolve) {
				logo.addEventListener('load', resolve);
				logo.addEventListener('error', resolve);
			}),
			fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
		return Promise.all([logoReady, fontsReady]);
	}

	cardAssetsReady().then(function () {
		setTimeout(function () { body.classList.remove('is-preload'); }, 60);
	});

	function scheduleOpen() {
		openTimer = setTimeout(open, Math.max(0, readyAt - Date.now()));
	}

	function open() {
		if (state !== 'card') return;
		if (Date.now() < readyAt) {
			if (openTimer === null) openTimer = 'wanted';
			if (readyAt !== Infinity && openTimer === 'wanted') scheduleOpen();
			return;
		}
		state = 'unfolding';

		window.removeEventListener('resize', updateShift);
		body.classList.remove('is-card');
		body.classList.add('is-unfolding');

		var total = 1800; // "Ueber uns" 0.1s + 0.7s, danach Wrapper 0.8s + 0.9s (siehe intro.css)
		setTimeout(function () {
			state = 'open';
			body.classList.remove('is-unfolding');
			body.classList.add('is-open');
			removeBlockers();
		}, total);
	}

	// Solange die Karte steht (und während des Aufklappens) darf main.js die
	// Seite nicht scrollen oder ziehen. Jede Interaktion öffnet die Broschüre.
	var scrollKeys = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1, ' ': 1 };

	function onWheel(e) { e.preventDefault(); e.stopPropagation(); open(); }
	function onTouchMove(e) { e.preventDefault(); e.stopPropagation(); open(); }
	function onKey(e) {
		if (scrollKeys[e.key]) e.preventDefault();
		e.stopPropagation();
		open();
	}
	function onPointer(e) {
		// Kein preventDefault: Links (z.B. mailto) sollen weiter funktionieren.
		e.stopPropagation();
		if (state === 'card') open();
	}
	function onClick(e) {
		var a = e.target.closest && e.target.closest('a[href^="#"]');
		if (a) e.preventDefault(); // "Next"-Pfeil: nicht scrollen, nur aufklappen
		e.stopPropagation();
		open();
	}

	var blockers = [
		['wheel', onWheel, { passive: false, capture: true }],
		['touchmove', onTouchMove, { passive: false, capture: true }],
		['keydown', onKey, { capture: true }],
		['mousedown', onPointer, { capture: true }],
		['touchstart', onPointer, { passive: true, capture: true }],
		['click', onClick, { capture: true }]
	];

	blockers.forEach(function (b) { document.addEventListener(b[0], b[1], b[2]); });

	function removeBlockers() {
		blockers.forEach(function (b) { document.removeEventListener(b[0], b[1], b[2]); });
	}

})();
