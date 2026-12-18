(function () {
  'use strict';

  /* Menu mobile */
  var burger = document.querySelector('.burger');
  var nav = document.getElementById('menu');
  if (burger && nav) {
    var setMenu = function (open) {
      burger.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('open', open);
      document.body.classList.toggle('menu-open', open);
    };
    burger.addEventListener('click', function () { setMenu(burger.getAttribute('aria-expanded') !== 'true'); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    window.matchMedia('(min-width: 1021px)').addEventListener('change', function () { setMenu(false); });
  }

  /* Carte Google Maps : chargée uniquement après clic (RGPD) */
  var mapBtn = document.getElementById('map-load');
  var map = document.getElementById('map');
  if (mapBtn && map) {
    mapBtn.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = map.getAttribute('data-src');
      f.title = 'Carte Google Maps : JMD Services à Isneauville';
      f.loading = 'lazy';
      f.referrerPolicy = 'no-referrer-when-downgrade';
      map.replaceChildren(f);
    });
  }

  /* Galerie : filtres + visionneuse */
  var gallery = document.querySelector('[data-gallery]');
  if (gallery) {
    var filters = document.querySelector('[data-filters]');
    var items = Array.prototype.slice.call(gallery.querySelectorAll('.g-item'));
    if (filters) {
      filters.hidden = false;
      filters.addEventListener('click', function (e) {
        var b = e.target.closest('[data-filter]');
        if (!b) return;
        var cat = b.getAttribute('data-filter');
        filters.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        items.forEach(function (it) { it.hidden = cat !== 'all' && it.getAttribute('data-cat') !== cat; });
      });
    }
  }
  var visibleDialogs = function () {
    return Array.prototype.slice.call(document.querySelectorAll('.g-item:not([hidden]) dialog'));
  };
  document.addEventListener('click', function (e) {
    var open = e.target.closest('[data-open]');
    if (open) { var d = document.getElementById(open.getAttribute('data-open')); if (d && d.showModal) d.showModal(); return; }
    var dlg = e.target.closest('dialog');
    if (!dlg) return;
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    var dir = e.target.closest('[data-next]') ? 1 : e.target.closest('[data-prev]') ? -1 : 0;
    if (dir) {
      var list = visibleDialogs(), i = list.indexOf(dlg);
      var next = list[(i + dir + list.length) % list.length];
      dlg.close();
      if (next) next.showModal();
    }
  });
})();
