/*!
 * JT Handyman Solutionz – Christmas wording for thank-you-quote.html
 * Same Melbourne-time dates as js/christmas-notice.js. Edit dates / wording here only.
 *   up to 15 Dec 2026        -> page's normal wording (untouched)
 *   16 – 17 Dec 2026         -> "Tradies on break from 18 Dec, office still looking after enquiries"
 *   18 Dec 2026 – 3 Jan 2027 -> "Tradies on break until 3 Jan, office still looking after enquiries"
 *   from 4 Jan 2027          -> normal wording again (script does nothing)
 * Only changes #ty-lede and #ty-step2. Does not touch the tracking script on the page.
 */
(function () {
  'use strict';
  var TZ = 'Australia/Melbourne';
  var LAST_DAYS_FROM = '2026-12-16';
  var CLOSED_FROM    = '2026-12-18';
  var CLOSED_UNTIL   = '2027-01-03';

  var TEXT = {
    lastdays: {
      lede:  'We&rsquo;ve got your job brief. Our tradies are on a break from 18 Dec, but our office team is still looking after enquiries, so we&rsquo;ll be in touch. Quotes may be slower over the break.',
      step2: '<strong>We contact you.</strong> Our office team is looking after enquiries over the break, so we&rsquo;ll be in touch. Quotes may be slower than usual.'
    },
    closed: {
      lede:  'We&rsquo;ve got your job brief. Our tradies are on a break until 3 Jan, but our office team is still looking after enquiries, so we&rsquo;ll be in touch. Quotes may be slower over the break.',
      step2: '<strong>We contact you.</strong> Our office team is looking after enquiries over the break, so we&rsquo;ll be in touch. Quotes may be slower than usual.'
    }
  };

  /* ===== TEST-DATE OVERRIDE (delete this block after the break; same switch as the other pages) =====
   * Add ?xmas=2026-12-16 (or 12-20, or 2027-01-05) to the thank-you page URL to preview. ?xmas=reset clears it. */
  var TEST = (function () {
    try {
      var m = /[?&]xmas=([^&#]*)/.exec(location.search);
      if (m) {
        if (m[1] === 'reset') { sessionStorage.removeItem('jt_xmas_test'); return null; }
        if (/^\d{4}-\d{2}-\d{2}$/.test(m[1])) { sessionStorage.setItem('jt_xmas_test', m[1]); return m[1]; }
      }
      return sessionStorage.getItem('jt_xmas_test');
    } catch (e) { return null; }
  })();
  /* ===== END TEST-DATE OVERRIDE ===== */

  var today = TEST || new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  var state = null;
  if (today >= LAST_DAYS_FROM && today < CLOSED_FROM) state = 'lastdays';
  else if (today >= CLOSED_FROM && today <= CLOSED_UNTIL) state = 'closed';
  if (!state) return;

  function run() {
    var lede = document.getElementById('ty-lede'); if (lede) lede.innerHTML = '<strong>' + TEXT[state].lede + '</strong>';
    var s2 = document.getElementById('ty-step2'); if (s2) s2.innerHTML = TEXT[state].step2;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();