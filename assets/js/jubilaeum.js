/*
	Jubilaeum: Mirror Cube im Siegel auf der Visitenkarte (Styles: jubilaeum.css)

	Ein Mirror Cube ist ein 3x3x3-Drehwuerfel, dessen Schnitte nicht mittig
	sitzen: alle 27 Steine sind verschieden gross, alle Flaechen silbern.
	Geloest ist er ein Wuerfel; sobald eine Ebene gedreht wird, ragen Steine
	heraus und die Form wird unregelmaessig.

	Hier nachgebaut aus 27 Quadern (je 6 Flaechen, CSS-3D). Ablauf in Schleife:
	einige zufaellige Drehungen (jedes Mal eine andere Form), kurze Pause,
	dieselben Drehungen rueckwaerts bis zum Wuerfel, Pause.

	Die Animation laeuft nur, solange das Siegel sichtbar ist, und steht bei
	"Bewegung reduzieren" still (geloester Wuerfel).
*/
(function () {
	'use strict';

	var host = document.querySelector('.jubi-cube');
	if (!host) return;

	var START_SCRAMBLED = 0,   // nur zum Testen: so viele Drehungen sofort anwenden
		MOVE_MS = 520,         // Dauer einer Vierteldrehung
		GAP_MS = 110,          // Pause zwischen zwei Drehungen
		HOLD_MIXED_MS = 1500,  // die unregelmaessige Form stehen lassen
		HOLD_SOLVED_MS = 2600, // den fertigen Wuerfel stehen lassen
		TURN_DEG_PER_S = 20,   // Drehung des ganzen Wuerfels
		TILT = -24;            // Neigung zum Betrachter, Grad

	// Dicke der drei Ebenen je Achse, Anteil der Kantenlaenge (Summe 1).
	// Ungleich, und je Achse anders - das macht den Mirror Cube aus.
	var LAYERS = [
		[0.24, 0.33, 0.43],   // x
		[0.21, 0.33, 0.46],   // y
		[0.29, 0.33, 0.38]    // z
	];

	// Grenzen je Achse, gemessen vom Kern (Mitte des mittleren Steins): um
	// diesen Punkt drehen alle Ebenen.
	var B = LAYERS.map(function (l) {
		return [-(l[1] / 2 + l[0]), -l[1] / 2, l[1] / 2, l[1] / 2 + l[2]];
	});

	/* ---------- kleine Matrizenrechnung (3x3, Spaltenvektoren, wie CSS) ---------- */

	function rot(axis, a) {
		var c = Math.cos(a), s = Math.sin(a);
		if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
		if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
		return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
	}

	function mul(A, M) {
		var R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
		for (var i = 0; i < 3; i++)
			for (var j = 0; j < 3; j++)
				R[i][j] = A[i][0] * M[0][j] + A[i][1] * M[1][j] + A[i][2] * M[2][j];
		return R;
	}

	function apply(A, v) {
		return [
			A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
			A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
			A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2]
		];
	}

	function rounded(A) {
		return A.map(function (r) { return r.map(Math.round); });
	}

	function css(A) {
		return 'matrix3d(' +
			A[0][0] + ',' + A[1][0] + ',' + A[2][0] + ',0,' +
			A[0][1] + ',' + A[1][1] + ',' + A[2][1] + ',0,' +
			A[0][2] + ',' + A[1][2] + ',' + A[2][2] + ',0,0,0,0,1)';
	}

	var I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

	// Die sechs Richtungen: +x -x +y -y +z -z (y zeigt in CSS nach unten).
	var DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

	function dirIndex(v) {
		for (var d = 0; d < 6; d++)
			if (Math.round(v[0]) === DIRS[d][0] && Math.round(v[1]) === DIRS[d][1] && Math.round(v[2]) === DIRS[d][2]) return d;
		return 0;
	}

	/* ---------- Aufbau ---------- */

	var core = document.createElement('div');
	core.className = 'jubi-core';
	// Der Kern sitzt nicht in der Wuerfelmitte; so verschieben, dass sich der
	// geloeste Wuerfel um seine eigene Mitte dreht.
	core.style.transform = 'translate3d(' +
		(-(B[0][0] + B[0][3]) / 2) + 'em,' +
		(-(B[1][0] + B[1][3]) / 2) + 'em,' +
		(-(B[2][0] + B[2][3]) / 2) + 'em)';

	function face(w, h, transform, home, sticker) {
		var el = document.createElement('i');
		el.style.width = w + 'em';
		el.style.height = h + 'em';
		el.style.transform = transform;
		if (!sticker) el.className = 'in';   // Innenseite: dunkler Kunststoff
		return { el: el, home: home, dir: -1 };
	}

	var cubies = [];
	for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) for (var k = 0; k < 3; k++) {
		var x0 = B[0][i], x1 = B[0][i + 1],
			y0 = B[1][j], y1 = B[1][j + 1],
			z0 = B[2][k], z1 = B[2][k + 1],
			dx = x1 - x0, dy = y1 - y0, dz = z1 - z0,
			t = function (x, y, z) { return 'translate3d(' + x + 'em,' + y + 'em,' + z + 'em)'; };

		var el = document.createElement('div');
		el.className = 'jubi-stein';
		var faces = [
			face(dz, dy, t(x1, y0, z1) + ' rotateY(90deg)', 0, i === 2),
			face(dz, dy, t(x0, y0, z0) + ' rotateY(-90deg)', 1, i === 0),
			face(dx, dz, t(x0, y1, z1) + ' rotateX(-90deg)', 2, j === 2),
			face(dx, dz, t(x0, y0, z0) + ' rotateX(90deg)', 3, j === 0),
			face(dx, dy, t(x0, y0, z1), 4, k === 2),
			face(dx, dy, t(x1, y0, z0) + ' rotateY(180deg)', 5, k === 0)
		];
		faces.forEach(function (f) { el.appendChild(f.el); });
		core.appendChild(el);
		cubies.push({ el: el, faces: faces, pos: [i - 1, j - 1, k - 1], R: I3 });
	}
	host.appendChild(core);

	// Jede Flaeche merkt sich, wohin sie gerade zeigt (Klasse d0..d5). Die
	// Helligkeit je Richtung kommt als CSS-Variable, siehe light().
	function orient(c) {
		c.el.style.transform = css(c.R);
		c.faces.forEach(function (f) {
			var d = dirIndex(apply(c.R, DIRS[f.home]));
			if (d === f.dir) return;
			if (f.dir >= 0) f.el.classList.remove('d' + f.dir);
			f.el.classList.add('d' + d);
			f.dir = d;
		});
	}

	function inLayer(m) {
		return cubies.filter(function (c) { return c.pos[m.axis] === m.layer; });
	}

	function finish(m, list) {
		var R90 = rounded(rot(m.axis, m.dir * Math.PI / 2));
		list.forEach(function (c) {
			c.R = rounded(mul(R90, c.R));
			c.pos = apply(R90, c.pos).map(Math.round);
			c.el.classList.remove('mv');
			orient(c);
		});
	}

	/* ---------- Licht ---------- */

	var LIGHT = (function (v) {
		var n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
		return [v[0] / n, v[1] / n, v[2] / n];
	})([-0.45, -0.8, 0.55]);   // von links oben vorne

	// Helligkeit (0..100) fuer die sechs Richtungen, einmal fuer ruhende Steine
	// (--l0..5) und einmal fuer die Ebene, die sich gerade dreht (--m0..5).
	function light(T, prefix) {
		for (var d = 0; d < 6; d++) {
			var n = apply(T, DIRS[d]),
				dot = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
			host.style.setProperty(prefix + d, (50 + 47 * dot).toFixed(1));
		}
	}

	/* ---------- Ablauf ---------- */

	var angle = 35,      // Drehung des ganzen Wuerfels, Grad
		queue = [],      // anstehende Schritte
		step = null,     // laufender Schritt
		elapsed = 0;

	function randomMoves(n) {
		var out = [], last = null;
		while (out.length < n) {
			var m = {
				axis: Math.floor(Math.random() * 3),
				layer: Math.random() < 0.5 ? -1 : 1,
				dir: Math.random() < 0.5 ? -1 : 1
			};
			// nicht zweimal dieselbe Ebene hintereinander (waere nur hin und zurueck)
			if (last && last.axis === m.axis && last.layer === m.layer) continue;
			out.push(m);
			last = m;
		}
		return out;
	}

	function plan() {
		var moves = randomMoves(4 + Math.floor(Math.random() * 3));
		moves.forEach(function (m) { queue.push({ move: m }); });
		queue.push({ wait: HOLD_MIXED_MS });
		moves.slice().reverse().forEach(function (m) {
			queue.push({ move: { axis: m.axis, layer: m.layer, dir: -m.dir } });
		});
		queue.push({ wait: HOLD_SOLVED_MS });
	}

	function ease(p) {   // weich an, weich aus
		return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
	}

	function draw(turn) {
		var T = mul(rot(0, TILT * Math.PI / 180), rot(1, angle * Math.PI / 180));
		host.style.transform = 'rotateX(' + TILT + 'deg) rotateY(' + angle.toFixed(2) + 'deg)';
		light(T, '--l');
		if (turn) light(mul(T, turn), '--m');
	}

	function frame(dt) {
		angle = (angle + TURN_DEG_PER_S * dt / 1000) % 360;

		if (!step) {
			if (!queue.length) plan();
			step = queue.shift();
			elapsed = 0;
			if (step.move) {
				step.list = inLayer(step.move);
				step.list.forEach(function (c) { c.el.classList.add('mv'); });
			}
		}

		elapsed += dt;
		var turn = null;

		if (step.move) {
			var p = Math.min(1, elapsed / MOVE_MS);
			turn = rot(step.move.axis, step.move.dir * ease(p) * Math.PI / 2);
			var prefix = css(turn) + ' ';
			step.list.forEach(function (c) { c.el.style.transform = prefix + css(c.R); });
			if (elapsed >= MOVE_MS + GAP_MS) {   // Drehung steht, kurze Pause vorbei
				finish(step.move, step.list);
				step = null;
				turn = null;
			}
		} else if (elapsed >= step.wait) {
			step = null;
		}

		draw(turn);
	}

	// Ausgangsstellung
	cubies.forEach(orient);
	randomMoves(START_SCRAMBLED).forEach(function (m) { finish(m, inLayer(m)); });
	draw(null);

	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

	// Nur rechnen, solange das Siegel im Bild ist.
	var visible = true, running = false, lastTime = 0;

	function tick(now) {
		if (!visible) { running = false; return; }
		var dt = Math.min(50, now - lastTime);   // nach einer Pause keinen Sprung machen
		lastTime = now;
		frame(dt);
		requestAnimationFrame(tick);
	}

	function start() {
		if (running) return;
		running = true;
		lastTime = performance.now();
		requestAnimationFrame(tick);
	}

	if ('IntersectionObserver' in window) {
		new IntersectionObserver(function (entries) {
			visible = entries[entries.length - 1].isIntersecting;
			if (visible) start();
		}).observe(host.parentNode);
	}
	start();
})();
