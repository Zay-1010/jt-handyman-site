/*!
 * JT Handyman Solutionz \u2013 holiday-period messaging
 * ONE shared file: every landing page loads this, so dates and wording live only here.
 * Dates are read in Australia/Melbourne time (not the visitor's own time zone).
 *
 *   now \u2013 17 Dec 2026 (11:59 pm)  -> "Now booking January jobs" (top bar + mobile bar only)
 *   16 Dec 2026 onwards          -> response-time promises soften ("Quotes may be slower over the break") so we never overpromise
 *   18 Dec 2026 \u2013 3 Jan 2027      -> "Team on break" messages (bars, form lines, final sections, response-time promises)
 *   from 4 Jan 2027               -> script does nothing (everything is back to the page's own content)
 *
 * It only touches: #top-bar, #form-note, #form-promise, #cta-heading / #cta-lead (outdoor + roofing pages),
 * the response-time sentences in the page text, and a bottom bar it creates itself (#xmas-bar).
 * It never touches the callback form fields, the Zapier webhook, GTM / gtag, RedTrack, the estimator iframe or the ticker.
 * If JavaScript fails, the page simply keeps its normal content.
 */
(function () {
  'use strict';

  /* ================= SETTINGS (edit dates / wording here only) ================= */
  var TZ = 'Australia/Melbourne';
  var BOOKING_UNTIL = '2026-12-17';   // last day of the "now booking" message (inclusive, i.e. until 11:59 pm Melbourne time)
  var BREAK_FROM    = '2026-12-18';   // first day of the break
  var PROMISES_FROM = '2026-12-16';   // from this day the response-time promises (under the Submit button + elsewhere) soften, 2 days before the break
  var BREAK_UNTIL   = '2027-01-03';   // last day of the break (inclusive). From the next day everything reverts.
  var BUTTON_LABEL  = 'Get my price';

  var TEXT = {
    booking: {                         // now \u2013 17 Dec: bars only
      bar:    'Now booking January jobs \u00b7 Send your request today',
      mobile: 'Now booking January jobs'
    },
    break: {                           // 18 Dec \u2013 3 Jan
      bar:    'Tradies on break 18 Dec \u2013 3 Jan \u00b7 Now booking January jobs',
      mobile: 'Tradies on break \u00b7 Requests open',
      form:   'Our tradies are on break from 18 Dec to 3 Jan, but we\u2019re booking January jobs now. Send your request and get your spot in early.',   // line under the form heading
      promise: 'Quotes may be slower over the break. Submit now to lock in an early January start.',  // line under the Submit button
      slower: 'Quotes may be slower over the break',            // replaces the "2 business hours / 48 hours" sentences elsewhere on the page
      ctaLead: 'Our tradies are on break from 18 Dec to 3 Jan, but you can still send us your request or job brief and we\u2019ll be in touch.',
      ctaHead: {                                                 // final-section heading, by page (data-xmas-cta on the <h2>)
        outdoor: 'Planning outdoor work for the new year?',
        roofing: 'Planning roof or gutter repairs for the new year?'
      }
    }
  };

  /* ===== PREVIEW DATE (for testing; harmless to leave in) =====
   * Add ?preview_date=YYYY-MM-DD to any page URL to see that day's messaging, e.g.
   *   /plumbing.html?preview_date=2026-12-12   -> "now booking" state
   *   /plumbing.html?preview_date=2026-12-20   -> break state
   *   /plumbing.html?preview_date=2027-01-05   -> back to normal (page's own content)
   * The chosen date sticks while you click around in that browser tab. Use ?preview_date=reset to clear it.
   */
  var PREVIEW_DATE = (function () {
    try {
      var m = /[?&]preview_date=([^&#]*)/.exec(window.location.search);
      if (m) {
        if (m[1] === 'reset') { sessionStorage.removeItem('jt_preview_date'); return null; }
        if (/^\d{4}-\d{2}-\d{2}$/.test(m[1])) { sessionStorage.setItem('jt_preview_date', m[1]); return m[1]; }
      }
      return sessionStorage.getItem('jt_preview_date');
    } catch (e) { return null; }
  })();
  /* ===== END PREVIEW DATE ===== */

  function melbourneToday() {
    if (PREVIEW_DATE) return PREVIEW_DATE;
    // en-CA gives YYYY-MM-DD, which compares correctly as plain text
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  var state = 'off', today = '', softenPromises = false;
  try {
    today = melbourneToday();
    if (today <= BOOKING_UNTIL) state = 'booking';
    else if (today >= BREAK_FROM && today <= BREAK_UNTIL) state = 'break';
    softenPromises = (today >= PROMISES_FROM && today <= BREAK_UNTIL);
  } catch (e) { state = 'off'; softenPromises = false; }

  if (state === 'off') return;           // from 4 Jan: touch nothing
  var T = TEXT[state];
  var TB = TEXT['break'];                // promise wording is always the break wording

  function run() {
    /* 1. top bar text */
    var topBar = document.getElementById('top-bar');
    if (topBar) topBar.textContent = T.bar;

    /* 2. break period only: form line and final sections */
    if (state === 'break') {
      var note = document.getElementById('form-note');            /* small grey line under the form heading */
      if (note && T.form) note.textContent = T.form;

      var ch = document.getElementById('cta-heading');            /* outdoor + roofing final section (other pages have no #cta-heading / #cta-lead) */
      var cl = document.getElementById('cta-lead');
      if (ch) {
        var key = ch.getAttribute('data-xmas-cta');
        if (key && T.ctaHead[key]) ch.textContent = T.ctaHead[key];
        if (cl && key && T.ctaHead[key]) { cl.textContent = T.ctaLead; cl.hidden = false; }
      }
    }

    /* 2b. from 16 Dec: response-time promises (so we never overpromise before or during the break) */
    if (softenPromises) {
      var pr = document.getElementById('form-promise');           /* line under the Submit button */
      if (pr && TB.promise) pr.textContent = TB.promise;

      /* 2a. every other "2 business hours / 48 hours" promise in the visible page text.
         Only exact response-time sentences are replaced; meta tags, scripts and structured data are not touched. */
      var SLOWER = TB.slower;
      var RULES = [
        [/ and we['\u2019]ll be in touch as soon as we can during business hours, with a written quote within 48 hours\./g, '. ' + SLOWER + '.'],
        [/, a call as soon as we can during business hours, and a written quote within 48 hours\./g, '. ' + SLOWER + '.'],
        [/We['\u2019]ll be in touch (?:within 2 business hours|as soon as we can during business hours), with a written quote within 48 hours\./g, SLOWER + '.']
      ];
      try {
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
          acceptNode: function (n) {
            var p = n.parentNode && n.parentNode.nodeName;
            if (p === 'SCRIPT' || p === 'STYLE' || p === 'NOSCRIPT' || p === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
            return /48 hours/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          }
        });
        var nodes = [], nd;
        while ((nd = walker.nextNode())) nodes.push(nd);
        nodes.forEach(function (n) {
          var v = n.nodeValue;
          for (var i = 0; i < RULES.length; i++) v = v.replace(RULES[i][0], RULES[i][1]);
          if (v !== n.nodeValue) n.nodeValue = v;
        });
      } catch (e) { /* leave the page's own wording */ }
    }

    /* 3. styles (sticky top bar on desktop, bottom bar on mobile) */
    var css = ''
      + '#xmas-bar{display:none}'
      + '@media (min-width:768px){'
      +   'html.xmas-on #top-bar{position:sticky;top:0;z-index:101;box-sizing:border-box;height:36px;padding:0 16px;line-height:36px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.1em}'
      +   'html.xmas-on .site-header{top:36px !important}'                      /* header sits directly under the bar, one unit */
      +   'html.xmas-on .hero2-grid > div:first-child{top:166px !important}'    /* was 130px: +36px for the bar */
      +   'html.xmas-on #jobBriefCard{scroll-margin-top:128px !important}'      /* was 92px: +36px for the bar */
      + '}'
      + '@media (max-width:767.98px){'
      +   '#xmas-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;position:fixed;left:0;right:0;bottom:0;z-index:190;'
      +     'box-sizing:border-box;background:#0c0d0f;border-top:2px solid #e7161f;color:#fff;padding:7px 12px calc(7px + env(safe-area-inset-bottom));font-family:inherit}'
      +   '#xmas-bar .xb-msg{flex:1;min-width:0;font-size:.74rem;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      +   '#xmas-bar .xb-btn{flex:none;background:#e7161f;color:#fff;border:0;border-radius:6px;padding:8px 14px;font-size:.78rem;font-weight:700;letter-spacing:.03em;text-transform:uppercase;text-decoration:none;cursor:pointer}'
      +   '@media (max-width:360px){#xmas-bar .xb-msg{font-size:.66rem}#xmas-bar .xb-btn{padding:8px 9px;font-size:.74rem}}'
      +   '#xmas-bar.xb-hide,body.modal-open #xmas-bar{display:none !important}'
      + '}';
    var style = document.createElement('style');
    style.id = 'xmas-style';
    style.appendChild(document.createTextNode(css));
    document.head.appendChild(style);
    document.documentElement.classList.add('xmas-on');

    /* 4. mobile bottom bar */
    var bar = document.createElement('div');
    bar.id = 'xmas-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Christmas opening notice');
    var msg = document.createElement('span'); msg.className = 'xb-msg'; msg.textContent = T.mobile;
    var btn = document.createElement('a'); btn.className = 'xb-btn'; btn.href = '#'; btn.textContent = BUTTON_LABEL;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      // exactly what the "Get a Rough Estimate" buttons do: opens the estimator
      try { if (typeof fireRedTrackClick === 'function') fireRedTrackClick(); } catch (x) {}
      if (typeof openQuoteModal === 'function') openQuoteModal('xmas_sticky_bar');
    });
    bar.appendChild(msg); bar.appendChild(btn);
    document.body.appendChild(bar);

    /* 5. keep clear of the existing call bar, leave room at the bottom of the page */
    var mq = window.matchMedia('(max-width: 767.98px)');
    function layout() {
      if (!mq.matches) { bar.style.bottom = ''; document.body.style.paddingBottom = ''; return; }
      var mb = document.querySelector('.mobile-bar');
      var mbH = (mb && getComputedStyle(mb).display !== 'none') ? mb.offsetHeight : 0;
      bar.style.bottom = mbH + 'px';
      document.body.style.paddingBottom = (mbH + bar.offsetHeight + 8) + 'px';
    }
    layout();
    window.addEventListener('resize', layout);
    window.addEventListener('orientationchange', layout);
    window.addEventListener('load', layout);

    /* 6. never sit on top of the hero form: hide the bar while the form is on screen */
    var card = document.getElementById('jobBriefCard');
    if (card && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        bar.classList.toggle('xb-hide', entries[0].isIntersecting);
      }, { threshold: 0 }).observe(card);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();