// ============================================
// Background prefetch — Recent Jobs data
// ============================================
// Runs immediately on script load (not waiting for DOMContentLoaded,
// since it never touches the DOM at all — just fetches and caches).
// This ONLY stores data; it never renders anything. Rendering stays
// entirely the responsibility of recent-jobs.html's own script, which
// checks this cache first. Keeping fetch and render fully separate is
// deliberate — it's exactly what avoids the earlier bug where two
// scripts fought over writing the same page element.
(function () {
  const isRecentJobsPage = window.location.pathname.endsWith('recent-jobs.html');
  if (isRecentJobsPage) return; // that page does its own fresh fetch; no need to also prefetch here

  const CACHE_KEY = 'jt_recent_jobs_prefetch';
  const CACHE_TIME_KEY = 'jt_recent_jobs_prefetch_time';
  const CACHE_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes

  const cachedTime = sessionStorage.getItem(CACHE_TIME_KEY);
  const isFresh = cachedTime && (Date.now() - parseInt(cachedTime, 10)) < CACHE_MAX_AGE_MS;
  if (isFresh) return; // already have a recent enough copy this session

  fetch('/api/recent-jobs')
    .then(res => (res.ok ? res.json() : null))
    .then(data => {
      if (data && data.jobs) {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(data));
        sessionStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
      }
    })
    .catch(err => console.error('[prefetch] recent-jobs background fetch failed:', err.message));
})();

// ============================================
// Shared site behaviour — nav, filters
// ============================================
document.addEventListener('DOMContentLoaded', () => {

  // --- Mobile nav toggle ---
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.querySelector('.main-nav');
  const openIcon = document.querySelector('.nav-toggle-icon-open');
  const closeIcon = document.querySelector('.nav-toggle-icon-close');
  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const isOpen = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen);
      if (openIcon && closeIcon) {
        openIcon.style.display = isOpen ? 'none' : 'block';
        closeIcon.style.display = isOpen ? 'block' : 'none';
      }
    });
    nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      if (openIcon && closeIcon) {
        openIcon.style.display = 'block';
        closeIcon.style.display = 'none';
      }
      const dropdown = document.querySelector('.has-dropdown');
      if (dropdown) dropdown.classList.remove('expanded');
    }));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && nav.classList.contains('open')) {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        if (openIcon && closeIcon) {
          openIcon.style.display = 'block';
          closeIcon.style.display = 'none';
        }
      }
    });
  }

  // --- Services dropdown (mobile expand/collapse toggle) ---
  const dropdownToggle = document.querySelector('.dropdown-toggle');
  const dropdownParent = document.querySelector('.has-dropdown');
  if (dropdownToggle && dropdownParent) {
    dropdownToggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const isExpanded = dropdownParent.classList.toggle('expanded');
      dropdownToggle.setAttribute('aria-expanded', isExpanded);
    });
  }

  // --- Gallery / blog filters (data-filter-group) ---
  document.querySelectorAll('[data-filter-group]').forEach(group => {
    const targetSelector = group.dataset.filterGroup;
    const items = document.querySelectorAll(targetSelector);
    group.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const cat = btn.dataset.filter;
        items.forEach(item => {
          const match = cat === 'all' || item.dataset.category === cat;
          item.style.display = match ? '' : 'none';
        });
        const countEl = document.querySelector('[data-filter-count]');
        if (countEl) {
          const visible = Array.from(items).filter(i => i.style.display !== 'none').length;
          countEl.textContent = cat === 'all'
            ? `Showing all ${items.length} jobs`
            : `Showing ${visible} job${visible === 1 ? '' : 's'} in ${btn.textContent.trim()}`;
        }
      });
    });
  });

  // NOTE: the recent-jobs ticker + list feed used to be loaded from here,
  // but that duplicated (and conflicted with) the working fetch scripts
  // already embedded directly in each page (index.html's ticker script,
  // recent-jobs.html's list script, etc). Removed to fix a bug where this
  // older version — expecting a different API response shape — was
  // silently overwriting the correctly-loaded real data with fallback
  // placeholder text a few seconds after page load.

});

// ============================================
// Meta CAPI attribution bridge — quote iframe
// ============================================
// The instant-quote iframe (#quoteFrame) loads a page on a different
// subdomain (jthandymansolutionz.com.au), so it can't read this page's
// _fbp/_fbc cookies via JS, and it never sees the fbclid query param
// from the original ad click unless we forward it ourselves. Without
// this, the estimator backend has no way to include fbp/fbc/fbclid in
// its Meta Conversions API (CAPI) payload, which hurts event match
// quality / attribution for Lead events.
//
// This builds a query string carrying:
//   - every existing query param on this page (so fbclid, utm_*, etc.
//     from the ad click survive into the iframe URL)
//   - fbp: the _fbp cookie value, if the Meta Pixel has set one
//   - fbc: the _fbc cookie value, if the Meta Pixel has set one
// The estimator backend should read fbp/fbc/fbclid from its own
// incoming request's query string and include them in its CAPI
// payload (client_ip_address and client_user_agent don't need this —
// the backend can read those directly off the incoming HTTP request).
function jtGetCookie(name) {
  var match = document.cookie.match('(?:^|;\\s*)' + name + '=([^;]*)');
  return match ? decodeURIComponent(match[1]) : null;
}

// Moment this script ran. The click-ID wait below is measured from here
// (page load), not from the button click, so a visitor who clicks after
// the page has been open a few seconds never waits for anything.
var jtPageStart = Date.now();

// Look up the RedTrack click ID using the same URL -> cookie -> localStorage
// fallback the job brief (callback) form uses: getRtkClickId(), defined in
// each page's inline script. The plain cookie read is only a safety net for
// a page that doesn't define it.
function jtResolveClickId() {
  try {
    if (typeof getRtkClickId === 'function') { return getRtkClickId() || ''; }
  } catch (e) {}
  return jtGetCookie('rtkclickid-store') || '';
}

function jtBuildQuoteFrameParams() {
  // Every param already on this page's URL (gclid, gbraid, wbraid, fbclid,
  // utm_source/medium/campaign, rtkclickid if present, ...) is forwarded.
  var params = new URLSearchParams(window.location.search);
  var fbp = jtGetCookie('_fbp');
  var fbc = jtGetCookie('_fbc');
  if (fbp) { params.set('fbp', fbp); }
  if (fbc) { params.set('fbc', fbc); }
  // RedTrack's script usually stores the click ID in a cookie/localStorage
  // and NOT in the URL, and the iframe is on another domain so it can't read
  // that storage itself -- so put it into the iframe URL here.
  var clickId = jtResolveClickId();
  if (clickId) { params.set('rtkclickid', clickId); }
  var qs = params.toString();
  return qs ? '?' + qs : '';
}

// Sets the estimator iframe's src exactly once. If RedTrack hasn't written
// the click ID yet, check every 250 ms until 3 s after page load, then load
// anyway (without an ID) so the estimator never gets stuck.
var jtQuoteFrameStarted = false;
function jtLoadQuoteFrame(frame) {
  if (!frame || jtQuoteFrameStarted || frame.src !== 'about:blank') { return; }
  jtQuoteFrameStarted = true;
  var loaded = false;
  function load() {
    if (loaded) { return; }
    loaded = true;
    frame.src = 'https://jthandymansolutionz.com.au/estimate' + jtBuildQuoteFrameParams();
  }
  var deadline = jtPageStart + 3000;
  if (jtResolveClickId() || Date.now() >= deadline) { load(); return; }
  var timer = setInterval(function () {
    if (jtResolveClickId() || Date.now() >= deadline) {
      clearInterval(timer);
      load();
    }
  }, 250);
}

// ============================================
// RedTrack Lander→Offer click notification
// ============================================
// Fires a background, fire-and-forget call to RedTrack's /click
// endpoint when someone opens the quote modal, so RedTrack can log
// a Landing Page Click for this Lander→Offer hop. This does NOT
// navigate anywhere or touch the quote iframe at all — it runs
// alongside openQuoteModal(), not instead of it. Uses the confirmed
// parameter name `clickid` (not `rtkclickid`) per RedTrack's actual
// response when tested directly.
function fireRedTrackClick() {
  try {
    var clickId = jtGetCookie('rtkclickid-store');
    if (!clickId) { return; }
    fetch('https://track.jthandymansolutionz.com.au/click?clickid=' + encodeURIComponent(clickId), { mode: 'no-cors' });
  } catch (e) {}
}

// ============================================
// Optional photo upload on the callback ("Job Brief") form
// ============================================
// Loads js/photo-upload.js on pages that have the callback form. That script
// switches itself on from 4 Jan 2027 (Melbourne time); add ?photos=on to a
// page URL to preview it before then.
(function () {
  function loadPhotoUpload() {
    if (!document.querySelector('form[id^="callbackForm"]')) return;
    var s = document.createElement('script');
    s.src = '/js/photo-upload.js';
    s.defer = true;
    document.head.appendChild(s);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadPhotoUpload);
  else loadPhotoUpload();
})();

