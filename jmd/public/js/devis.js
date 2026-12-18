(function () {
  'use strict';
  var form = document.getElementById('devis-form');
  if (!form) return;
  var status = document.getElementById('status');
  var submit = document.getElementById('submit');
  var fileInput = document.getElementById('photos');
  var fileList = document.getElementById('file-list');
  var started = Date.now();
  var MAX_FILES = 4;
  var MAX_SIDE = 1600;

  /* Pré-sélection du type de travaux : /contact/?travaux=menuiserie */
  var wanted = new URLSearchParams(location.search).get('travaux');
  var sel = document.getElementById('travaux');
  if (wanted && sel && sel.querySelector('option[value="' + wanted.replace(/[^a-z-]/g, '') + '"]')) sel.value = wanted.replace(/[^a-z-]/g, '');

  function say(msg, kind) {
    status.textContent = msg;
    status.className = 'status' + (kind ? ' ' + kind : '');
  }

  function fmt(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.round(n / 1024) + ' Ko'; }

  fileInput.addEventListener('change', function () {
    fileList.textContent = '';
    var files = Array.prototype.slice.call(fileInput.files);
    if (files.length > MAX_FILES) { say('Vous pouvez joindre ' + MAX_FILES + ' photos au maximum.', 'err'); fileInput.value = ''; return; }
    say('');
    files.forEach(function (f) {
      var li = document.createElement('li');
      li.textContent = f.name + ' (' + fmt(f.size) + ')';
      fileList.appendChild(li);
    });
  });

  /* Réduit les photos de smartphone avant l'envoi */
  function shrink(file) {
    if (file.size < 900 * 1024 || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
      var scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) {
        c.toBlob(function (b) {
          res(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file);
        }, 'image/jpeg', 0.82);
      });
    }).catch(function () { return file; });
  }

  function fieldError(el, msg) {
    var box = el.closest('.field');
    if (!box) return;
    var old = box.querySelector('.field-error');
    if (old) old.remove();
    box.classList.toggle('invalid', !!msg);
    if (msg) {
      var p = document.createElement('p');
      p.className = 'field-error';
      p.textContent = msg;
      box.appendChild(p);
    }
  }

  function validate() {
    var first = null;
    Array.prototype.forEach.call(form.querySelectorAll('input[required], select[required], textarea[required]'), function (el) {
      var msg = '';
      if (el.type === 'checkbox' && !el.checked) msg = 'Merci de cocher cette case pour envoyer votre demande.';
      else if (el.type !== 'checkbox' && !el.value.trim()) msg = 'Ce champ est obligatoire.';
      else if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim())) msg = 'Indiquez une adresse e-mail valide.';
      else if (el.minLength > 0 && el.value.trim().length < el.minLength) msg = 'Trop court (minimum ' + el.minLength + ' caractères).';
      fieldError(el, msg);
      if (msg && !first) first = el;
    });
    if (first) { first.focus(); say('Le formulaire contient des erreurs. Corrigez les champs signalés.', 'err'); }
    return !first;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) return;
    submit.disabled = true;
    say('Envoi en cours…');
    var photos = Array.prototype.slice.call(fileInput.files);
    Promise.all(photos.map(shrink)).then(function (small) {
      var fd = new FormData(form);
      fd.delete('photos');
      small.forEach(function (f) { fd.append('photos', f, f.name); });
      fd.append('t', String(Date.now() - started));
      return fetch(form.action, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.ok, j: j }; });
    }).then(function (res) {
      if (res.ok) {
        form.reset(); fileList.textContent = '';
        say('Merci, votre demande est bien envoyée. Nous vous répondrons dès que possible.', 'ok');
        status.setAttribute('tabindex', '-1'); status.focus();
      } else {
        say((res.j && res.j.error) || 'L\'envoi a échoué. Réessayez ou appelez-nous.', 'err');
      }
    }).catch(function () {
      say('Connexion impossible. Vérifiez votre réseau, puis réessayez ou appelez-nous.', 'err');
    }).then(function () { submit.disabled = false; });
  });

  form.addEventListener('input', function (e) {
    if (e.target.closest('.field.invalid')) fieldError(e.target, '');
  });
})();
