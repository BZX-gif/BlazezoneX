/* BlazeZoneX — progressive enhancement (CSP-safe: no inline script needed) */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----- Mobile navigation drawer ----- */
  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('.nav-toggle');
  if (header && toggle) {
    toggle.addEventListener('click', function () {
      var open = header.toggleAttribute('data-nav');
      toggle.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.hasAttribute('data-nav')) {
        header.removeAttribute('data-nav');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });
  }

  /* ----- Sticky header shadow on scroll (rAF-throttled) ----- */
  if (header) {
    var ticking = false;
    var onScroll = function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        if (window.scrollY > 8) header.setAttribute('data-scrolled', '');
        else header.removeAttribute('data-scrolled');
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ----- Password reveal toggles ----- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-pw]') : null;
    if (!btn) return;
    var input = document.getElementById(btn.getAttribute('data-pw'));
    if (!input) return;
    var revealing = input.type === 'password';
    input.type = revealing ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(revealing));
    btn.textContent = revealing ? 'Hide' : 'Show';
    btn.setAttribute('aria-label', revealing ? 'Hide password' : 'Show password');
  });

  /* ----- Live countdowns on <time data-cd="epoch-ms"> ----- */
  var clocks = [];
  function collect() {
    clocks = [].slice.call(document.querySelectorAll('time[data-cd]'));
  }
  function fmt(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var d = Math.floor(s / 86400); s -= d * 86400;
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm ' + s + 's';
    return s + 's';
  }
  function tick() {
    var now = Date.now();
    for (var i = 0; i < clocks.length; i++) {
      var el = clocks[i];
      var at = Number(el.getAttribute('data-cd')) || 0;
      var away = at - now;
      if (!at || away < -86400000 || away > 1209600000) continue; /* untouched if > 14 days out */
      var label = el.getAttribute('data-cd-label') || 'starts';
      el.textContent = away > 0 ? label + ' in ' + fmt(away) : 'live now';
      el.classList.add('cd');
      if (away > 0 && away < 86400000) el.classList.add('soon');
    }
  }
  collect(); tick();
  if (clocks.length) setInterval(tick, 1000);
  if (window.MutationObserver) {
    var refresh = null;
    new MutationObserver(function () {
      clearTimeout(refresh);
      refresh = setTimeout(function () { collect(); tick(); }, 200);
    }).observe(document.getElementById('content') || document.body, { childList: true });
  }

  /* ----- Forms: prevent double submits, show busy state ----- */
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.querySelector || form.hasAttribute('data-busy')) { e.preventDefault(); return; }
    form.setAttribute('data-busy', '');
    var btn = form.querySelector('button:not([type=button]):not(.pw-toggle)');
    if (btn) {
      btn.setAttribute('data-label', btn.textContent);
      btn.textContent = btn.getAttribute('data-wait') || 'Working…';
      btn.disabled = true;
      setTimeout(function () { btn.disabled = false; }, 4000);
    }
  });

  /* ----- Success notices: subtle auto-dismiss (stays if focused) ----- */
  var note = document.querySelector('.notice[role="status"]');
  if (note && !reduce) {
    note.addEventListener('mouseenter', function () { note.setAttribute('data-keep', ''); });
    setTimeout(function () {
      if (note.hasAttribute('data-keep')) return;
      note.style.transition = 'opacity .5s, transform .5s';
      note.style.opacity = '0';
      note.style.transform = 'translateY(-6px)';
      setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 550);
    }, 6000);
  }

  /* ----- Confirm destructive inline actions (leave / remove / cancel) ----- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button.danger, .btn-sm.danger') : null;
    if (!btn || btn.closest('form.inline') === null) return;
    var label = (btn.textContent || '').toLowerCase();
    if (/leave|remove|reject|cancel registration/.test(label) && !window.confirm('Are you sure? This action cannot be undone.')) {
      e.preventDefault();
    }
  });
})();
