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

	Auf dem Handy (unter 737px) gibt es dieselbe Karte, aber kein Aufklappen:
	die Abschnitte stehen dort untereinander. Die Karte liegt zuerst klein und
	mittig auf dem Untergrund und zoomt dann heran, bis sie die Breite füllt;
	der Rest der Seite blendet darunter ein.

	Bei "Bewegung reduzieren" wird das Intro übersprungen.
*/
(function () {
	'use strict';

	var HOLD_AFTER_SETTLE = 900; // ms, die die Karte ruhig steht, bevor sich die Broschüre von allein öffnet

	var body = document.body,
		wrapper = document.getElementById('wrapper');

	if (!wrapper) return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

	// Desktop: Broschüre klappt auf. Handy: Karte zoomt heran.
	var wide = window.matchMedia('(min-width: 737px)').matches,
		root = document.documentElement;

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

	// Handy: Schnittmarken als eigenes Element, weil die Karte Ueberstehendes
	// abschneidet und beim Zoomen skaliert wird.
	var marks = null;
	if (!wide) {
		marks = document.createElement('div');
		marks.className = 'intro-marks';
		marks.setAttribute('aria-hidden', 'true');
		body.appendChild(marks);
	}

	function pageTop(el) {
		var y = 0;
		for (; el; el = el.offsetParent) y += el.offsetTop;
		return y;
	}

	// Desktop: Karte horizontal in die Fenstermitte schieben.
	// Handy: Massstab und Lage berechnen, in denen die Karte klein und mittig
	// im Fenster liegt (--m-scale, --m-ty), dazu den Rahmen der Schnittmarken.
	function updateShift() {
		if (wide) {
			var shift = (window.innerWidth - card.offsetWidth) / 2 - wrapper.offsetLeft;
			root.style.setProperty('--card-shift', Math.round(shift) + 'px');
			return;
		}

		var vw = window.innerWidth,
			vh = window.innerHeight,
			w = card.offsetWidth,
			h = card.offsetHeight,
			scale = Math.min(0.6, (vh * 0.72) / h),      // hoechstens 72 % der Fensterhoehe
			top = Math.max(20, (vh - h * scale) / 2),   // Oberkante der kleinen Karte im Fenster
			MARK = 26;                                    // Abstand + Laenge der Marken, siehe intro.css

		root.style.setProperty('--m-scale', scale.toFixed(4));
		root.style.setProperty('--m-ty', Math.round(top - pageTop(card)) + 'px');

		marks.style.left = Math.round((vw - w * scale) / 2 - MARK) + 'px';
		marks.style.top = Math.round(top - MARK) + 'px';
		marks.style.width = Math.round(w * scale + 2 * MARK) + 'px';
		marks.style.height = Math.round(h * scale + 2 * MARK) + 'px';
	}

	if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
	window.scrollTo(0, 0);
	updateShift();
	body.classList.add('is-card');
	window.addEventListener('resize', updateShift);

	var state = 'card',
		readyAt = Infinity,   // Zeitpunkt, ab dem die Karte "gelandet" ist
		openTimer = null,
		scrollAfterOpen = null;   // Link, der nach dem Oeffnen noch ausgeloest wird (Handy)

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

		// Handy: Die Einblend-Animation der Karte haelt ihren Endzustand fest
		// (fill: both). Solange sie am Element haengt, startet der Browser
		// keinen Uebergang fuer transform - die Karte spraenge auf volle
		// Groesse. Deshalb zuerst die Animation abschalten (gleiche Lage,
		// jetzt aus der ruhenden Regel), Stil neu berechnen lassen, dann oeffnen.
		if (!wide) {
			body.classList.add('is-settled');
			void card.offsetWidth;
		}

		body.classList.remove('is-card');
		body.classList.add('is-unfolding');

		// Desktop: "Ueber uns" 0.1s + 0.7s, danach Wrapper 0.8s + 0.9s.
		// Handy: Zoom 0.9s, der Rest blendet bis 1.05s ein. (siehe intro.css)
		var total = wide ? 1800 : 1150;
		setTimeout(function () {
			state = 'open';
			body.classList.remove('is-unfolding', 'is-settled');
			body.classList.add('is-open');
			removeBlockers();
			if (scrollAfterOpen) scrollAfterOpen.click();
		}, total);
	}

	// Solange die Karte steht (und während des Aufklappens) darf main.js die
	// Seite nicht scrollen oder ziehen. Jede Interaktion öffnet die Broschüre.
	var scrollKeys = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1, ' ': 1 };

	function onWheel(e) { e.preventDefault(); e.stopPropagation(); open(); }
	function onTouchMove(e) { e.preventDefault(); e.stopPropagation(); open(); }
	// Die Leiste mit den Varianten (varianten.js) bleibt bedienbar, ohne dass
	// die Broschuere aufklappt: so laesst sich die Karte auf jedem Untergrund ansehen.
	function isTool(e) { return !!(e.target && e.target.closest && e.target.closest('.varianten')); }

	function onKey(e) {
		if (isTool(e)) return;
		if (scrollKeys[e.key]) e.preventDefault();
		e.stopPropagation();
		open();
	}
	function onPointer(e) {
		if (isTool(e)) return;
		// Kein preventDefault: Links (z.B. mailto) sollen weiter funktionieren.
		e.stopPropagation();
		if (state === 'card') open();
	}
	function onClick(e) {
		if (isTool(e)) return;
		var a = e.target.closest && e.target.closest('a[href^="#"]');
		if (a) {
			e.preventDefault(); // "Next"-Pfeil: erst aufklappen, nicht sofort scrollen
			// Handy: der Pfeil zeigt nach unten. Nach dem Heranzoomen deshalb
			// weiter zum Ziel scrollen (main.js). Am Desktop legt das Aufklappen
			// "Ueber uns" schon neben die Karte, dort reicht das.
			if (!wide) scrollAfterOpen = a;
		}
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
