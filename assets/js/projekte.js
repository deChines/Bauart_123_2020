/*
	Projekte-Galerie
	Baut aus window.PROJEKTE (erzeugt von update_projekte.py) die Kacheln im
	Abschnitt "Projekte" und zeigt beim Klick alle Bilder des Ordners in einer
	Lightbox mit Vor/Zurück.
*/
(function () {
	'use strict';

	var container = document.getElementById('projekte');
	if (!container) return;

	var projects = (window.PROJEKTE || []).filter(function (p) {
		return p && p.images && p.images.length;
	});

	if (!projects.length) {
		container.innerHTML =
			'<div class="pj-empty">Keine Projekte gefunden.<br>' +
			'Ordner mit Bildern in <code>images/gallery/projekte/</code> anlegen ' +
			'und <code>start.command</code> ausführen.</div>';
		return;
	}

	function esc(text) {
		var div = document.createElement('div');
		div.textContent = text;
		return div.innerHTML;
	}

	/* ---------- Kacheln ---------- */

	projects.forEach(function (project, index) {
		if (index > 0) {
			var spacer = document.createElement('div');
			spacer.className = 'pj-spacer';
			container.appendChild(spacer);
		}

		var tile = document.createElement('a');
		tile.href = encodeURI(project.images[0]);
		tile.className = 'image filtered span-4 pj-tile';
		tile.setAttribute('data-position', 'center');
		tile.innerHTML =
			'<img src="' + encodeURI(project.images[0]) + '" alt="' + esc(project.title) + '" loading="lazy" decoding="async" />' +
			'<span class="pj-tile-title">' + esc(project.title) +
			'<small>' + project.images.length + ' Bilder</small></span>';

		// Direkt am Element binden + stopPropagation, damit der Standard-Handler
		// aus main.js (delegiert auf .gallery) nicht auch noch feuert.
		tile.addEventListener('click', function (event) {
			event.preventDefault();
			event.stopPropagation();
			openLightbox(index, 0);
		});

		container.appendChild(tile);
	});

	/* ---------- Aufdecken: einmaliger Zoom beim ersten Sichtbarwerden ---------- */

	(function () {
		var tiles = Array.prototype.slice.call(container.querySelectorAll('.pj-tile'));
		if (!tiles.length) return;

		// Erst aufdecken, wenn das Foto auch wirklich da ist - sonst laeuft die
		// Bewegung auf einer leeren Flaeche ab.
		function reveal(tile) {
			if (tile.classList.contains('pj-seen')) return;
			var img = tile.querySelector('img');
			if (img && !img.complete) {
				img.addEventListener('load', function () { tile.classList.add('pj-seen'); }, { once: true });
				img.addEventListener('error', function () { tile.classList.add('pj-seen'); }, { once: true });
				return;
			}
			tile.classList.add('pj-seen');
		}

		if (!('IntersectionObserver' in window)) {
			tiles.forEach(reveal);
			return;
		}

		var observer = new IntersectionObserver(function (entries) {
			entries.forEach(function (e) {
				if (!e.isIntersecting) return;
				observer.unobserve(e.target);   // nur beim ersten Mal
				reveal(e.target);
			});
		}, { threshold: 0.25 });

		tiles.forEach(function (t) { observer.observe(t); });
	})();

	/* ---------- Parallax beim seitwaerts Scrollen ---------- */

	(function () {
		var SHIFT = 75,    // px, hoechste Verschiebung je Seite (Bild ragt 5rem = 88px hinaus)
			SPAN = 0.55;   // Anteil der halben Fensterbreite, auf dem der volle Weg zurueckgelegt wird

		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		var items = Array.prototype.map.call(
			container.querySelectorAll('.pj-tile img'),
			function (img) { return { img: img, tile: img.parentNode }; }
		);
		if (!items.length) return;

		// Auf dem Handy stehen die Kacheln untereinander, seitwaerts wird nicht
		// gescrollt. Dort keine Verschiebung - das Bild hat dann auch keinen
		// Ueberhang mehr (projekte.css), jede Verschiebung zeigte eine Luecke.
		var wide = window.matchMedia('(min-width: 737px)');

		function update() {
			if (!wide.matches) {
				items.forEach(function (o) { o.img.style.removeProperty('--pj-shift'); });
				return;
			}
			var mid = window.innerWidth / 2;
			items.forEach(function (o) {
				var r = o.tile.getBoundingClientRect();
				if (r.right < -100 || r.left > window.innerWidth + 100) return;   // ausserhalb
				// Der volle Weg wird im mittleren Bereich zurueckgelegt, nicht ueber
				// die ganze Fensterbreite - dort schaut man hin, dort faellt der
				// Unterschied zwischen Bild und Rahmen auf.
				var rel = ((r.left + r.width / 2) - mid) / (mid * SPAN);          // -1 links .. +1 rechts
				rel = Math.max(-1, Math.min(1, rel));
				o.img.style.setProperty('--pj-shift', (-rel * SHIFT).toFixed(1) + 'px');
			});
		}

		// Bewusst ohne requestAnimationFrame-Drosselung: die Browser fassen
		// Scroll-Ereignisse ohnehin auf Bildwiederholrate zusammen, und eine
		// Sperre koennte haengen bleiben, wenn einmal kein Frame kommt.
		// 'wheel' in der Capture-Phase, weil main.js die Weitergabe stoppt.
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('wheel', update, { capture: true, passive: true });
		window.addEventListener('resize', update);
		update();
	})();

	/* ---------- Lightbox ---------- */

	var box = document.createElement('div');
	box.className = 'pj-lightbox';
	box.setAttribute('tabindex', '-1');
	box.innerHTML =
		// Gleiche Bausteine wie das Template-Modal (Team-Portraits): .exit für das
		// Schliessen-Kreuz, .button.circle.icon für Vor/Zurück.
		'<div class="pj-lb-stage"><img alt="" /></div>' +
		'<div class="pj-lb-close exit" role="button" aria-label="Schliessen"></div>' +
		'<div class="pj-lb-btn pj-lb-prev button circle icon solid fa-angle-left" role="button">Zurück</div>' +
		'<div class="pj-lb-btn pj-lb-next button circle icon solid fa-angle-right" role="button">Weiter</div>' +
		'<div class="pj-lb-caption"><span class="pj-lb-title"></span><span class="pj-lb-counter"></span></div>';
	document.body.appendChild(box);

	var img = box.querySelector('img'),
		titleEl = box.querySelector('.pj-lb-title'),
		counterEl = box.querySelector('.pj-lb-counter'),
		prevBtn = box.querySelector('.pj-lb-prev'),
		nextBtn = box.querySelector('.pj-lb-next'),
		closeBtn = box.querySelector('.pj-lb-close'),
		stage = box.querySelector('.pj-lb-stage');

	var current = null, // { project: index, image: index }
		isOpen = false;

	function images() {
		return projects[current.project].images;
	}

	function preload(path) {
		var i = new Image();
		i.src = encodeURI(path);
	}

	function show(imageIndex) {
		var list = images();
		current.image = (imageIndex + list.length) % list.length;

		box.classList.remove('is-loaded');
		img.src = encodeURI(list[current.image]);
		titleEl.textContent = projects[current.project].title;
		counterEl.textContent = (current.image + 1) + ' / ' + list.length;

		var single = list.length < 2;
		prevBtn.style.display = single ? 'none' : '';
		nextBtn.style.display = single ? 'none' : '';

		if (!single) {
			preload(list[(current.image + 1) % list.length]);
			preload(list[(current.image - 1 + list.length) % list.length]);
		}
	}

	function openLightbox(projectIndex, imageIndex) {
		current = { project: projectIndex, image: imageIndex };
		isOpen = true;
		document.body.classList.add('pj-lightbox-open');
		box.classList.add('is-visible');
		show(imageIndex);
		box.focus();
	}

	function closeLightbox() {
		isOpen = false;
		box.classList.remove('is-visible', 'is-loaded');
		document.body.classList.remove('pj-lightbox-open');
		setTimeout(function () {
			if (!isOpen) img.src = '';
		}, 400);
	}

	function next() { show(current.image + 1); }
	function prev() { show(current.image - 1); }

	img.addEventListener('load', function () {
		box.classList.add('is-loaded');
	});

	nextBtn.addEventListener('click', function (e) { e.stopPropagation(); next(); });
	prevBtn.addEventListener('click', function (e) { e.stopPropagation(); prev(); });
	closeBtn.addEventListener('click', function (e) { e.stopPropagation(); closeLightbox(); });

	// Klick auf den dunklen Hintergrund schliesst, Klick aufs Bild blättert weiter.
	box.addEventListener('click', function (e) {
		if (e.target === img) next();
		else if (e.target === box || e.target === stage) closeLightbox();
	});

	// Tastatur: Pfeile blättern, Esc schliesst. stopPropagation verhindert, dass
	// main.js die Pfeiltasten zum horizontalen Scrollen der Seite verwendet.
	document.addEventListener('keydown', function (e) {
		if (!isOpen) return;
		switch (e.key) {
			case 'ArrowRight': case ' ': next(); break;
			case 'ArrowLeft': prev(); break;
			case 'Escape': closeLightbox(); break;
			default: return;
		}
		e.preventDefault();
		e.stopPropagation();
	}, true);

	// Mausrad / Touch sollen nicht die Seite dahinter scrollen.
	['wheel', 'mousedown', 'mouseup', 'mousemove', 'touchmove'].forEach(function (type) {
		box.addEventListener(type, function (e) { e.stopPropagation(); }, { passive: false });
	});

	// Wischen auf Touch-Geräten.
	var touchStartX = null;
	box.addEventListener('touchstart', function (e) {
		touchStartX = e.changedTouches[0].clientX;
	}, { passive: true });
	box.addEventListener('touchend', function (e) {
		if (touchStartX === null) return;
		var dx = e.changedTouches[0].clientX - touchStartX;
		touchStartX = null;
		if (Math.abs(dx) > 40) (dx < 0 ? next : prev)();
	});
})();
