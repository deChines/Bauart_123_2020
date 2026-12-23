/*
	Varianten zur Ansicht: eine kleine Leiste unten rechts, mit der sich drei
	Untergruende und drei Schattenstaerken der Broschuere durchschalten lassen.
	Aussehen der Varianten: assets/css/varianten.css.

	Sichtbar ist die Leiste nur in der Vorschau (github.io, lokal). Auf jeder
	anderen Adresse erscheint sie erst mit "?varianten" in der Adresszeile
	(und bleibt dann, bis "?varianten=0" aufgerufen wird). Ohne Leiste gilt
	immer der normale Stand.

	Die Wahl wird im Browser gemerkt, damit sie ein Neuladen uebersteht - so
	laesst sich auch die Visitenkarte auf jedem Untergrund ansehen.

	Dieses Skript steht im <head>, damit die Klassen gesetzt sind, bevor die
	Seite zum ersten Mal gezeichnet wird.
*/
(function () {
	'use strict';

	var root = document.documentElement;

	var GROUPS = [
		{ key: 'bg', title: 'Hintergrund', options: [
			{ cls: '',           label: 'Hell' },
			{ cls: 'bg-muster',  label: 'Muster' },
			{ cls: 'bg-dunkel',  label: 'Dunkel' }
		] },
		{ key: 'schatten', title: 'Schatten', options: [
			{ cls: '',           label: 'Normal' },
			{ cls: 'schatten-2', label: 'Stärker' },
			{ cls: 'schatten-3', label: 'Am stärksten' }
		] }
	];

	// Speicher kann fehlen oder gesperrt sein (privates Fenster): dann gilt
	// die Wahl nur bis zum Neuladen.
	function read(name) {
		try { return window.localStorage.getItem('bauart-' + name); } catch (e) { return null; }
	}
	function write(name, value) {
		try {
			if (value === null) window.localStorage.removeItem('bauart-' + name);
			else window.localStorage.setItem('bauart-' + name, value);
		} catch (e) {}
	}

	// ---------- Darf die Leiste erscheinen? ----------
	var host = window.location.hostname,
		preview = /(^|\.)github\.io$/.test(host) || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:',
		param = /[?&]varianten(?:=([^&]*))?(?:&|$)/.exec(window.location.search);

	if (param) write('varianten', param[1] === '0' ? null : '1');

	var enabled = param ? param[1] !== '0' : (preview || read('varianten') === '1');
	if (!enabled) return;

	// ---------- Zustand ----------
	var state = {};
	GROUPS.forEach(function (g) {
		var i = parseInt(read(g.key), 10);
		state[g.key] = (i >= 0 && i < g.options.length) ? i : 0;
	});

	function apply() {
		GROUPS.forEach(function (g) {
			g.options.forEach(function (o, i) {
				if (o.cls) root.classList.toggle(o.cls, i === state[g.key]);
			});
		});
	}

	apply();

	// ---------- Leiste ----------
	var CSS = [
		':host { all: initial; }',
		'.bar { display: flex; gap: 1px; padding: 0; border-radius: 6px; overflow: hidden;',
		'  background: #dddcd9; box-shadow: 0 0 0 1px rgba(46,43,55,0.14), 0 6px 18px rgba(46,43,55,0.22);',
		'  font: 13px/1.2 "daxlight", "Helvetica Neue", Arial, sans-serif; }',
		'button { all: unset; box-sizing: border-box; display: grid; grid-template-columns: auto auto; column-gap: 10px; row-gap: 5px;',
		'  align-items: baseline; justify-content: space-between; width: 152px; min-height: 44px; padding: 8px 14px; background: #fff; color: #2e2b37; cursor: pointer;',
		'  -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; transition: background-color 0.15s ease; }',
		'button:hover { background: #faf8f5; }',
		'button:active { background: #fff4e8; }',
		'button[data-key="schatten"] { width: 176px; }',   // Platz fuer "Am staerksten", damit die Leiste nicht springt
		'button:focus-visible { outline: 2px solid #ff850d; outline-offset: -2px; }',
		'.t { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #6f6c75; }',
		'.v { font-family: "daxbold", "Helvetica Neue", Arial, sans-serif; text-align: right; white-space: nowrap; }',
		'.dots { grid-column: 1 / -1; display: flex; gap: 4px; }',
		'.dots i { flex: 1; height: 2px; background: #dddcd9; transition: background-color 0.2s ease; }',
		'.dots i.on { background: #ff850d; }',
		'@media (max-width: 736px) {',
		'  button { width: 140px; padding: 7px 12px; }',
		'  button[data-key="schatten"] { display: none; }',   // die Broschuere hat auf dem Handy keinen Schatten
		'}',
		'@media (prefers-reduced-motion: reduce) { button, .dots i { transition: none; } }'
	].join('\n');

	function build() {
		var box = document.createElement('div');
		box.className = 'varianten';

		var shadow = box.attachShadow ? box.attachShadow({ mode: 'open' }) : box,
			style = document.createElement('style'),
			bar = document.createElement('div');

		style.textContent = CSS;
		bar.className = 'bar';
		bar.setAttribute('role', 'group');
		bar.setAttribute('aria-label', 'Varianten zur Ansicht');

		GROUPS.forEach(function (g) {
			var btn = document.createElement('button'),
				title = document.createElement('span'),
				value = document.createElement('span'),
				dots = document.createElement('span');

			btn.type = 'button';
			btn.setAttribute('data-key', g.key);
			title.className = 't';
			title.textContent = g.title;
			value.className = 'v';
			dots.className = 'dots';
			dots.setAttribute('aria-hidden', 'true');
			g.options.forEach(function () { dots.appendChild(document.createElement('i')); });

			function show() {
				var i = state[g.key];
				value.textContent = g.options[i].label;
				btn.setAttribute('aria-label', g.title + ': ' + g.options[i].label + ' (' + (i + 1) + ' von ' + g.options.length + '). Klicken für die nächste Variante.');
				for (var n = 0; n < dots.children.length; n++) dots.children[n].className = n === i ? 'on' : '';
			}

			btn.addEventListener('click', function () {
				state[g.key] = (state[g.key] + 1) % g.options.length;
				write(g.key, String(state[g.key]));
				apply();
				show();
			});

			show();
			btn.appendChild(title);
			btn.appendChild(value);
			btn.appendChild(dots);
			bar.appendChild(btn);
		});

		shadow.appendChild(style);
		shadow.appendChild(bar);

		// Tasten und Mausklicks auf der Leiste gehoeren nur ihr: sonst wuerde
		// main.js damit scrollen oder ziehen.
		['keydown', 'mousedown', 'touchstart', 'wheel'].forEach(function (type) {
			box.addEventListener(type, function (e) { e.stopPropagation(); }, { passive: true });
		});

		document.body.appendChild(box);
	}

	if (document.body) build();
	else document.addEventListener('DOMContentLoaded', build);
})();
