/*
	Team: ein Wichtel kippt kurz, wenn man ihn antippt oder anklickt.
	(Styles: assets/css/team.css, Klasse is-tilt)
*/
(function () {
	'use strict';

	var photos = document.querySelectorAll('.team-wichtel .team-photo');

	Array.prototype.forEach.call(photos, function (photo) {
		photo.addEventListener('click', function () {
			// Klasse neu setzen, damit die Bewegung bei jedem Klick von vorn beginnt.
			photo.classList.remove('is-tilt');
			void photo.offsetWidth;
			photo.classList.add('is-tilt');
		});

		photo.addEventListener('animationend', function () {
			photo.classList.remove('is-tilt');
		});
	});
})();
