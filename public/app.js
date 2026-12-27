/* BlazeZoneX — progressive enhancement (CSP-safe: no inline script needed) */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NAV_TIMEOUT = 10000, SEARCH_TIMEOUT = 6000, INTEL_TIMEOUT = 12000;
  var intelligenceAbort = null, intelligenceSequence = 0;

  /* Every client request gets a deadline and, where supported, an abort signal.
     A race alone would still leave the socket open; aborting also releases the
     underlying fetch. External signals (stale searches) are forwarded. */
  function requestWithDeadline(url, options, timeoutMs, parse) {
    var source = options || {}, settings = {}, key;
    for (key in source) if (Object.prototype.hasOwnProperty.call(source, key)) settings[key] = source[key];
    var controller = window.AbortController ? new window.AbortController() : null;
    var externalSignal = source.signal, onExternalAbort = null;
    if (controller) {
      settings.signal = controller.signal;
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else if (externalSignal.addEventListener) {
          onExternalAbort = function () { controller.abort(); };
          externalSignal.addEventListener('abort', onExternalAbort);
        }
      }
    }
    var timer = null;
    var request = Promise.resolve().then(function () { return fetch(url, settings); }).then(parse);
    var deadline = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        var error = new Error('Request timed out');
        error.name = 'TimeoutError';
        reject(error);
        if (controller) controller.abort();
      }, timeoutMs);
    });
    var cleanup = function () {
      clearTimeout(timer);
      if (externalSignal && onExternalAbort && externalSignal.removeEventListener) externalSignal.removeEventListener('abort', onExternalAbort);
    };
    return Promise.race([request, deadline]).then(function (value) { cleanup(); return value; }, function (err) { cleanup(); throw err; });
  }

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

  /* ----- Arena hosts: Aanya (welcome), Zara (tournaments), Meera (squads & rankings) -----
     The dock is rendered once by the shell (outside <main>) with all host data in a
     <template>; here we only re-greet on route changes, deal a fresh line on every
     appearance, and honour Hide until the visitor moves to a new section. */
  var arenaHostState = { hostId: '', context: '', data: null, dismissedFor: '', pickedFor: '' };
  function arenaHostStore(read) {
    try { return read ? window.sessionStorage.getItem('bzx-host-dismissed') || '' : ''; } catch (e) { return ''; }
  }
  function arenaHostSetDismissed(context) {
    arenaHostState.dismissedFor = context;
    try { if (context) window.sessionStorage.setItem('bzx-host-dismissed', context); else window.sessionStorage.removeItem('bzx-host-dismissed'); } catch (e) {}
  }
  function arenaHostData() {
    if (arenaHostState.data) return arenaHostState.data;
    var tpl = document.querySelector('[data-arena-host-data]');
    if (!tpl) return null;
    try {
      var raw = (tpl.content ? tpl.content.textContent : tpl.textContent) || '';
      raw = raw.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      var parsed = JSON.parse(raw);
      arenaHostState.data = parsed && parsed.hosts ? parsed : null;
    } catch (e) { arenaHostState.data = null; }
    return arenaHostState.data;
  }
  function arenaHostContext(pathname) {
    var clean = String(pathname || '/').split('?')[0].split('#')[0] || '/';
    if (clean.length > 1 && clean.charAt(clean.length - 1) === '/') clean = clean.slice(0, -1);
    if (/^\/(admin|organizer|login|signup)(\/|$)/.test(clean)) return { context: 'hidden', hostId: 'aanya', hidden: true };
    if (clean === '/') return { context: 'home', hostId: 'aanya' };
    if (clean.indexOf('/tournaments/') === 0) return { context: 'tournament', hostId: 'zara' };
    if (clean === '/tournaments') return { context: 'tournaments', hostId: 'zara' };
    if (clean.indexOf('/squads') === 0) return { context: 'squads', hostId: 'meera' };
    if (clean.indexOf('/rankings') === 0) return { context: 'rankings', hostId: 'meera' };
    if (clean.indexOf('/community') === 0) return { context: 'community', hostId: 'aanya' };
    if (clean.indexOf('/dashboard') === 0) return { context: 'dashboard', hostId: 'aanya' };
    return { context: 'other', hostId: 'meera' };
  }
  function arenaHostFill(line, name) { return String(line).split('{name}').join(name || 'Sir'); }
  function arenaHostLine(host, context, name, avoid) {
    var pool = (host.lines && host.lines[context]) || [];
    var choices = pool.length ? pool : ((host.lines && host.lines.other) || []);
    if (!choices.length) return '';
    var pick = choices[Math.floor(Math.random() * choices.length)];
    if (choices.length > 1 && avoid) {
      var guard = 0;
      while (arenaHostFill(pick, name) === avoid && guard++ < 8) pick = choices[Math.floor(Math.random() * choices.length)];
      if (arenaHostFill(pick, name) === avoid) {
        for (var i = 0; i < choices.length; i++) if (arenaHostFill(choices[i], name) !== avoid) { pick = choices[i]; break; }
      }
    }
    return arenaHostFill(pick, name);
  }
  function arenaHostAnimate(dock) {
    if (!dock || reduce) return;
    dock.classList.remove('is-showing');
    void dock.offsetWidth;
    dock.classList.add('is-showing');
  }
  function renderArenaHost(hostId, context, fresh) {
    var dock = document.querySelector('[data-arena-host]');
    var data = arenaHostData();
    if (!dock || !data || !data.hosts[hostId]) return false;
    var host = data.hosts[hostId];
    var name = dock.getAttribute('data-host-user') || '';
    var card = dock.querySelector('[data-host-card]');
    var photo = dock.querySelector('[data-host-photo]');
    var lineEl = dock.querySelector('[data-host-line]');
    if (photo) {
      var version = data.versions && data.versions[host.image];
      photo.setAttribute('src', '/' + host.image + (version ? '?v=' + version : ''));
      photo.setAttribute('alt', host.alt || '');
      if (host.width) photo.setAttribute('width', host.width);
      if (host.height) photo.setAttribute('height', host.height);
    }
    if (card) card.setAttribute('data-host-accent', host.id);
    var nameEl = dock.querySelector('[data-host-name]'), roleEl = dock.querySelector('[data-host-role]');
    if (nameEl) nameEl.textContent = host.name;
    if (roleEl) roleEl.textContent = host.role;
    if (lineEl && fresh) lineEl.textContent = arenaHostLine(host, context, name, lineEl.textContent);
    [].forEach.call(dock.querySelectorAll('[data-host-pick]'), function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-host-pick') === hostId));
    });
    dock.setAttribute('data-host-context', context);
    arenaHostState.hostId = hostId;
    arenaHostState.context = context;
    return true;
  }
  function syncArenaHost(opts) {
    var dock = document.querySelector('[data-arena-host]');
    if (!dock) return;
    var reopen = document.querySelector('[data-host-show]');
    if (!arenaHostData()) return; /* leave the server-rendered greeting untouched */
    var route = arenaHostContext(location.pathname);
    if (route.hidden) {
      dock.hidden = true;
      if (reopen) reopen.hidden = true;
      arenaHostState.context = 'hidden';
      return;
    }
    if (!arenaHostState.dismissedFor) arenaHostState.dismissedFor = arenaHostStore(true);
    /* A host the visitor picked by hand stays for that section (even through
       Hide → reopen); moving to a new section hands over to its own host. */
    var routeHost = route.hostId;
    if (arenaHostState.context === route.context && arenaHostState.pickedFor === route.context &&
        arenaHostState.hostId && arenaHostState.data.hosts[arenaHostState.hostId]) routeHost = arenaHostState.hostId;
    var changed = arenaHostState.context !== route.context || arenaHostState.hostId !== routeHost;
    var fresh = !!(opts && opts.fresh) || changed || !arenaHostState.context;
    renderArenaHost(routeHost, route.context, fresh);
    if (arenaHostState.dismissedFor === route.context) {
      dock.hidden = true;
      if (reopen) {
        reopen.hidden = false;
        var current = arenaHostState.data.hosts[arenaHostState.hostId];
        reopen.textContent = 'Meet ' + (current ? current.name : 'your host');
      }
      return;
    }
    dock.hidden = false;
    if (reopen) reopen.hidden = true;
    if (fresh) arenaHostAnimate(dock);
  }
  document.addEventListener('click', function (e) {
    var dock = document.querySelector('[data-arena-host]');
    if (!dock || !e.target.closest) return;
    var next = e.target.closest('[data-host-next]');
    var hide = e.target.closest('[data-host-hide]');
    var pick = e.target.closest('[data-host-pick]');
    var show = e.target.closest('[data-host-show]');
    if (next) {
      renderArenaHost(arenaHostState.hostId || 'aanya', arenaHostState.context === 'hidden' ? 'home' : arenaHostState.context, true);
      arenaHostAnimate(dock);
    } else if (pick) {
      var wanted = pick.getAttribute('data-host-pick');
      var ctx = arenaHostState.context === 'hidden' ? 'home' : arenaHostState.context;
      if (renderArenaHost(wanted, ctx, true)) { arenaHostState.pickedFor = ctx; dock.hidden = false; arenaHostAnimate(dock); }
    } else if (hide) {
      arenaHostSetDismissed(arenaHostState.context || arenaHostContext(location.pathname).context);
      dock.hidden = true;
      var reopen = document.querySelector('[data-host-show]');
      if (reopen) {
        var current = (arenaHostData() || {}).hosts && arenaHostData().hosts[arenaHostState.hostId];
        reopen.textContent = 'Meet ' + (current ? current.name : 'your host');
        reopen.hidden = false;
      }
    } else if (show) {
      arenaHostSetDismissed('');
      syncArenaHost({ fresh: true });
    }
  });
  syncArenaHost();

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
    var promise = requestWithDeadline(fetchKey, { credentials: 'same-origin' }, NAV_TIMEOUT, function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.text().then(function (html) {
        return { html: html, redirected: res.redirected, finalUrl: res.url };
      });
    }).then(function (page) {
      inFlight--;
      return page;
    }, function (err) {
      inFlight--;
      // Never retain rejected promises: a transient failure or deadline must
      // not poison the URL or permanently consume a prefetch slot.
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

  function swapPage(html, url, token) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var fresh = doc.getElementById('content');
    if (!fresh) { location.href = url; return; }
    var apply = function () {
      if (token !== navToken) return;
      // A lookup belongs to the page that started it; never let its result or
      // spinner survive into a different SPA route.
      intelligenceSequence++;
      if (intelligenceAbort) { intelligenceAbort.abort(); intelligenceAbort = null; }
      main.innerHTML = fresh.innerHTML;
      main.removeAttribute('aria-busy');
      document.title = doc.title;
      if (doc.body) { document.body.className = doc.body.className; document.body.setAttribute('data-page', doc.body.getAttribute('data-page') || 'home'); }
      var routeMeta = ['meta[name="description"]', 'meta[property="og:url"]', 'meta[property="og:title"]',
        'meta[property="og:description"]', 'meta[name="twitter:title"]', 'meta[name="twitter:description"]'];
      routeMeta.forEach(function (selector) {
        var current = document.head.querySelector(selector), incoming = doc.head.querySelector(selector);
        if (current && incoming) current.content = incoming.content;
      });
      var liveAccount = document.querySelector('.account'), nextAccount = doc.querySelector('.account');
      if (liveAccount && nextAccount) liveAccount.innerHTML = nextAccount.innerHTML;
      var liveTools = document.querySelector('.header-tools'), nextTools = doc.querySelector('.header-tools');
      if (liveTools && nextTools) liveTools.innerHTML = nextTools.innerHTML;
      if (searchDialog && searchDialog.open) searchDialog.close();
      syncRoleFields(main);
      syncFormatPickers(main);
      initializeTournamentWizards(main);
      initializeIntelligence(main);
      syncArenaHost();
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
    if (document.startViewTransition && !reduce) {
      var transition = document.startViewTransition(apply);
      // Skipped/superseded transitions reject; consume those promises so they
      // never surface as console errors or interfere with the next navigation.
      if (transition && transition.finished && transition.finished.catch) transition.finished.catch(function () {});
      if (transition && transition.updateCallbackDone && transition.updateCallbackDone.catch) transition.updateCallbackDone.catch(function () {});
    } else apply();
  }

  function navigationError(key, token) {
    if (token !== navToken || !main) return;
    main.removeAttribute('aria-busy');
    var panel = document.createElement('div');
    panel.className = 'panel alert-card';
    var heading = document.createElement('h1'); heading.textContent = 'This page could not be loaded.';
    var copy = document.createElement('p'); copy.className = 'lede';
    copy.textContent = 'The request did not finish after two attempts. Check your connection and try again.';
    var retry = document.createElement('a'); retry.className = 'button secondary'; retry.href = key; retry.textContent = 'Try again';
    panel.appendChild(heading); panel.appendChild(copy); panel.appendChild(retry);
    main.innerHTML = ''; main.appendChild(panel);
  }

  /* A slow route must look alive, not broken: after a few seconds the skeleton
     gains an explanation and a manual retry link instead of spinning silently. */
  function slowHint() {
    if (!main || main.querySelector('.skel-note')) return;
    var note = document.createElement('p');
    note.className = 'skel-note';
    note.setAttribute('role', 'status');
    note.textContent = 'Still loading — the arena server can take a moment to wake up.';
    main.appendChild(note);
  }

  function navigate(key, push, attempt) {
    var token = ++navToken;
    var tries = attempt || 0;
    var fetchKey = key.split('#')[0];
    var wait = setTimeout(skeleton, 130);
    var hint = setTimeout(slowHint, 4000);
    // One clean retry absorbs a cold start, a recycled connection or a stalled
    // first attempt. Only a second consecutive failure shows the retry panel,
    // and the browser is never force-reloaded behind the user's back.
    var entry = cachedPage(fetchKey) || fetchPage(fetchKey);
    entry.then(function (page) {
      clearTimeout(wait); clearTimeout(hint);
      if (token !== navToken) return;
      if (page.redirected) { location.href = page.finalUrl; return; }
      if (push) history.pushState({}, '', key);
      swapPage(page.html, key, token);
    }).catch(function () {
      clearTimeout(wait); clearTimeout(hint);
      // A stale failure must never redirect away from a newer navigation.
      if (token !== navToken) return;
      if (tries === 0) { navigate(key, push, 1); return; }
      navigationError(key, token);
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
    requestWithDeadline('/api/search?q=' + encodeURIComponent(q),
      { credentials: 'same-origin', signal: searchAbort ? searchAbort.signal : undefined },
      SEARCH_TIMEOUT,
      function (res) { if (!res.ok) throw new Error('search'); return res.json(); })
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

  /* ----- Guided tournament setup (progressive enhancement; plain form still submits) ----- */
  function initializeTournamentWizards(scope) {
    [].forEach.call((scope || document).querySelectorAll('[data-tournament-wizard]'), function (form) {
      if (form.getAttribute('data-wizard-ready')) return;
      var steps = [].slice.call(form.querySelectorAll('[data-wizard-step]'));
      var back = form.querySelector('[data-wizard-back]'), next = form.querySelector('[data-wizard-next]');
      var submit = form.querySelector('button[type="submit"]'), status = form.querySelector('[data-wizard-status]');
      var progress = form.querySelector('[data-wizard-progress]'), current = 0;
      if (steps.length < 2 || !back || !next || !submit) return;
      form.setAttribute('data-wizard-ready', 'true');
      form.noValidate = true;
      var labels = ['Basics', 'Details', 'Schedule'];
      function render(index, focus) {
        current = Math.max(0, Math.min(index, steps.length - 1));
        steps.forEach(function (step, i) { step.hidden = i !== current; });
        back.hidden = current === 0;
        next.hidden = current === steps.length - 1;
        submit.hidden = current !== steps.length - 1;
        if (status) status.textContent = 'Step ' + (current + 1) + ' of ' + steps.length + ' · ' + (labels[current] || 'Review');
        if (progress) progress.style.width = Math.round(((current + 1) / steps.length) * 100) + '%';
        if (focus) {
          var target = steps[current].querySelector('input:not([type="checkbox"]),select,textarea,button');
          if (target) target.focus();
        }
      }
      function validate(index) {
        var controls = steps[index].querySelectorAll('input,select,textarea');
        for (var i = 0; i < controls.length; i++) {
          if (!controls[i].disabled && !controls[i].checkValidity()) {
            controls[i].reportValidity();
            return false;
          }
        }
        return true;
      }
      next.addEventListener('click', function () { if (validate(current)) render(current + 1, true); });
      back.addEventListener('click', function () { render(current - 1, true); });
      form.addEventListener('submit', function (event) {
        for (var i = 0; i < steps.length; i++) {
          render(i, false);
          if (!validate(i)) { event.preventDefault(); var first = steps[i].querySelector(':invalid'); if (first) first.focus(); return; }
        }
        render(steps.length - 1, false);
      });
      render(0, false);
    });
  }
  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('[data-copy-settings]');
    if (!button) return;
    var form = button.closest('form[data-tournament-wizard]');
    if (!form) return;
    try {
      var values = JSON.parse(button.getAttribute('data-copy-settings') || '{}');
      Object.keys(values).forEach(function (name) {
        var field = form.elements.namedItem(name);
        if (!field) return;
        if (field.type === 'checkbox') field.checked = !!values[name];
        else field.value = values[name] == null ? '' : String(values[name]);
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
      var status = form.querySelector('[data-settings-status]');
      if (status) status.textContent = 'Previous format, description and rules applied. Title and dates are still yours to set.';
    } catch (err) {}
  });

  if (main && window.fetch && window.DOMParser) {
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      var key = isDocLink(a);
      if (!key) {
        // Re-tapping the section you are already in must not trigger a slow full
        // reload that looks identical to the current page.
        if (a && a.closest && a.closest('.site-nav')) {
          var here;
          try { here = new URL(a.href, location.href); } catch (err) { here = null; }
          if (here && here.origin === location.origin && here.pathname === location.pathname && here.search === location.search) {
            e.preventDefault();
            if (header) header.removeAttribute('data-nav');
            window.scrollTo(0, 0);
            if (main) main.focus({ preventScroll: true });
          }
        }
        return;
      }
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
    // Touch and pen users get no hover intent, so the request starts on press —
    // before the click resolves — instead of after the tap.
    if (!saveData) {
      document.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button !== 0) return;
        var a = e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || a.hasAttribute('data-no-prefetch')) return;
        var key = isDocLink(a);
        if (key) prefetch(key);
      }, { passive: true });
    }
    // Warm the primary navigation while the browser is idle so the very common
    // "click Tournaments / Rankings" step renders from cache. One request at a
    // time, capped, and skipped for data-saver, slow connections and reduced data.
    (function warmPrimaryNavigation() {
      var navRoot = document.querySelector('.site-nav');
      var reducedData = window.matchMedia && window.matchMedia('(prefers-reduced-data: reduce)').matches;
      if (!navRoot || saveData || reducedData || !window.requestIdleCallback || !window.fetch) return;
      var links = [].slice.call(navRoot.querySelectorAll('a[href]'));
      var index = 0, warmed = 0;
      var schedule = function () {
        if (index < links.length && warmed < 3) window.requestIdleCallback(step, { timeout: 2500 });
      };
      var step = function () {
        if (index >= links.length || warmed >= 3) return;
        var key = isDocLink(links[index++]);
        if (!key) { schedule(); return; }
        var fetchKey = key.split('#')[0];
        if (cachedPage(fetchKey)) { schedule(); return; }
        warmed++;
        if (navCache.size >= NAV_MAX) navCache.delete(navCache.keys().next().value);
        fetchPage(fetchKey).then(schedule, function () { /* a failed warm is simply skipped */ });
      };
      var start = function () { if (index < links.length) window.requestIdleCallback(step, { timeout: 2500 }); };
      if (document.readyState === 'complete') start();
      else window.addEventListener('load', start, { once: true });
    })();
    document.addEventListener('submit', function () { navCache.clear(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) navCache.clear(); });
    window.addEventListener('popstate', function () {
      navigate(location.pathname + location.search + location.hash, false);
    });
    syncRoleFields(document);
    syncFormatPickers(document);
  }

  syncFormatPickers(document);
  initializeTournamentWizards(document);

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

  /* ----- Free Fire intelligence: actual upstream fields only ----- */
  function intelNode(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text);
    return el;
  }
  function intelLabel(key) {
    return String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  // The provider's observed account timestamps are Unix seconds. Keep unknown
  // formats and zero placeholders as returned rather than guessing a date.
  function intelAccountDate(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return value;
    var raw = String(value);
    if (!/^[0-9]{1,10}$/.test(raw) || Number(raw) === 0) return value;
    var date = new Date(Number(raw) * 1000);
    if (isNaN(date.getTime())) return value;
    return date.toLocaleString(undefined, {year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short'});
  }
  function intelEntries(value, prefix, depth, accountDates) {
    if (depth > 5 || value === null || value === undefined) return [];
    if (Array.isArray(value)) {
      if (!value.length) return [];
      return value.reduce(function (out, v, i) { return out.concat(intelEntries(v, prefix + ' / ' + (i + 1), depth + 1, accountDates)); }, []);
    }
    if (typeof value === 'object') {
      return Object.keys(value).reduce(function (out, key) {
        var item = accountDates && depth === 0 && (key === 'createAt' || key === 'lastLoginAt') ? intelAccountDate(value[key]) : value[key];
        var label = accountDates && depth === 0 && key === 'createAt' ? 'Account created' : accountDates && depth === 0 && key === 'lastLoginAt' ? 'Last login' : intelLabel(key);
        return out.concat(intelEntries(item, prefix ? prefix + ' / ' + label : label, depth + 1, accountDates));
      }, []);
    }
    if (value === '') return [];
    return [[prefix, typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)]];
  }
  function intelSection(parent, index, title, subtitle, data, uidLabel, accountDates) {
    var entries = intelEntries(data, '', 0, accountDates);
    if (!entries.length) return;
    var section = intelNode('section', 'intel-section');
    var head = intelNode('div', 'intel-section-head');
    var titleWrap = intelNode('div');
    titleWrap.appendChild(intelNode('p', 'intel-index', index));
    titleWrap.appendChild(intelNode('h2', '', title));
    head.appendChild(titleWrap);
    head.appendChild(intelNode('p', 'intel-section-note', subtitle));
    section.appendChild(head);
    var grid = intelNode('dl', 'intel-data-grid');
    entries.forEach(function (entry) {
      var item = intelNode('div', 'intel-data-item');
      item.appendChild(intelNode('dt', '', entry[0]));
      var value = intelNode('dd');
      if (entry[0] === uidLabel && /^[0-9]{1,20}$/.test(entry[1])) value.appendChild(intelUidLink(entry[1]));
      else value.textContent = entry[1];
      item.appendChild(value);
      grid.appendChild(item);
    });
    section.appendChild(grid);
    parent.appendChild(section);
  }
  function intelUidLink(uid) {
    var link = intelNode('a', 'uid-link', 'UID ' + uid);
    link.href = '/intelligence?uid=' + encodeURIComponent(uid);
    link.setAttribute('aria-label', 'Open Player Intelligence for UID ' + uid);
    return link;
  }
  // Image URLs are constructed locally; the server validates the provider's
  // relative asset path and fetches the bytes, so the browser never calls it.
  function intelMediaUrl(media, kind, uid) {
    if (!media || typeof media[kind + 'Url'] !== 'string') return null;
    return '/api/player-intelligence-image?uid=' + encodeURIComponent(uid) + '&kind=' + encodeURIComponent(kind);
  }
  function intelSelect(source, fields) {
    var result = {};
    fields.forEach(function (pair) {
      if (source && Object.prototype.hasOwnProperty.call(source, pair[0])) result[pair[1]] = source[pair[0]];
    });
    return result;
  }
  function intelCompetitive(parent, basic) {
    var modes = [
      ['Battle Royale', intelSelect(basic, [['rank','Rank code'],['maxRank','Maximum rank code'],['rankingPoints','Rank points']])],
      ['Clash Squad', intelSelect(basic, [['csRank','Rank code'],['csMaxRank','Maximum rank code'],['csRankingPoints','Rank points']])]
    ].filter(function (item) { return intelEntries(item[1], '', 0).length; });
    if (!modes.length) return;
    var section = intelNode('section', 'intel-section');
    var heading = intelNode('div', 'intel-section-head');
    var title = intelNode('div');
    title.appendChild(intelNode('p', 'intel-index', '03 / COMPETITIVE'));
    title.appendChild(intelNode('h2', '', 'Rank intelligence'));
    heading.appendChild(title);
    heading.appendChild(intelNode('p', 'intel-section-note', 'Rank codes and points as returned · tier names are not inferred'));
    section.appendChild(heading);
    var cards = intelNode('div', 'intel-rank-cards');
    modes.forEach(function (mode) {
      var card = intelNode('article', 'intel-rank-card');
      card.appendChild(intelNode('p', 'intel-index', 'COMPETITIVE / ' + mode[0].toUpperCase()));
      card.appendChild(intelNode('h3', '', mode[0]));
      var list = intelNode('dl', 'intel-rank-list');
      intelEntries(mode[1], '', 0).forEach(function (pair) {
        var row = intelNode('div'); row.appendChild(intelNode('dt', '', pair[0])); row.appendChild(intelNode('dd', '', pair[1])); list.appendChild(row);
      });
      card.appendChild(list); cards.appendChild(card);
    });
    section.appendChild(cards); parent.appendChild(section);
  }
  function renderIntelligence(parent, payload) {
    var data = payload.profile, basic = data.basicInfo;
    var profile = intelNode('section', 'intel-profile');
    var bannerUrl = intelMediaUrl(data.mediaInfo, 'banner', basic.accountId);
    if (bannerUrl) {
      var banner = intelNode('img', 'intel-banner'); banner.src = bannerUrl; banner.alt = ''; banner.loading = 'lazy'; banner.referrerPolicy = 'no-referrer';
      banner.addEventListener('error', function () { banner.remove(); }); profile.appendChild(banner);
    }
    var identity = intelNode('div', 'intel-profile-main');
    var avatarUrl = intelMediaUrl(data.mediaInfo, 'avatar', basic.accountId);
    if (avatarUrl) {
      var avatar = intelNode('img', 'intel-avatar'); avatar.src = avatarUrl; avatar.alt = 'Player avatar'; avatar.loading = 'lazy'; avatar.referrerPolicy = 'no-referrer';
      avatar.addEventListener('error', function () { avatar.remove(); }); identity.appendChild(avatar);
    }
    identity.appendChild(intelNode('p', 'intel-index', '02 / PLAYER IDENTITY'));
    identity.appendChild(intelNode('h2', 'intel-player-name', basic.nickname));
    var identityUid = intelNode('p', 'intel-player-uid');
    identityUid.appendChild(intelUidLink(String(basic.accountId)));
    identityUid.appendChild(document.createTextNode('  /  ' + basic.region));
    identity.appendChild(identityUid);
    profile.appendChild(identity);
    var stamp = intelNode('div', 'intel-profile-stamp');
    stamp.appendChild(intelNode('span', '', payload.cached ? 'PAPER / CACHED RESPONSE' : 'PAPER / FRESH RESPONSE'));
    var when = new Date(payload.fetchedAt);
    stamp.appendChild(intelNode('b', '', isNaN(when.getTime()) ? 'Retrieval time unavailable' : 'Retrieved ' + when.toLocaleString()));
    profile.appendChild(stamp);
    parent.appendChild(profile);
    var overview = intelSelect(basic, [['level','Level'],['liked','Likes'],['exp','Experience'],['seasonId','Season ID']]);
    intelSection(parent, '02 / OVERVIEW', 'Player overview', 'Account values returned by the source', overview);
    intelCompetitive(parent, basic);
    var account = {};
    var featured = ['nickname','accountId','region','level','liked','exp','seasonId','rank','maxRank','rankingPoints','csRank','csMaxRank','csRankingPoints'];
    Object.keys(basic).forEach(function (key) { if (featured.indexOf(key) < 0) account[key] = basic[key]; });
    intelSection(parent, '04 / ACCOUNT', 'Account information', 'Additional source fields · dates in your local time', account, null, true);
    intelSection(parent, '05 / GUILD', 'Guild intelligence', 'Guild information returned by the source', data.clanBasicInfo, 'Captain Id');
    intelSection(parent, '06 / GUILD CAPTAIN', 'Guild captain', 'This is the guild captain, not necessarily the searched player · dates in your local time', data.captainBasicInfo, 'Account Id', true);
    intelSection(parent, '07 / PET', 'Pet details', 'Values returned by the source', data.petInfo);
    var extraProfile = {};
    Object.keys(data.profileInfo || {}).forEach(function (key) { if (key !== 'clothes' && key !== 'equipedSkills') extraProfile[key] = data.profileInfo[key]; });
    intelSection(parent, '08 / EQUIPMENT', 'Equipment', 'Outfit values returned by the source', intelSelect(data.profileInfo, [['clothes','Outfit item']]));
    intelSection(parent, '09 / SKILLS', 'Equipped skills', 'Raw values returned by the source', intelSelect(data.profileInfo, [['equipedSkills','Skill value']]));
    intelSection(parent, '10 / PROFILE', 'Profile information', 'Additional source fields', extraProfile);
    intelSection(parent, '11 / SOCIAL', 'Social information', 'Values returned by the source', data.socialInfo, 'Account Id');
    intelSection(parent, '12 / CREDIT', 'Credit score', 'Values returned by the source', data.creditScoreInfo);
    intelSection(parent, '13 / MEDIA', 'Profile media', 'Source references where available', data.mediaInfo);
    intelSection(parent, '14 / ADDITIONAL', 'Additional information', 'Values returned by the source', data.diamondCostRes);
    var note = intelNode('p', 'intel-result-note', 'Match, win, kill and headshot statistics are not provided by this source response and are not estimated.');
    parent.appendChild(note);
  }
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.matches || !form.matches('[data-intelligence-form]')) return;
    e.preventDefault();
    if (form.hasAttribute('data-busy') || !form.reportValidity()) return;
    var input = form.querySelector('[name=uid]'), uid = input.value;
    var page = form.closest('.intel-page');
    var status = page.querySelector('[data-intelligence-status]'), results = page.querySelector('[data-intelligence-results]');
    var button = form.querySelector('button[type=submit]');
    if (!/^[0-9]{1,20}$/.test(uid)) { status.textContent = 'Enter a numeric UID of at most 20 digits.'; return; }
    if (intelligenceAbort) intelligenceAbort.abort();
    var controller = window.AbortController ? new window.AbortController() : null;
    intelligenceAbort = controller;
    var sequence = ++intelligenceSequence;
    form.setAttribute('data-busy', ''); button.disabled = true;
    status.className = 'intel-status is-loading'; status.textContent = 'Contacting the player service…';
    results.replaceChildren();
    function friendlyError(message) { var err = new Error(message); err.intelFriendly = true; return err; }
    function cleanup() {
      if (sequence === intelligenceSequence && intelligenceAbort === controller) intelligenceAbort = null;
      form.removeAttribute('data-busy'); button.disabled = false;
    }
    requestWithDeadline('/api/player-intelligence?uid=' + encodeURIComponent(uid),
      { credentials: 'same-origin', cache: 'no-store', signal: controller ? controller.signal : undefined },
      INTEL_TIMEOUT,
      function (res) { return res.json().catch(function () { return {}; }).then(function (body) { if (!res.ok) throw friendlyError(typeof body.error === 'string' ? body.error : 'Player lookup is unavailable. Please try again.'); return body; }); })
      .then(function (body) {
        if (!form.isConnected || sequence !== intelligenceSequence) return;
        if (!body.profile || !body.profile.basicInfo) throw friendlyError('The player service returned an incomplete profile.');
        renderIntelligence(results, body); status.className = 'intel-status'; status.textContent = 'Paper · Profile retrieved from the player service.';
      })
      .catch(function (err) {
        if (!form.isConnected || sequence !== intelligenceSequence || (err && err.name === 'AbortError')) return;
        status.className = 'intel-status is-error';
        status.textContent = err && err.intelFriendly ? err.message : err && err.name === 'TimeoutError' ? 'The player service took too long. Please try again.' : 'Unable to reach the player service. Please try again.';
      })
      .then(cleanup, cleanup);
  });

  // Run only after the destination is installed, never when its HTML is prefetched.
  function initializeIntelligence(container) {
    var form = container && container.querySelector('[data-intelligence-form]');
    if (!form) return;
    var params = new URLSearchParams(location.search), uids = params.getAll('uid');
    if (uids.length !== 1 || !/^[0-9]{1,20}$/.test(uids[0])) return;
    form.querySelector('[name=uid]').value = uids[0];
    form.requestSubmit();
  }
  initializeIntelligence(document);

  /* ----- Forms: prevent double submits, show busy state ----- */
  function releaseBusyForm(form) {
    // Clear the guard itself: a failed/offline submit used to re-enable the
    // button while permanently preventing every subsequent submit.
    form.removeAttribute('data-busy');
    var btn = form.querySelector('button[data-label]') || form.querySelector('button:not([type=button]):not(.pw-toggle)');
    if (btn) {
      btn.disabled = false;
      if (btn.hasAttribute('data-label')) {
        btn.textContent = btn.getAttribute('data-label');
        btn.removeAttribute('data-label');
      }
    }
  }
  function releaseAllBusyForms() {
    [].forEach.call(document.querySelectorAll('form[data-busy]'), releaseBusyForm);
  }
  window.addEventListener('pagehide', releaseAllBusyForms);
  window.addEventListener('pageshow', function (event) { if (event.persisted) releaseAllBusyForms(); });
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form.matches && form.matches('[data-intelligence-form]')) return;
    if (!form.querySelector || form.hasAttribute('data-busy')) { e.preventDefault(); return; }
    form.setAttribute('data-busy', '');
    var btn = form.querySelector('button:not([type=button]):not(.pw-toggle)');
    if (btn) {
      btn.setAttribute('data-label', btn.textContent);
      btn.textContent = btn.getAttribute('data-wait') || 'Working…';
      btn.disabled = true;
    }
    setTimeout(function () { releaseBusyForm(form); }, 4000);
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

  /* ----- Admin console terminal -----
     The form still posts normally without JS; here it runs inline so the
     console feels like a real shell. Command history rides on ArrowUp/Down. */
  function appendTermLine(screen, kind, text) {
    var p = document.createElement('p');
    p.className = 'term-line ' + (kind === 'err' ? 'is-err' : kind === 'ok' ? 'is-ok' : kind === 'cmd' ? 'is-cmd' : 'is-info');
    p.textContent = text;
    screen.appendChild(p);
    screen.scrollTop = screen.scrollHeight;
  }
  var termHistory = [], termHistoryAt = 0;
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.matches || !form.matches('[data-terminal-form]')) return;
    e.preventDefault();
    var input = form.querySelector('[name="cmd"]');
    var screen = form.parentNode ? form.parentNode.querySelector('[data-term-screen]') : null;
    if (!input || !screen) return;
    var cmd = input.value.trim();
    if (!cmd) return;
    termHistory.push(cmd); termHistoryAt = termHistory.length;
    appendTermLine(screen, 'cmd', 'bzx@arena:~$ ' + cmd);
    input.value = '';
    var body = new URLSearchParams();
    body.append('cmd', cmd);
    body.append('format', 'json');
    fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() })
      .then(function (r) {
        var type = r.headers.get('Content-Type') || '';
        if (!r.ok || type.indexOf('application/json') === -1) throw new Error('server replied ' + r.status);
        return r.json();
      })
      .then(function (data) {
        (data.lines || []).forEach(function (l) { appendTermLine(screen, l.kind, l.text); });
      })
      .catch(function (err) {
        appendTermLine(screen, 'err', 'Console error: ' + (err && err.message ? err.message : 'request failed'));
      });
  });
  document.addEventListener('keydown', function (e) {
    var input = e.target;
    if (!input || !input.matches || !input.matches('.term-input')) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (!termHistory.length) return;
    e.preventDefault();
    if (e.key === 'ArrowUp') termHistoryAt = Math.max(0, termHistoryAt - 1);
    else termHistoryAt = Math.min(termHistory.length, termHistoryAt + 1);
    input.value = termHistory[termHistoryAt] || '';
  });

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
