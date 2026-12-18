/*!
 * JT Handyman Solutionz – optional photo upload for the callback ("Job Brief") form.
 *
 * What it does
 *   1. Adds an optional "Add photos" field above the Submit button of every
 *      form whose id starts with "callbackForm".
 *   2. When the form is submitted, shrinks each photo (max 1600 px, JPEG) and
 *      uploads it straight to Vercel Blob through /api/brief-upload.
 *   3. Adds photo_urls (all links, one per line), photos_attached (yes/no),
 *      photo_count, photo_upload (ok / partial / failed / none) and
 *      photo_url_1..5 (first 5 photos only) to the SAME Zapier post the form already sends. These
 *      are the same field names the new website's callback form sends.
 *   4. Also adds photos_file_url: ONE file link to map into the Zap's
 *      Attachment field. With 2+ photos it is a single PDF (one photo per
 *      page); with 1 photo it is that photo itself.
 *
 * Safety
 *   - If a photo cannot be shrunk or uploaded, the form is still sent
 *     (without that photo). A lead is never blocked or lost because of photos.
 *   - It does not touch the form fields, GTM / gtag, RedTrack, the estimator
 *     iframe or the ticker.
 *
 * Switch-on date (Melbourne time). Before this date nothing is added to the
 * page. To preview earlier, add ?photos=on to any page URL (it sticks for
 * that browser tab); ?photos=off clears it.
 */
(function () {
  'use strict';

  /* ================= SETTINGS ================= */
  var TZ = 'Australia/Melbourne';
  var ENABLED_FROM = '2027-01-04';          // first day the photo field shows
  var MAX_PHOTOS = 10;
  var MAX_EDGE = 1600;                      // longest side after shrinking, px
  var QUALITY = 0.82;                       // JPEG quality
  var MAX_ORIGINAL_MB = 12;                 // largest file we will send unshrunk (only if it cannot be decoded)
  var UPLOAD_TIMEOUT_MS = 45000;            // after this the form is sent without photos
  var ENDPOINT = '/api/brief-upload';
  var HOOK_MATCH = 'hooks.zapier.com/hooks/catch/';
  var TEXT = {
    label: 'Add photos (optional)',
    hint: 'A few clear photos of the job help us quote faster. Up to ' + MAX_PHOTOS + ' photos.',
    tooMany: 'Only the first ' + MAX_PHOTOS + ' photos will be sent.',
    notImage: 'Please choose photos (JPG, PNG or similar).',
    sending: 'Uploading photos…'
  };

  /* ================= ON / OFF ================= */
  function melbourneToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  var override = null;
  try {
    var m = /[?&]photos=(on|off)\b/.exec(window.location.search);
    if (m) {
      if (m[1] === 'on') sessionStorage.setItem('jt_photos', 'on'); else sessionStorage.removeItem('jt_photos');
    }
    override = sessionStorage.getItem('jt_photos');
  } catch (e) {}
  var enabled = false;
  try { enabled = override === 'on' || melbourneToday() >= ENABLED_FROM; } catch (e) { enabled = false; }
  if (!enabled) return;

  /* ================= STATE ================= */
  var picked = new WeakMap();   // form -> array of File
  var current = null;           // { form, files } captured at submit
  var blobReady = null;

  function fmt(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }

  /* ================= THE FIELD ================= */
  function injectStyles() {
    if (document.getElementById('jt-photo-style')) return;
    var st = document.createElement('style');
    st.id = 'jt-photo-style';
    st.appendChild(document.createTextNode(
      '.jt-photo-field{margin:6px 0 14px}' +
      '.jt-photo-field label{display:block;font-size:.85rem;font-weight:700;margin:0 0 3px}' +
      '.jt-photo-field .jt-photo-hint{display:block;font-size:.78rem;color:#5a6472;margin:0 0 7px;line-height:1.35}' +
      '.jt-photo-field input[type=file]{width:100%;font-size:.88rem;padding:9px;border:1.5px dashed #c9ced6;border-radius:6px;background:#fafafa;box-sizing:border-box}' +
      '.jt-photo-field .jt-photo-list{font-size:.8rem;color:#3a4350;margin:6px 0 0;line-height:1.4;word-break:break-word}' +
      '.jt-photo-field .jt-photo-msg{font-size:.8rem;color:#c0392b;margin:4px 0 0}'
    ));
    document.head.appendChild(st);
  }

  function addField(form) {
    if (form.querySelector('.jt-photo-field')) return;
    var btn = form.querySelector('button[type=submit], input[type=submit]');
    if (!btn) return;
    var uid = 'jtPhotos' + Math.random().toString(36).slice(2, 7);
    var wrap = document.createElement('div');
    wrap.className = 'jt-photo-field';
    wrap.innerHTML =
      '<label for="' + uid + '">' + TEXT.label + '</label>' +
      '<span class="jt-photo-hint">' + TEXT.hint + '</span>' +
      '<input type="file" id="' + uid + '" accept="image/*" multiple>' +
      '<div class="jt-photo-list" aria-live="polite"></div>' +
      '<div class="jt-photo-msg" hidden></div>';
    // Sit directly above the button (or above the wrapper the button is in, if it is the only thing there)
    var anchor = btn;
    if (btn.parentNode !== form && btn.parentNode.children.length === 1 && btn.parentNode.parentNode) anchor = btn.parentNode;
    anchor.parentNode.insertBefore(wrap, anchor);

    var input = wrap.querySelector('input');
    var list = wrap.querySelector('.jt-photo-list');
    var msg = wrap.querySelector('.jt-photo-msg');
    input.addEventListener('change', function () {
      var all = Array.prototype.slice.call(input.files || []);
      var imgs = all.filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(f.name); });
      var note = '';
      if (all.length && !imgs.length) note = TEXT.notImage;
      else if (imgs.length > MAX_PHOTOS) { note = TEXT.tooMany; imgs = imgs.slice(0, MAX_PHOTOS); }
      picked.set(form, imgs);
      list.textContent = imgs.map(function (f) { return f.name + ' (' + fmt(f.size) + ')'; }).join(', ');
      msg.textContent = note; msg.hidden = !note;
      if (!imgs.length) input.value = '';
    });
  }

  function init() {
    var forms = document.querySelectorAll('form[id^="callbackForm"]');
    if (!forms.length) return;
    injectStyles();
    Array.prototype.forEach.call(forms, addField);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.addEventListener('load', init);

  /* ================= SHRINK + UPLOAD ================= */
  function loadBlob() {
    if (window.jtBlobUpload) return Promise.resolve();
    if (blobReady) return blobReady;
    blobReady = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = '/js/blob-client.js';
      s.onload = res;
      s.onerror = function () { blobReady = null; rej(new Error('uploader not loaded')); };
      document.head.appendChild(s);
    });
    return blobReady;
  }

  // Returns { blob, name, type } or null if the photo cannot be used.
  function shrink(file) {
    return new Promise(function (resolve) {
      function original() {
        if (file.size > MAX_ORIGINAL_MB * 1048576) return resolve(null);
        var ext = (/\.([a-z0-9]{2,5})$/i.exec(file.name) || [0, 'jpg'])[1].toLowerCase();
        resolve({ blob: file, name: 'photo.' + ext, type: file.type || 'image/jpeg', jpeg: false });
      }
      function draw(src, w, h) {
        try {
          var s = Math.min(1, MAX_EDGE / Math.max(w, h));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
          c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
          c.toBlob(function (b) { if (b) resolve({ blob: b, name: 'photo.jpg', type: 'image/jpeg', jpeg: true, w: c.width, h: c.height }); else original(); }, 'image/jpeg', QUALITY);
        } catch (e) { original(); }
      }
      function viaImage() {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); draw(img, img.naturalWidth, img.naturalHeight); };
        img.onerror = function () { URL.revokeObjectURL(url); original(); };
        img.src = url;
      }
      if (window.createImageBitmap) {
        createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bm) { draw(bm, bm.width, bm.height); }, viaImage);
      } else viaImage();
    });
  }

  function putBlob(name, blob, type) {
    var path = 'brief/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + name;
    return window.jtBlobUpload(path, blob, { access: 'public', handleUploadUrl: ENDPOINT, contentType: type, multipart: false })
      .then(function (r) { return r && r.url ? r.url : null; });
  }

  /* ---- one PDF from several JPEGs (no library: a PDF can hold a JPEG as-is) ---- */
  function buildPdf(items) {   // items: [{ blob, w, h }] (JPEG only)
    return Promise.all(items.map(function (it) { return it.blob.arrayBuffer(); })).then(function (bufs) {
      var enc = new TextEncoder(), parts = [], offsets = [], len = 0;
      function add(x) { var u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; }
      function obj(n, fn) { offsets[n] = len; add(n + ' 0 obj\n'); fn(); add('\nendobj\n'); }
      var n = items.length, total = 2 + n * 3;
      add('%PDF-1.4\n');
      obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
      obj(2, function () {
        var kids = items.map(function (_, i) { return (5 + i * 3) + ' 0 R'; }).join(' ');
        add('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>');
      });
      items.forEach(function (it, i) {
        var img = 3 + i * 3, con = 4 + i * 3, pg = 5 + i * 3;
        var sc = 800 / Math.max(it.w, it.h), pw = (it.w * sc).toFixed(2), ph = (it.h * sc).toFixed(2);
        var bytes = new Uint8Array(bufs[i]);
        obj(img, function () {
          add('<< /Type /XObject /Subtype /Image /Width ' + it.w + ' /Height ' + it.h +
              ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n');
          add(bytes); add('\nendstream');
        });
        var content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
        obj(con, function () { add('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'); });
        obj(pg, function () {
          add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Contents ' + con +
              ' 0 R /Resources << /XObject << /Im0 ' + img + ' 0 R >> >> >>');
        });
      });
      var xref = len;
      var x = 'xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n';
      for (var k = 1; k <= total; k++) x += ('0000000000' + offsets[k]).slice(-10) + ' 00000 n \n';
      add(x + 'trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
      return new Blob(parts, { type: 'application/pdf' });
    });
  }

  // Resolves { urls: [individual photo links], fileUrl: the one link for the Zap's Attachment }
  function uploadAll(files) {
    return loadBlob().then(function () {
      return Promise.all(files.slice(0, MAX_PHOTOS).map(function (f) { return shrink(f).catch(function () { return null; }); }));
    }).then(function (shrunk) {
      shrunk = shrunk.filter(Boolean);
      var singles = Promise.all(shrunk.map(function (p) {
        return putBlob(p.name, p.blob, p.type).catch(function () { return null; });
      }));
      var jpegs = shrunk.filter(function (p) { return p.jpeg; });
      var pdf = jpegs.length >= 2
        ? buildPdf(jpegs).then(function (b) { return putBlob('photos.pdf', b, 'application/pdf'); }).catch(function () { return null; })
        : Promise.resolve(null);
      return Promise.all([singles, pdf]).then(function (r) {
        var urls = r[0].filter(Boolean);
        return { urls: urls, fileUrl: r[1] || urls[0] || '' };
      });
    });
  }

  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function setBusy(form, on) {
    var btn = form && form.querySelector('button[type=submit], input[type=submit]');
    if (!btn) return;
    if (on) {
      btn.setAttribute('data-jt-label', btn.tagName === 'INPUT' ? btn.value : btn.textContent);
      if (btn.tagName === 'INPUT') btn.value = TEXT.sending; else btn.textContent = TEXT.sending;
      btn.disabled = true;
    } else {
      var old = btn.getAttribute('data-jt-label');
      if (old != null) { if (btn.tagName === 'INPUT') btn.value = old; else btn.textContent = old; }
      btn.removeAttribute('data-jt-label');
    }
  }

  /* ================= HOOK INTO THE EXISTING SUBMIT ================= */
  // Remember which photos belong to the form being submitted (runs before the page's own handler).
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.id && f.id.indexOf('callbackForm') === 0) current = { form: f, files: picked.get(f) || [] };
  }, true);

  // The page sends the lead with fetch() to the Zapier hook. Wait for the photos first, then add their links.
  function extraFields(res, requested) {
    var urls = res.urls;
    var status = !requested ? 'none' : (urls.length === requested ? 'ok' : (urls.length ? 'partial' : 'failed'));
    var out = '&photos_attached=' + (urls.length ? 'yes' : 'no') + '&photo_count=' + urls.length + '&photo_upload=' + status;
    if (urls.length) {
      out += '&photos_file_url=' + encodeURIComponent(res.fileUrl);
      out += '&photo_urls=' + encodeURIComponent(urls.join('\n'));
      out += urls.slice(0, 5).map(function (u, i) { return '&photo_url_' + (i + 1) + '=' + encodeURIComponent(u); }).join('');
    }
    return out;
  }

  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(HOOK_MATCH) === -1 || !current || !init || typeof init.body !== 'string') {
      return origFetch.apply(this, arguments);
    }
    var job = current; current = null;
    var self = this, args = arguments;
    function send(res) {
      var init2 = Object.assign({}, init, { body: init.body + extraFields(res, job.files.length) });
      return origFetch.call(self, input, init2);
    }
    if (!job.files.length) return send({ urls: [], fileUrl: '' });
    setBusy(job.form, true);
    return withTimeout(uploadAll(job.files), UPLOAD_TIMEOUT_MS).then(send, function () {
      return send({ urls: [], fileUrl: '' });   // upload failed or timed out: send the lead without photos
    }).then(function (r) { setBusy(job.form, false); return r; }, function (e) { setBusy(job.form, false); throw e; });
  };
})();
