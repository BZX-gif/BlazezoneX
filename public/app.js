/* BlazeZoneX — progressive enhancement (CSP-safe: no inline script needed) */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----- Route announcer: tells screen readers which page loaded after an SPA swap ----- */
  var routeLive = document.getElementById('route-live');
  if (!routeLive) {
    routeLive = document.createElement('p');
    routeLive.id = 'route-live';
    routeLive.className = 'route-live';
    routeLive.setAttribute('role', 'status');
    routeLive.setAttribute('aria-live', 'polite');
    routeLive.setAttribute('aria-atomic', 'true');
    document.body.appendChild(routeLive);
  }
  function announceRoute(title) {
    if (routeLive) routeLive.textContent = title ? title + ' loaded' : 'Page loaded';
  }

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

  /* ----- Instant navigation: hover prefetch + fetch/swap + skeletons ----- */
  var main = document.getElementById('content');
  var navCache = new Map();
  var navToken = 0;
  var NAV_TTL = 20000, NAV_MAX = 12, MAX_PREFETCH = 2;
  var inFlight = 0;
  var conn = navigator.connection || {};
  var saveData = !!conn.saveData || /2g/.test(conn.effectiveType || '');
  var canHover = !window.matchMedia || window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function cachedPage(fetchKey) {
    var hit = navCache.get(fetchKey);
    if (!hit) return null;
    if (Date.now() - hit.at > NAV_TTL) { navCache.delete(fetchKey); return null; }
    return hit.promise;
  }

  function fetchPage(fetchKey) {
    inFlight++;
    var promise = fetch(fetchKey, { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.text().then(function (html) {
        return { html: html, redirected: res.redirected, finalUrl: res.url };
      });
    }).then(function (page) {
      inFlight--;
      return page;
    }, function (err) {
      inFlight--;
      // Never retain rejected promises: a transient failure must not poison the URL.
      var hit = navCache.get(fetchKey);
      if (hit && hit.promise === promise) navCache.delete(fetchKey);
      throw err;
    });
    navCache.set(fetchKey, { at: Date.now(), promise: promise });
    return promise;
  }

  function isDocLink(a) {
    if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download') || a.hasAttribute('data-search-open')) return null;
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || href.indexOf('mailto:') === 0) return null;
    var url;
    try { url = new URL(a.href, location.href); } catch (e) { return null; }
    if (url.origin !== location.origin) return null;
    if (url.pathname === location.pathname && url.search === location.search) return null;
    return url.pathname + url.search + url.hash;
  }

  function prefetch(key) {
    if (saveData || inFlight >= MAX_PREFETCH) return;
    var fetchKey = key.split('#')[0];
    if (cachedPage(fetchKey)) return;
    if (navCache.size >= NAV_MAX) navCache.delete(navCache.keys().next().value);
    fetchPage(fetchKey).catch(function () {});
  }

  function skeleton() {
    if (!main || main.querySelector('.skel-wrap')) return;
    main.setAttribute('aria-busy', 'true');
    main.innerHTML = '<div class="skel-wrap" aria-hidden="true">' +
      '<div class="skel skel-title"></div><div class="skel skel-line"></div><div class="skel skel-line short"></div>' +
      '<div class="skel-grid"><div class="skel skel-card"></div><div class="skel skel-card"></div><div class="skel skel-card"></div></div></div>';
  }

  function swapPage(html, url) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var fresh = doc.getElementById('content');
    if (!fresh) { location.href = url; return; }
    var apply = function () {
      main.innerHTML = fresh.innerHTML;
      main.removeAttribute('aria-busy');
      document.title = doc.title;
      if (doc.body) { document.body.className = doc.body.className; document.body.setAttribute('data-page', doc.body.getAttribute('data-page') || 'home'); }
      var metaDesc = document.querySelector('meta[name=description]'), nextDesc = doc.querySelector('meta[name=description]');
      if (metaDesc && nextDesc) metaDesc.setAttribute('content', nextDesc.getAttribute('content') || '');
      var liveAccount = document.querySelector('.account'), nextAccount = doc.querySelector('.account');
      if (liveAccount && nextAccount) liveAccount.innerHTML = nextAccount.innerHTML;
      var liveTools = document.querySelector('.header-tools'), nextTools = doc.querySelector('.header-tools');
      if (liveTools && nextTools) liveTools.innerHTML = nextTools.innerHTML;
      if (searchDialog && searchDialog.open) searchDialog.close();
      syncRoleFields(main);
      syncFormatPickers(main);
      var live = document.querySelectorAll('.site-nav a[href]');
      var next = {};
      [].forEach.call(doc.querySelectorAll('.site-nav a.current[href]'), function (a) { next[a.getAttribute('href')] = 1; });
      [].forEach.call(live, function (a) {
        if (next[a.getAttribute('href')]) { a.classList.add('current'); a.setAttribute('aria-current', 'page'); }
        else { a.classList.remove('current'); a.removeAttribute('aria-current'); }
      });
      var heading = main.querySelector('h1');
      var label = (heading && heading.textContent || '').replace(/\s+/g, ' ').trim();
      if (location.hash) {
        var target = document.querySelector(location.hash);
        if (target) {
          target.scrollIntoView();
          // Deep links still need programmatic focus or the hash target is invisible to AT.
          if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
          target.focus({ preventScroll: true });
          announceRoute(label);
          return;
        }
      }
      window.scrollTo(0, 0);
      // Focus the landmark (not the h1) so the page title and landmark are both announced.
      main.focus({ preventScroll: true });
      announceRoute(label);
    };
    if (document.startViewTransition && !reduce) document.startViewTransition(apply);
    else apply();
  }

  function navigate(key, push) {
    var token = ++navToken;
    var fetchKey = key.split('#')[0];
    var wait = setTimeout(skeleton, 130);
    var entry = cachedPage(fetchKey) || fetchPage(fetchKey);
    entry.then(function (page) {
      clearTimeout(wait);
      if (token !== navToken) return;
      if (page.redirected) { location.href = page.finalUrl; return; }
      if (push) history.pushState({}, '', key);
      swapPage(page.html, key);
    }).catch(function () {
      clearTimeout(wait);
      location.href = key;
    });
  }

  /* ----- Organizer fields visibility on signup (role select) ----- */
  function syncRoleFields(scope) {
    var sel = (scope || document).querySelector('select[name=role]');
    var rf = (scope || document).querySelector('.role-fields');
    if (sel && rf) {
      rf.hidden = sel.value !== 'organizer';
      var orgInput = rf.querySelector('input[name=org_name]');
      if (orgInput) orgInput.required = sel.value === 'organizer';
    }
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('select[name=role]')) syncRoleFields(e.target.form || document);
  });

  /* ----- Network command search (Ctrl/Command + K) ----- */
  var searchDialog = document.getElementById('search-dialog');
  var searchInput = document.getElementById('command-q');
  var searchResults = searchDialog && searchDialog.querySelector('[data-search-results]');
  var initialSearchMarkup = searchResults ? searchResults.innerHTML : '';
  var searchTimer = null, searchSequence = 0, searchAbort = null;

  function openSearch() {
    if (!searchDialog) { location.href = '/search'; return; }
    if (header) header.removeAttribute('data-nav');
    if (!searchDialog.open) {
      if (typeof searchDialog.showModal === 'function') searchDialog.showModal();
      else searchDialog.setAttribute('open', '');
    }
    if (searchInput) { searchInput.focus(); searchInput.select(); }
  }
  function closeSearch() {
    if (!searchDialog) return;
    if (typeof searchDialog.close === 'function') searchDialog.close();
    else searchDialog.removeAttribute('open');
  }
  function makeSearchLink(item) {
    var a = document.createElement('a');
    a.className = 'instant-result';
    a.href = item.url;
    var copy = document.createElement('span');
    var title = document.createElement('b'), meta = document.createElement('small');
    title.textContent = item.title; meta.textContent = item.meta;
    copy.appendChild(title); copy.appendChild(meta); a.appendChild(copy);
    if (item.badge) { var badge = document.createElement('em'); badge.textContent = item.badge; a.appendChild(badge); }
    return a;
  }
  function renderInstant(data) {
    if (!searchResults) return;
    searchResults.textContent = '';
    var labels = { tournaments: 'Tournaments', squads: 'Squads', players: 'Players', organizers: 'Organizers', guides: 'Guides & tools' };
    var count = 0;
    Object.keys(labels).forEach(function (kind) {
      var rows = data.groups && data.groups[kind];
      if (!rows || !rows.length) return;
      var section = document.createElement('section'), heading = document.createElement('h3');
      heading.textContent = labels[kind]; section.appendChild(heading);
      rows.forEach(function (item) { section.appendChild(makeSearchLink(item)); count++; });
      searchResults.appendChild(section);
    });
    if (!count) {
      var empty = document.createElement('p'); empty.className = 'search-hint';
      empty.textContent = 'No public matches. Press Enter to try the full search or check the spelling.';
      searchResults.appendChild(empty);
    } else {
      var all = document.createElement('a'); all.className = 'instant-all';
      all.href = '/search?q=' + encodeURIComponent(data.q); all.textContent = 'See all results for “' + data.q + '” →';
      searchResults.appendChild(all);
    }
  }
  function runInstantSearch() {
    if (!searchInput || !searchResults || !window.fetch) return;
    var q = searchInput.value.trim();
    if (searchAbort) searchAbort.abort();
    if (q.length < 2) { searchResults.innerHTML = initialSearchMarkup; return; }
    var sequence = ++searchSequence;
    searchAbort = window.AbortController ? new AbortController() : null;
    searchResults.innerHTML = '<p class="search-hint">Searching the public network…</p>';
    fetch('/api/search?q=' + encodeURIComponent(q), { credentials: 'same-origin', signal: searchAbort ? searchAbort.signal : undefined })
      .then(function (res) { if (!res.ok) throw new Error('search'); return res.json(); })
      .then(function (data) { if (sequence === searchSequence && searchInput.value.trim() === data.q) renderInstant(data); })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        if (sequence === searchSequence) searchResults.innerHTML = '<p class="search-hint">Instant search is unavailable. Press Enter for full search.</p>';
      });
  }
  document.addEventListener('click', function (e) {
    var opener = e.target.closest ? e.target.closest('[data-search-open]') : null;
    if (opener) { e.preventDefault(); openSearch(); return; }
    if (e.target.closest && e.target.closest('[data-search-close]')) { e.preventDefault(); closeSearch(); return; }
    if (searchDialog && e.target === searchDialog) {
      var rect = searchDialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeSearch();
    }
    if (searchDialog && e.target.closest && e.target.closest('.instant-results a')) closeSearch();
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  });
  if (searchInput) searchInput.addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(runInstantSearch, 160); });

  /* ----- Native share with credential-free clipboard fallback ----- */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve) {
      var ta = document.createElement('textarea'); ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (err) {}
      document.body.removeChild(ta); resolve();
    });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-share-path]') : null;
    if (!btn) return;
    var path = btn.getAttribute('data-share-path') || '';
    if (path.charAt(0) !== '/' || path.charAt(1) === '/') return;
    var url = location.origin + path, title = btn.getAttribute('data-share-title') || document.title;
    var label = btn.querySelector('span'), original = label ? label.textContent : '';
    var done = function (message) { if (label) { label.textContent = message; setTimeout(function () { label.textContent = original; }, 1800); } };
    if (navigator.share) navigator.share({ title: title, text: title + ' on BlazeZoneX', url: url }).then(function () { done('Shared'); }, function (err) { if (!err || err.name !== 'AbortError') copyText(url).then(function () { done('Link copied'); }); });
    else copyText(url).then(function () { done('Link copied'); }, function () { done('Copy unavailable'); });
  });

  /* ----- Temporary Example Lab: prefill for review only, never submit ----- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-example-target]') : null;
    if (btn) {
      var target = null;
      try { target = main && main.querySelector(btn.getAttribute('data-example-target')); } catch (err) {}
      var valid = target && !target.closest('.example-lab') && !target.disabled && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !/^(hidden|password|file|submit|button|checkbox|radio)$/.test(target.type || '');
      if (!valid) { announceExample(btn, 'Open or sign in to the real form on this page before using this template.'); return; }
      var closed = target.closest('details:not([open])'); if (closed) closed.open = true;
      target.value = btn.getAttribute('data-example-value') || '';
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      target.focus(); target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      announceExample(btn, 'Example inserted into the real form. Replace every sample detail, review, then submit only when ready.');
      return;
    }
    var jump = e.target.closest ? e.target.closest('a[href="#example-lab"]') : null;
    if (jump) { var lab = document.querySelector('.example-lab details'); if (lab) lab.open = true; }
  });
  function announceExample(btn, message) {
    var lab = btn.closest('.example-lab'); if (!lab) return;
    var status = lab.querySelector('[data-example-status]');
    if (!status) { status = document.createElement('p'); status.className = 'example-status'; status.setAttribute('role', 'status'); status.setAttribute('data-example-status', ''); lab.querySelector('.example-body').appendChild(status); }
    status.textContent = message;
  }

  /* ----- Official tournament format summary (Solo / Duo / Squad) ----- */
  var FORMAT_COPY = {
    'Solo:solo': ['48 players · individual', 'Official 48-player custom lobby · fixed capacity'],
    'Duo:teams': ['24 duo teams · team name + 2 players', '48-player lobby · captains register a duo name + 1 teammate'],
    'Duo:random': ['48 players · Open for random (auto duo groups)', 'No team name needed · individual signups auto-pair into duos of 2'],
    'Squad:teams': ['12 squad teams · team name + 4 players', '48-player lobby · captains register a squad name + 3 teammates'],
    'Squad:random': ['48 players · Open for random (auto squad groups)', 'No team name needed · individual signups auto-group into squads of 4']
  };
  function syncFormatPickers(scope) {
    var pickers = (scope || document).querySelectorAll('[data-format-picker]');
    [].forEach.call(pickers, function (picker) {
      var modeSel = picker.querySelector('select[name=mode]');
      var entrySel = picker.querySelector('[data-entry-select]');
      var wrap = picker.querySelector('[data-entry-wrap]');
      var summary = picker.querySelector('[data-format-summary]');
      if (!modeSel || !summary) return;
      var mode = modeSel.value || 'Solo';
      var entry = mode === 'Solo' ? 'solo' : ((entrySel && entrySel.value) || 'teams');
      if (wrap) wrap.hidden = mode === 'Solo';
      var copy = FORMAT_COPY[mode + ':' + entry] || FORMAT_COPY['Solo:solo'];
      summary.setAttribute('data-mode', mode);
      summary.setAttribute('data-entry', entry);
      var title = summary.querySelector('[data-format-title]');
      var sub = summary.querySelector('[data-format-sub]');
      if (title) title.textContent = copy[0];
      if (sub) sub.textContent = copy[1];
    });
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.closest && e.target.closest('[data-format-picker]')) syncFormatPickers(e.target.form || document);
  });

  if (main && window.fetch && window.DOMParser) {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      var key = isDocLink(a);
      if (!key) return;
      e.preventDefault();
      if (header) header.removeAttribute('data-nav');
      navigate(key, true);
    });
    if (canHover && !saveData) {
      var intent = null, intentLink = null;
      var clearIntent = function () {
        if (intent) clearTimeout(intent);
        intent = null; intentLink = null;
      };
      document.addEventListener('mouseover', function (e) {
        var a = e.target.closest ? e.target.closest('a[href]') : null;
        if (a === intentLink) return;
        clearIntent();
        var key = isDocLink(a);
        if (!key || a.hasAttribute('data-no-prefetch')) return;
        intentLink = a;
        intent = setTimeout(function () { intent = null; prefetch(key); }, 90);
      });
      document.addEventListener('mouseout', function (e) {
        if (intentLink && (e.target === intentLink || (intentLink.contains && intentLink.contains(e.target)))) clearIntent();
      });
      document.addEventListener('focusin', function (e) {
        var a = e.target.closest ? e.target.closest('a[href]') : null;
        var key = isDocLink(a);
        if (key) prefetch(key);
      });
    }
    document.addEventListener('submit', function () { navCache.clear(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) navCache.clear(); });
    window.addEventListener('popstate', function () {
      navigate(location.pathname + location.search + location.hash, false);
    });
    syncRoleFields(document);
    syncFormatPickers(document);
  }

  syncFormatPickers(document);

  /* ----- Tap-to-copy (tournament & room codes) ----- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!b) return;
    var text = b.getAttribute('data-copy');
    if (!text) return;
    var restore = b.textContent;
    var done = function () {
      b.textContent = 'Copied!';
      b.classList.add('copied');
      announceRoute('Copied to clipboard');
      setTimeout(function () { b.textContent = restore; b.classList.remove('copied'); }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    } else {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) {}
      document.body.removeChild(ta);
      done();
    }
  });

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
  var clockTimer = null;
  function tick() {
    var now = Date.now();
    for (var i = 0; i < clocks.length; i++) {
      var el = clocks[i];
      var at = Number(el.getAttribute('data-cd')) || 0;
      var away = at - now;
      if (!at || away < -86400000 || away > 1209600000) continue;
      var label = el.getAttribute('data-cd-label') || 'starts';
      var next = away > 0 ? label + ' in ' + fmt(away) : 'live now';
      if (el.textContent !== next) el.textContent = next;
      if (!el.classList.contains('cd')) el.classList.add('cd');
      if (away > 0 && away < 86400000 && !el.classList.contains('soon')) el.classList.add('soon');
    }
  }
  function syncClocks() {
    collect(); tick();
    if (clocks.length && !clockTimer) clockTimer = setInterval(tick, 1000);
    else if (!clocks.length && clockTimer) { clearInterval(clockTimer); clockTimer = null; }
  }
  syncClocks();
  if (window.MutationObserver) {
    var refresh = null;
    new MutationObserver(function (mutations) {
      // Countdown/copy text updates are text-node childList mutations; only real
      // element insertions (SPA swap, dynamic UI) require re-collecting clocks.
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node.nodeType === 1 && node.tagName !== 'TEXTAREA') {
            clearTimeout(refresh);
            refresh = setTimeout(syncClocks, 120);
            return;
          }
        }
      }
    }).observe(main || document.body, { childList: true, subtree: true });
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

  /* ----- Confirm destructive actions ----- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button.danger, .btn-sm.danger') : null;
    if (!btn) return;
    var form = btn.closest('form');
    if (!form) return;
    var label = (btn.textContent || '').toLowerCase();
    if (form.classList.contains('danger') && /delete (squad|tournament)/.test(label)) {
      var box = form.querySelector('input[name="confirm"]');
      if (box && !box.checked) return; // let native required validation prompt first
      var what = /tournament/.test(label) ? 'this tournament and ALL of its matches, teams, registrations, room credentials and scores' : 'this squad, its members and pending requests';
      if (!window.confirm('Permanently delete ' + what + '? This cannot be undone.')) {
        e.preventDefault();
      }
      return;
    }
    if (!form.classList.contains('inline')) return;
    if (/leave|remove|reject|cancel registration|withdraw|delete|revoke/.test(label) && !window.confirm('Are you sure? This action cannot be undone.')) {
      e.preventDefault();
    }
  });
})();
