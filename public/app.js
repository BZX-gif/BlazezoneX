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
     <template>. Here we mirror the server's message picker for SPA navigations and
     layer on the living-host behaviours: one tap on her sends her off for good
     (remembered across visits, and the dock never shows on /login or /signup), two-way chats with
     tappable answers, Meera's community poll, returning-visitor streaks, festival
     and daypart flavour, seasonal outfits, URL-flag event reactions (joined,
     created, posted…), stat-driven milestone/goal lines, Aanya's guided tour,
     idle nudges, and the collectible footer stickers. */
  var arenaHostState = { hostId: '', context: '', data: null, dismissedFor: '', stats: null, queuedLine: null, guide: false, chatTimer: 0, idleTimer: 0, nudgedFor: '', statsPushed: false, deepShown: {}, pollRefreshed: false, currentChat: null };
  var HOST_IDLE_MS = window.__bzxHostIdleMs || 60000;
  function arenaHostNow() { return (typeof window.__bzxHostNow === 'number' && window.__bzxHostNow) ? new Date(window.__bzxHostNow) : new Date(); }
  function hostStoreGet(key) { try { var v = window.localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function hostStoreSet(key, val) { try { window.localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  /* One tap and she is gone for good: dismissal is remembered in
     localStorage (not per section, not per tab session), so she does not
     come back on the next navigation, reload or visit. */
  function arenaHostStore(read) {
    try { return read ? window.localStorage.getItem('bzx-host-dismissed') || '' : ''; } catch (e) { return ''; }
  }
  function arenaHostSetDismissed() {
    arenaHostState.dismissedFor = 'dismissed';
    try { window.localStorage.setItem('bzx-host-dismissed', 'dismissed'); } catch (e) {}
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
    if (/^\/(admin|organizer)(\/|$)/.test(clean)) return { context: 'hidden', hostId: 'aanya', hidden: true };
    if (/^\/(login|signup)(\/|$)/.test(clean)) return { context: 'auth', hostId: 'aanya', hidden: true }; /* no host on the doorway pages */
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
  function arenaHostMmdd(d) {
    var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
    var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
    return m + '-' + day;
  }
  function arenaHostDayStr(d) { return d.getFullYear() + '-' + arenaHostMmdd(d); }
  function arenaHostInWindow(m, from, to) { return from <= to ? (m >= from && m <= to) : (m >= from || m <= to); }
  function arenaHostSeasonal(host, date) {
    var s = host && host.seasonal;
    if (!s) return null;
    return arenaHostInWindow(arenaHostMmdd(date), s.from, s.to) ? s : null;
  }
  function arenaHostFestival(date) {
    var m = arenaHostMmdd(date);
    if (arenaHostInWindow(m, '10-18', '11-12')) return 'diwali';
    if (arenaHostInWindow(m, '12-26', '01-03')) return 'newyear';
    if (arenaHostInWindow(m, '03-10', '04-01') || arenaHostInWindow(m, '05-17', '06-06')) return 'eid';
    return '';
  }
  function arenaHostDaypart(h) {
    if (h >= 5 && h < 12) return 'morning';
    if (h >= 17 && h < 22) return 'evening';
    if (h >= 22 || h < 5) return 'night';
    return 'day';
  }
  function arenaHostPick(pool, name, avoid, textOf) {
    if (!pool || !pool.length) return null;
    var text = function (p) { return arenaHostFill(textOf ? textOf(p) : p, name); };
    var pick = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && avoid) {
      var guard = 0;
      while (text(pick) === avoid && guard++ < 8) pick = pool[Math.floor(Math.random() * pool.length)];
      if (text(pick) === avoid) {
        for (var i = 0; i < pool.length; i++) if (text(pool[i]) !== avoid) { pick = pool[i]; break; }
      }
    }
    return pick;
  }
  function arenaHostLine(host, context, name, avoid) {
    var pool = (host.lines && host.lines[context]) || [];
    var base = pool.length ? pool : ((host.lines && host.lines.other) || []);
    var choices = base.concat(name ? (host.flirty || []) : (host.guestLines || []));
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
  /* Mirror of lib.pickHostMessage — keep the roll order identical. */
  function arenaHostMessage(host, context, name, avoid, opts) {
    opts = opts || {};
    var now = opts.now || arenaHostNow();
    var fresh = function (line) { return line && (!avoid || line !== avoid); };
    var fest = arenaHostFestival(now);
    var festPool = fest && host.festival && host.festival[fest];
    if (festPool && festPool.length && Math.random() < 0.34) {
      var fp = arenaHostPick(festPool, name, avoid);
      var fl = fp ? arenaHostFill(fp, name) : '';
      if (fresh(fl)) return { line: fl, links: [], kind: 'festival' };
    }
    if (opts.returning && host.returning && host.returning.length && Math.random() < 0.55) {
      var rp = arenaHostPick(host.returning, name, avoid);
      var rl = rp ? arenaHostFill(rp, name) : '';
      if (fresh(rl)) return { line: rl, links: [], kind: 'returning' };
    }
    if (host.chats && host.chats.length && Math.random() < 0.14) {
      var chat = arenaHostPick(host.chats, name, avoid, function (c) { return c.text; });
      var cl = chat ? arenaHostFill(chat.text, name) : '';
      if (chat && fresh(cl)) return { line: cl, links: [], kind: 'chat', chat: chat };
    }
    var pool = name ? (host.interactions || []) : (host.guestInteractions || []);
    if (pool.length && Math.random() < 0.30) {
      var start = Math.floor(Math.random() * pool.length);
      for (var i = 0; i < pool.length; i++) {
        var it = pool[(start + i) % pool.length];
        var line = arenaHostFill(it.text, name);
        if (!avoid || line !== avoid) return { line: line, links: it.links || [], kind: 'interaction' };
      }
    }
    var stats = opts.stats;
    if (stats) {
      var goalPool = [];
      if (stats.gap != null && stats.gap > 0 && host.goals && host.goals.gap) goalPool = goalPool.concat(host.goals.gap);
      if (stats.slots > 0 && host.goals && host.goals.slots) goalPool = goalPool.concat(host.goals.slots);
      if (goalPool.length && Math.random() < 0.20) {
        var gt = arenaHostPick(goalPool, name, avoid);
        if (gt) {
          var gl = arenaHostFill(gt, name).split('{gap}').join(String(stats.gap == null ? '' : stats.gap)).split('{slots}').join(String(stats.slots || 0));
          if (!avoid || gl !== avoid) return { line: gl, links: stats.slots > 0 ? [['Find teammates', '/squads?recruiting=1']] : [['Open lobbies', '/tournaments?state=Registration+open&slots=1']], kind: 'goal' };
        }
      }
    }
    var tips = (host.tips && (host.tips[context] || host.tips.default)) || [];
    if (tips.length && Math.random() < 0.12) {
      var tip = arenaHostPick(tips, name, avoid, function (t) { return t.text; });
      var tl = tip ? arenaHostFill(tip.text, name) : '';
      if (tip && fresh(tl)) return { line: tl, links: tip.links || [], kind: 'tip' };
    }
    if (host.crossover && host.crossover.length && Math.random() < 0.07) {
      var xo = arenaHostPick(host.crossover, name, avoid, function (c) { return c.text; });
      var xl = xo ? arenaHostFill(xo.text, name) : '';
      if (xo && fresh(xl)) return { line: xl, links: [], kind: 'crossover' };
    }
    var dp = arenaHostDaypart(now.getHours());
    var dpPool = dp !== 'day' && host.daypart && host.daypart[dp];
    if (dpPool && dpPool.length && Math.random() < 0.16) {
      var dpick = arenaHostPick(dpPool, name, avoid);
      var dl = dpick ? arenaHostFill(dpick, name) : '';
      if (fresh(dl)) return { line: dl, links: [], kind: 'daypart' };
    }
    return { line: arenaHostLine(host, context, name, avoid), links: [], kind: 'line' };
  }
  function arenaHostEventLine(host, kind, name, avoid) {
    var pool = (host.events && host.events[kind]) || (kind === 'firstJoined' && host.events && host.events.joined) || [];
    var pick = arenaHostPick(pool, name, avoid);
    return pick ? arenaHostFill(pick, name) : '';
  }
  /* Returning-visitor streak by local calendar days. */
  var hostVisit = { eligible: false, today: '', streak: 1 };
  function arenaHostVisit() {
    var now = arenaHostNow();
    var today = arenaHostDayStr(now);
    var rec = hostStoreGet('bzx-host-visits') || {};
    var streak = 1, eligible = false;
    if (rec.d === today) {
      streak = rec.s || 1;
      eligible = streak >= 2;
    } else {
      var yest = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      yest.setDate(yest.getDate() - 1);
      if (rec.d === arenaHostDayStr(yest)) { streak = (rec.s || 1) + 1; eligible = true; }
    }
    hostStoreSet('bzx-host-visits', { d: today, s: streak });
    if (eligible && hostStoreGet('bzx-host-return-served') === today) eligible = false;
    hostVisit = { eligible: eligible, today: today, streak: streak };
  }
  /* Footer sticker album: visiting a host's section collects her sticker;
     collecting all three reveals the secret Golden Champion sticker. */
  function arenaHostStamps() {
    var set = hostStoreGet('bzx-host-stickers') || [];
    var cards = document.querySelectorAll('[data-sticker-host]');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('is-collected', set.indexOf(cards[i].getAttribute('data-sticker-host')) !== -1);
    }
    var secret = document.querySelector('[data-secret-sticker]');
    if (secret) {
      var done = ['aanya', 'zara', 'meera'].every(function (id) { return set.indexOf(id) !== -1; });
      secret.hidden = !done;
      secret.classList.toggle('is-collected', done);
    }
  }
  function arenaHostCollect(hostId) {
    if (!hostId) return;
    var set = hostStoreGet('bzx-host-stickers') || [];
    if (set.indexOf(hostId) === -1) {
      set.push(hostId);
      hostStoreSet('bzx-host-stickers', set);
    }
    arenaHostStamps();
  }
  /* One-shot success flags in the URL (server redirects append them) deal a
     matching event reaction, then the flags are stripped so a refresh or
     back-button never re-triggers her. */
  var HOST_FLAG_PARAMS = ['joined', 'left', 'created', 'requested', 'posted'];
  function arenaHostFlagEvent() {
    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { return null; }
    var route = arenaHostContext(location.pathname);
    var kind = '';
    if (params.has('joined')) kind = route.context === 'squads' ? 'squadJoined' : 'joined';
    else if (params.has('left')) kind = 'left';
    else if (params.has('created')) kind = 'squadCreated';
    else if (params.has('requested')) kind = 'requested';
    else if (params.has('posted')) kind = 'posted';
    if (!kind) return null;
    HOST_FLAG_PARAMS.forEach(function (p) { params.delete(p); });
    var qs = params.toString();
    try { window.history.replaceState(window.history.state, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) {}
    if (kind === 'joined') {
      var jc = (hostStoreGet('bzx-host-join-count') || 0) + 1;
      hostStoreSet('bzx-host-join-count', jc);
      if (jc === 1) kind = 'firstJoined';
    }
    return { hostId: route.hostId, kind: kind };
  }
  function arenaHostDeepLink(host, context, name, avoid) {
    var mode = '';
    try { mode = new URLSearchParams(location.search).get('mode') || ''; } catch (e) {}
    if (!mode || arenaHostState.deepShown[context]) return null;
    if (Math.random() >= 0.6) return null;
    var pick = arenaHostPick(host.deepLink || [], name, avoid);
    if (!pick) return null;
    arenaHostState.deepShown[context] = true;
    return { line: arenaHostFill(pick, name).split('{mode}').join(mode), links: [], kind: 'deepLink' };
  }
  function arenaHostGuideLine(host, context, name) {
    /* The tour is Aanya's script, whichever host owns the current page. */
    var guide = ((arenaHostState.data && arenaHostState.data.hosts && arenaHostState.data.hosts.aanya) || host).guide;
    if (!arenaHostState.guide || !guide) return null;
    var step = guide[context] || guide.other;
    if (!step) return null;
    if (context === 'dashboard') arenaHostState.guide = false;
    return { line: arenaHostFill(step.text, name), links: step.chip ? [step.chip] : [], kind: 'guide' };
  }
  /* Meera's poll, dealt by Aanya on the community page (her crossover).
     Votes POST to /api/host-poll; the server answers with a ready-made
     results line. Guests vote once per browser (localStorage), signed-in
     players once per account (server-side). */
  function arenaHostPollDeal(host, context, name) {
    if (context !== 'community') return null;
    var data = arenaHostState.data;
    if (!data || !data.poll) return null;
    var voted = hostStoreGet('bzx-host-poll-' + data.poll.id);
    if (voted && voted.option != null) return null;
    if (Math.random() >= 0.5) return null;
    return {
      line: arenaHostFill(data.poll.ask || "Meera is asking the circuit, {name} — where do good lobbies drop?", name),
      links: [], kind: 'poll', pollOptions: data.poll.options.map(function (o) { return o.label; })
    };
  }
  function arenaHostPollRefresh() {
    if (arenaHostState.pollRefreshed) return;
    arenaHostState.pollRefreshed = true;
    var data = arenaHostState.data;
    var voted = data && data.poll ? hostStoreGet('bzx-host-poll-' + data.poll.id) : null;
    if (!voted || voted.option == null) return;
    fetch('/api/host-poll').then(function (r) { return r.ok ? r.json() : null; }).then(function (res) {
      if (!res || !res.line) return;
      if (arenaHostState.context !== 'community') return;
      var dock = document.querySelector('[data-arena-host]');
      showHostMessage({ line: res.line, links: [['Find teammates', '/squads?recruiting=1']], kind: 'poll-results' });
    }).catch(function () {});
  }
  function arenaHostVote(option) {
    var body = new URLSearchParams();
    body.append('option', String(option));
    fetch('/api/host-poll', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data) return;
        var pollId = (arenaHostState.data && arenaHostState.data.poll && arenaHostState.data.poll.id) || 'meera-drop';
        hostStoreSet('bzx-host-poll-' + pollId, { option: Number(option), at: Date.now() });
        arenaHostCollect('meera');
        showHostMessage({ line: data.line || '', links: [['Find teammates', '/squads?recruiting=1']], kind: 'poll-results' });
      })
      .catch(function () {});
  }
  /* Signed-in stats: milestone reactions (win / rank up / anniversary from
     snapshot diffs) and goal-nudge material for the picker. One fetch per
     page load; failures are silent — she simply greets as before. */
  function arenaHostLoadStats() {
    var dock = document.querySelector('[data-arena-host]');
    if (!dock || !(dock.getAttribute('data-host-user') || '')) return;
    fetch('/api/host-stats').then(function (r) { return r.ok ? r.json() : null; }).then(function (stats) {
      if (!stats) return;
      arenaHostState.stats = stats;
      var snap = hostStoreGet('bzx-host-snap') || {};
      var name = dock.getAttribute('data-host-user') || '';
      var host = arenaHostState.data && arenaHostState.data.hosts[arenaHostState.hostId];
      var queued = '';
      if (host) {
        if (snap.wins != null && (stats.wins || 0) > snap.wins) queued = arenaHostEventLine(host, 'won', name, '');
        else if (snap.points != null && (stats.points || 0) > snap.points) queued = arenaHostEventLine(host, 'rankUp', name, '');
        else if (stats.anniversary) queued = arenaHostEventLine(host, 'anniversary', name, '');
      }
      hostStoreSet('bzx-host-snap', { points: stats.points || 0, wins: stats.wins || 0 });
      if (queued && !arenaHostState.queuedLine) arenaHostState.queuedLine = queued;
      if (!arenaHostState.statsPushed) {
        arenaHostState.statsPushed = true;
        if (!arenaHostState.dismissedFor) syncArenaHost({ fresh: true }); /* never resurrect a dismissed host */
      }
    }).catch(function () {});
  }
  function showHostMessage(msg) {
    var dock = document.querySelector('[data-arena-host]');
    if (!dock || !msg) return;
    var lineEl = dock.querySelector('[data-host-line]');
    var linksBox = dock.querySelector('[data-host-links]');
    if (lineEl && msg.line) lineEl.textContent = msg.line;
    arenaHostState.currentChat = msg.kind === 'chat' ? (msg.chat || null) : null;
    if (!linksBox) return;
    linksBox.textContent = '';
    if (msg.kind === 'chat' && msg.chat && msg.chat.answers) {
      msg.chat.answers.forEach(function (answer, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'arena-host-link is-answer';
        b.setAttribute('data-host-answer', String(i));
        b.textContent = answer.label;
        linksBox.appendChild(b);
      });
    } else if (msg.kind === 'poll' && msg.pollOptions) {
      msg.pollOptions.forEach(function (label, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'arena-host-link is-answer';
        b.setAttribute('data-host-poll', String(i));
        b.textContent = label;
        linksBox.appendChild(b);
      });
    } else {
      (msg.links || []).forEach(function (pair) {
        var a = document.createElement('a');
        a.className = 'arena-host-link';
        a.href = pair[1];
        a.textContent = pair[0];
        linksBox.appendChild(a);
      });
    }
    linksBox.hidden = !linksBox.childNodes.length;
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
      var shown = (context === 'auth' && host.auth ? host.auth : null) || arenaHostSeasonal(host, arenaHostNow()) || host;
      var version = data.versions && data.versions[shown.image];
      photo.setAttribute('src', '/' + shown.image + (version ? '?v=' + version : ''));
      if (shown.width) photo.setAttribute('width', shown.width);
      if (shown.height) photo.setAttribute('height', shown.height);
    }
    if (card) card.setAttribute('data-host-accent', host.id);
    var roleEl = dock.querySelector('[data-host-role]');
    if (roleEl) roleEl.textContent = host.name + ' · ' + host.role;
    var charBtn = dock.querySelector('[data-host-tap]');
    if (charBtn) charBtn.setAttribute('aria-label', 'Dismiss ' + host.name + ', your arena host');
    var cta = dock.querySelector('[data-host-cta]');
    if (cta) cta.hidden = !!name || context === 'auth';
    if (lineEl && fresh) {
      clearTimeout(arenaHostState.chatTimer);
      var msg = null;
      var flagEvent = arenaHostFlagEvent();
      if (flagEvent && flagEvent.hostId === hostId) {
        var evLine = arenaHostEventLine(host, flagEvent.kind, name, lineEl.textContent);
        if (evLine) msg = { line: evLine, links: [], kind: 'event' };
      }
      if (!msg && arenaHostState.queuedLine) {
        msg = { line: arenaHostState.queuedLine, links: [], kind: 'event' };
        arenaHostState.queuedLine = null;
      }
      if (!msg) msg = arenaHostGuideLine(host, context, name);
      if (!msg) msg = arenaHostDeepLink(host, context, name, lineEl.textContent);
      if (!msg) msg = arenaHostPollDeal(host, context, name);
      if (!msg) msg = arenaHostMessage(host, context, name, lineEl.textContent, { returning: hostVisit.eligible, stats: arenaHostState.stats });
      if (msg && msg.kind === 'returning') hostStoreSet('bzx-host-return-served', hostVisit.today);
      showHostMessage(msg);
      if (context === 'community') arenaHostPollRefresh();
    }
    dock.setAttribute('data-host-context', context);
    arenaHostState.hostId = hostId;
    arenaHostState.context = context;
    return true;
  }
  /* One tap on her (character or bubble) sends her off with a goodbye wave
     and remembers the dismissal everywhere — she does not come back on the
     next section, reload or visit. Taps that navigate away (the Sign up
     free button/link to /signup) dismiss instantly instead of waving. */
  function dismissArenaHost(immediate) {
    arenaHostState.guide = false;
    clearTimeout(arenaHostState.chatTimer);
    arenaHostSetDismissed();
    var dock = document.querySelector('[data-arena-host]');
    if (!dock) return;
    if (immediate || reduce) {
      dock.classList.remove('is-leaving');
      dock.hidden = true;
      return;
    }
    var host = arenaHostState.data && arenaHostState.data.hosts[arenaHostState.hostId];
    var name = dock.getAttribute('data-host-user') || '';
    var bye = host ? arenaHostPick(host.goodbye || [], name, '') : null;
    if (bye) showHostMessage({ line: arenaHostFill(bye, name), links: [], kind: 'goodbye' });
    dock.classList.add('is-leaving');
    setTimeout(function () { dock.hidden = true; dock.classList.remove('is-leaving'); }, 500);
  }
  function syncArenaHost(opts) {
    var dock = document.querySelector('[data-arena-host]');
    if (!dock) return;
    if (!arenaHostData()) return; /* leave the server-rendered greeting untouched */
    var route = arenaHostContext(location.pathname);
    if (route.hidden) {
      dock.hidden = true;
      arenaHostState.context = 'hidden';
      return;
    }
    if (!arenaHostState.dismissedFor) arenaHostState.dismissedFor = arenaHostStore(true);
    if (arenaHostState.dismissedFor) {
      dock.hidden = true; /* dismissed once — never again, in any section */
      arenaHostState.context = route.context;
      arenaHostState.hostId = route.hostId;
      arenaHostCollect(route.hostId); /* visiting still earns her sticker */
      return;
    }
    var changed = arenaHostState.context !== route.context || arenaHostState.hostId !== route.hostId;
    if (changed) arenaHostState.nudgedFor = '';
    var fresh = !!(opts && opts.fresh) || changed || !arenaHostState.context;
    renderArenaHost(route.hostId, route.context, fresh);
    dock.hidden = false;
    if (fresh) {
      arenaHostCollect(route.hostId);
      arenaHostAnimate(dock);
    }
  }
  /* Taps: chat answers and poll votes ride their chips; one tap on her
     character or bubble dismisses her for good, and the Sign up free
     button/link navigates to /signup and dismisses her on the way. */
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target.closest) return;
    var answerBtn = target.closest('[data-host-answer]');
    if (answerBtn) {
      var chat = arenaHostState.currentChat;
      var idx = Number(answerBtn.getAttribute('data-host-answer'));
      if (chat && chat.answers && chat.answers[idx]) {
        var answer = chat.answers[idx];
        var dockA = document.querySelector('[data-arena-host]');
        var nameA = dockA ? (dockA.getAttribute('data-host-user') || '') : '';
        clearTimeout(arenaHostState.chatTimer);
        showHostMessage({ line: arenaHostFill(answer.react || '', nameA), links: answer.href ? [['Take me there', answer.href]] : [], kind: 'chat-react' });
        if (answer.action === 'guide') arenaHostState.guide = true;
        if (answer.href) {
          var href = answer.href;
          arenaHostState.chatTimer = setTimeout(function () {
            var a = document.createElement('a');
            a.href = href;
            document.body.appendChild(a);
            a.click();
            a.remove();
          }, 1600);
        }
      }
      return;
    }
    var pollBtn = target.closest('[data-host-poll]');
    if (pollBtn) { arenaHostVote(pollBtn.getAttribute('data-host-poll')); return; }
    var hostLink = target.closest('[data-arena-host] a[href]');
    if (hostLink) {
      /* Sign up free (button or link chip): go to /signup and disappear.
         Other suggestion links just navigate. Plain clicks only — a
         modified click opens a new tab and leaves this page untouched. */
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        var dest = '';
        try { dest = new URL(hostLink.href, location.href).pathname; } catch (err) {}
        if (hostLink.hasAttribute('data-host-cta') || dest === '/signup') dismissArenaHost(true);
      }
      return;
    }
    var charBtn = target.closest('[data-host-tap]');
    if (charBtn) { dismissArenaHost(false); return; }
    var bubble = target.closest('[data-host-bubble]');
    if (bubble) dismissArenaHost(false); /* link taps already returned above */
  });
  /* Idle nudge: still for a minute on a page and she pipes up once, kindly. */
  function arenaHostIdleFire() {
    var dock = document.querySelector('[data-arena-host]');
    var data = arenaHostState.data;
    if (!dock || dock.hidden || !data) return;
    var ctx = arenaHostState.context;
    if (!ctx || ctx === 'hidden' || arenaHostState.dismissedFor || arenaHostState.guide || arenaHostState.nudgedFor === ctx) return;
    var host = data.hosts[arenaHostState.hostId];
    if (!host) return;
    var name = dock.getAttribute('data-host-user') || '';
    var lineEl = dock.querySelector('[data-host-line]');
    var pick = arenaHostPick((host.nudges && (host.nudges[ctx] || host.nudges.default)) || [], name, lineEl ? lineEl.textContent : '');
    if (!pick) return;
    arenaHostState.nudgedFor = ctx;
    showHostMessage({ line: arenaHostFill(pick, name), links: [], kind: 'nudge' });
  }
  function arenaHostIdleReset() {
    clearTimeout(arenaHostState.idleTimer);
    arenaHostState.idleTimer = setTimeout(arenaHostIdleFire, HOST_IDLE_MS);
  }
  ['pointerdown', 'keydown', 'scroll', 'click'].forEach(function (evt) {
    window.addEventListener(evt, arenaHostIdleReset, { passive: true });
  });
  arenaHostVisit();
  syncArenaHost();
  arenaHostStamps();
  arenaHostIdleReset();
  arenaHostLoadStats();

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
      syncAllMatchMapFields(main);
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

  /* ----- Per-match map pickers: show one map dropdown per planned match ----- */
  function syncMatchMapFields(countSelect) {
    if (!countSelect) return;
    var scope = (countSelect.closest && countSelect.closest('[data-schedule-fields]')) || countSelect.form || document;
    var count = parseInt(countSelect.value, 10);
    if (!count || count < 1) count = 1;
    [].forEach.call(scope.querySelectorAll('[data-match-map]'), function (row) {
      var idx = parseInt(row.getAttribute('data-match-map'), 10);
      row.hidden = idx > count;
      var sel = row.querySelector('select');
      if (sel) sel.disabled = idx > count;
    });
  }
  function syncAllMatchMapFields(scope) {
    [].forEach.call((scope || document).querySelectorAll('[data-schedule-fields] select[name="match_count"]'), syncMatchMapFields);
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.name === 'match_count') syncMatchMapFields(e.target);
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
        var regStart = form.querySelector('[name="reg_start"]');
        var regEnd = form.querySelector('[name="deadline"]');
        var firstMatch = form.querySelector('[name="starts"]');
        if (regStart && regEnd && firstMatch && regStart.value && regEnd.value && firstMatch.value &&
            !(regStart.value < regEnd.value && regEnd.value < firstMatch.value)) {
          regStart.setCustomValidity('Registration start must be before registration end, and registration end must be before the first match.');
          regStart.reportValidity();
          regStart.setCustomValidity('');
          regStart.focus();
          return false;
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
            syncArenaHost({ fresh: true });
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
  syncAllMatchMapFields(document);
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
  // Provider block names are used verbatim; these labels only translate them for
  // display. Unknown keys fall back to intelLabel, and no value is recalculated.
  var INTEL_STAT_LABELS = {
    gamesplayed: 'Games played', wins: 'Wins', kills: 'Kills', deaths: 'Deaths',
    topntimes: 'Top N finishes', distancetravelled: 'Distance travelled',
    survivaltime: 'Survival time', highestkills: 'Highest kills', damage: 'Damage',
    roadkills: 'Road kills', headshots: 'Headshots', headshotkills: 'Headshot kills',
    pickups: 'Pickups', revives: 'Revives', knockdown: 'Knockdowns'
  };
  var INTEL_STATS_MODES = {
    solostats: {mode: 'Battle Royale', label: 'Solo'},
    duostats: {mode: 'Battle Royale', label: 'Duo'},
    quadstats: {mode: 'Battle Royale', label: 'Squad'},
    csstats: {mode: 'Clash Squad', label: 'Ranked'}
  };
  var INTEL_STAT_ORDER = ['gamesplayed', 'wins', 'kills'];
  function intelStatLabel(key) { return INTEL_STAT_LABELS[key] || intelLabel(key); }
  function intelStatPairs(block) {
    var pairs = [];
    INTEL_STAT_ORDER.forEach(function (key) {
      if (typeof block[key] === 'number') pairs.push([intelStatLabel(key), block[key]]);
    });
    Object.keys(block).forEach(function (key) {
      if (key === 'detailedstats' || INTEL_STAT_ORDER.indexOf(key) >= 0) return;
      if (typeof block[key] === 'number') pairs.push([intelStatLabel(key), block[key]]);
    });
    var detail = block.detailedstats;
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      Object.keys(detail).forEach(function (key) {
        if (typeof detail[key] === 'number') pairs.push([intelStatLabel(key), detail[key]]);
      });
    }
    return pairs;
  }
  function intelMatchBlock(label, block) {
    var pairs = intelStatPairs(block);
    if (!pairs.length) return null;
    var wrap = intelNode('div', 'intel-match');
    wrap.appendChild(intelNode('p', 'intel-match-title', label));
    var list = intelNode('dl', 'intel-match-list');
    pairs.forEach(function (pair) {
      var row = intelNode('div');
      row.appendChild(intelNode('dt', '', pair[0]));
      row.appendChild(intelNode('dd', '', pair[1]));
      list.appendChild(row);
    });
    wrap.appendChild(list);
    return wrap;
  }
  function intelCompetitive(parent, basic, matchStats) {
    var modes = [
      ['Battle Royale', intelSelect(basic, [['rank','Rank code'],['maxRank','Maximum rank code'],['rankingPoints','Rank points']])],
      ['Clash Squad', intelSelect(basic, [['csRank','Rank code'],['csMaxRank','Maximum rank code'],['csRankingPoints','Rank points']])]
    ].filter(function (item) { return intelEntries(item[1], '', 0).length; });
    var stats = matchStats && typeof matchStats === 'object' && !Array.isArray(matchStats) ? matchStats : {};
    var blocks = Object.keys(stats).filter(function (key) { return INTEL_STATS_MODES[key] && stats[key] && typeof stats[key] === 'object'; });
    if (!modes.length && !blocks.length) return;
    var section = intelNode('section', 'intel-section');
    var heading = intelNode('div', 'intel-section-head');
    var title = intelNode('div');
    title.appendChild(intelNode('p', 'intel-index', '03 / COMPETITIVE'));
    title.appendChild(intelNode('h2', '', 'Rank intelligence'));
    heading.appendChild(title);
    heading.appendChild(intelNode('p', 'intel-section-note', blocks.length
      ? 'Rank codes and points as returned · match statistics from the provider · no ratio or tier is calculated'
      : 'Rank codes and points as returned · tier names are not inferred'));
    section.appendChild(heading);
    var cards = intelNode('div', 'intel-rank-cards');
    var cardByMode = {};
    modes.forEach(function (mode) {
      var card = intelNode('article', 'intel-rank-card');
      card.appendChild(intelNode('p', 'intel-index', 'COMPETITIVE / ' + mode[0].toUpperCase()));
      card.appendChild(intelNode('h3', '', mode[0]));
      var list = intelNode('dl', 'intel-rank-list');
      intelEntries(mode[1], '', 0).forEach(function (pair) {
        var row = intelNode('div'); row.appendChild(intelNode('dt', '', pair[0])); row.appendChild(intelNode('dd', '', pair[1])); list.appendChild(row);
      });
      card.appendChild(list); cards.appendChild(card); cardByMode[mode[0]] = card;
    });
    // A card also exists for a mode that only returned statistics, so no returned
    // data is hidden and no empty card is ever drawn.
    ['Battle Royale', 'Clash Squad'].forEach(function (modeName) {
      var modeBlocks = blocks.filter(function (key) { return INTEL_STATS_MODES[key].mode === modeName; });
      if (!modeBlocks.length) return;
      var owner = cardByMode[modeName];
      if (!owner) {
        owner = intelNode('article', 'intel-rank-card');
        owner.appendChild(intelNode('p', 'intel-index', 'COMPETITIVE / ' + modeName.toUpperCase()));
        owner.appendChild(intelNode('h3', '', modeName));
        cards.appendChild(owner); cardByMode[modeName] = owner;
      }
      modeBlocks.forEach(function (key) {
        var block = intelMatchBlock(INTEL_STATS_MODES[key].label, stats[key]);
        if (block) owner.appendChild(block);
      });
    });
    section.appendChild(cards); parent.appendChild(section);
  }
  /* ----- Intelligence charts: plain SVG/CSS, raw returned values only ----- */
  // No chart library or paid service is used. Every plotted number is a value the
  // provider returned; bar lengths are only a display scale, never a ratio or rate.
  var INTEL_SVG_NS = 'http://www.w3.org/2000/svg';
  var INTEL_CHART_MODES = ['solostats', 'duostats', 'quadstats', 'csstats'];
  function intelSvg(tag, attrs) {
    var el = document.createElementNS(INTEL_SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (key) { el.setAttribute(key, String(attrs[key])); });
    return el;
  }
  function intelIsNumber(value) { return typeof value === 'number' && isFinite(value); }
  // Smallest 1/2/2.5/5/10 x 10^n step that keeps the axis to about four gridlines.
  function intelNiceStep(max) {
    var raw = max / 4, pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) if (steps[i] * pow >= raw) return steps[i] * pow;
    return 10 * pow;
  }
  function intelChartRows(matchStats) {
    var rows = [];
    if (!matchStats || typeof matchStats !== 'object' || Array.isArray(matchStats)) return rows;
    INTEL_CHART_MODES.forEach(function (key) {
      var block = matchStats[key], meta = INTEL_STATS_MODES[key];
      if (!meta || !block || typeof block !== 'object' || Array.isArray(block)) return;
      var row = {label: meta.label, values: {}, detail: {}};
      INTEL_STAT_ORDER.forEach(function (stat) { if (intelIsNumber(block[stat])) row.values[stat] = block[stat]; });
      var detail = block.detailedstats;
      if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
        Object.keys(detail).forEach(function (stat) { if (intelIsNumber(detail[stat])) row.detail[stat] = detail[stat]; });
      }
      if (Object.keys(row.values).length || Object.keys(row.detail).length) rows.push(row);
    });
    return rows;
  }
  function intelVolumeChart(rows) {
    var series = [['gamesplayed', 'Games played', '#e9e6ff'], ['wins', 'Wins', '#a678ff'], ['kills', 'Kills', '#35d7ff']];
    var max = 0;
    rows.forEach(function (row) { series.forEach(function (s) { if (intelIsNumber(row.values[s[0]])) max = Math.max(max, row.values[s[0]]); }); });
    if (!max) return null;
    var W = 640, H = 300, L = 56, R = 12, T = 18, B = 44;
    var plotW = W - L - R, plotH = H - T - B;
    var step = intelNiceStep(max), top = Math.ceil(max / step) * step;
    var y = function (v) { return T + plotH - (v / top) * plotH; };
    var svg = intelSvg('svg', {viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'class': 'intel-chart-svg',
      'aria-label': 'Column chart of games played, wins and kills by mode. Values as returned by the provider.'});
    for (var v = 0; v <= top + step / 2; v += step) {
      var gy = y(v);
      svg.appendChild(intelSvg('line', {x1: L, x2: W - R, y1: gy, y2: gy, 'class': v === 0 ? 'intel-axis' : 'intel-grid'}));
      var tick = intelSvg('text', {x: L - 10, y: gy + 4, 'text-anchor': 'end'});
      tick.textContent = (Math.round(v * 100) / 100).toLocaleString();
      svg.appendChild(tick);
    }
    var groupW = plotW / rows.length, barW = Math.min(36, (groupW * 0.8) / series.length), gap = 6;
    var groupInner = series.length * barW + (series.length - 1) * gap;
    var delay = 0;
    rows.forEach(function (row, r) {
      var gx = L + r * groupW + (groupW - groupInner) / 2;
      series.forEach(function (s, i) {
        var value = row.values[s[0]];
        if (!intelIsNumber(value)) return;
        var x = gx + i * (barW + gap), h = (value / top) * plotH;
        var rect = intelSvg('rect', {x: x, y: y(value), width: barW, height: Math.max(h, 1), fill: s[2], 'class': 'intel-bar', style: '--d:' + (delay * 70) + 'ms'});
        var title = intelSvg('title', {});
        title.textContent = row.label + ' · ' + s[1] + ': ' + value.toLocaleString();
        rect.appendChild(title);
        svg.appendChild(rect);
        var label = intelSvg('text', {x: x + barW / 2, y: y(value) - 6, 'text-anchor': 'middle', 'class': 'intel-bar-value-svg'});
        label.textContent = value.toLocaleString();
        svg.appendChild(label);
        delay++;
      });
      var name = intelSvg('text', {x: L + r * groupW + groupW / 2, y: H - 16, 'text-anchor': 'middle', 'class': 'intel-axis-label'});
      name.textContent = row.label;
      svg.appendChild(name);
    });
    var wrap = intelNode('div', 'intel-chart-scroll');
    wrap.appendChild(svg);
    var legend = intelNode('div', 'intel-legend');
    series.forEach(function (s) {
      var item = intelNode('span');
      var swatch = intelNode('i'); swatch.style.background = s[2];
      item.appendChild(swatch); item.appendChild(document.createTextNode(s[1]));
      legend.appendChild(item);
    });
    var frag = document.createDocumentFragment();
    frag.appendChild(wrap); frag.appendChild(legend);
    return frag;
  }
  function intelBarRow(name, value, max, delayMs, cls) {
    var line = intelNode('div', 'intel-bar-row');
    line.appendChild(intelNode('span', 'intel-bar-name', name));
    var track = intelNode('span', 'intel-bar-track');
    var fill = intelNode('span', 'intel-bar-fill' + (cls ? ' ' + cls : ''));
    fill.style.width = (max ? (value / max) * 100 : 0).toFixed(2) + '%';
    fill.style.setProperty('--d', delayMs + 'ms');
    track.appendChild(fill); line.appendChild(track);
    line.appendChild(intelNode('span', 'intel-bar-value', value.toLocaleString()));
    return line;
  }
  function intelDetailChart(rows) {
    var keys = [];
    rows.forEach(function (row) { Object.keys(row.detail).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
    keys = keys.slice(0, 8);
    if (!keys.length) return null;
    var max = 0;
    rows.forEach(function (row) { keys.forEach(function (k) { if (intelIsNumber(row.detail[k])) max = Math.max(max, row.detail[k]); }); });
    if (!max) return null;
    var wrap = intelNode('div', 'intel-bars'), delay = 0;
    keys.forEach(function (k) {
      var group = intelNode('div', 'intel-bar-group');
      group.appendChild(intelNode('p', 'intel-bar-label', intelStatLabel(k)));
      rows.forEach(function (row) {
        if (!intelIsNumber(row.detail[k])) return;
        group.appendChild(intelBarRow(row.label, row.detail[k], max, delay * 60));
        delay++;
      });
      if (group.querySelector('.intel-bar-row')) wrap.appendChild(group);
    });
    return wrap;
  }
  function intelRankPointsChart(basic) {
    var items = [['Battle Royale', basic.rankingPoints], ['Clash Squad', basic.csRankingPoints]].filter(function (item) { return intelIsNumber(item[1]); });
    if (!items.length) return null;
    var max = 0;
    items.forEach(function (item) { max = Math.max(max, item[1]); });
    var wrap = intelNode('div', 'intel-bars');
    items.forEach(function (item, i) { wrap.appendChild(intelBarRow(item[0], item[1], max, i * 90, 'is-points')); });
    return wrap;
  }
  function intelChartCard(wide, index, title, note, body) {
    var card = intelNode('article', 'intel-chart-card' + (wide ? ' is-wide' : ''));
    card.appendChild(intelNode('p', 'intel-index', index));
    card.appendChild(intelNode('h3', '', title));
    card.appendChild(intelNode('p', 'intel-chart-note', note));
    card.appendChild(body);
    return card;
  }
  function intelCharts(parent, basic, matchStats) {
    var rows = intelChartRows(matchStats);
    var volume = rows.length ? intelVolumeChart(rows) : null;
    var detail = rows.length ? intelDetailChart(rows) : null;
    var points = intelRankPointsChart(basic || {});
    if (!volume && !detail && !points) return;
    var section = intelNode('section', 'intel-section');
    var heading = intelNode('div', 'intel-section-head');
    var title = intelNode('div');
    title.appendChild(intelNode('p', 'intel-index', '03b / CHARTS'));
    title.appendChild(intelNode('h2', '', 'Performance charts'));
    heading.appendChild(title);
    heading.appendChild(intelNode('p', 'intel-section-note', 'Plotted from the values returned by the provider · counts only, no ratios calculated'));
    section.appendChild(heading);
    var grid = intelNode('div', 'intel-chart-grid');
    if (volume) grid.appendChild(intelChartCard(true, 'MATCH VOLUME', 'Games, wins and kills', 'Each group is one mode. Bar height follows the returned count.', volume));
    if (detail) grid.appendChild(intelChartCard(false, 'DETAIL', 'Detailed breakdown', 'Bars share one scale within each stat so modes can be compared.', detail));
    if (points) grid.appendChild(intelChartCard(false, 'RANKING', 'Ranking points', 'Points as returned for each mode. Rank names are not inferred.', points));
    section.appendChild(grid);
    parent.appendChild(section);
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
    intelCompetitive(parent, basic, payload.matchStats);
    intelCharts(parent, basic, payload.matchStats);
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
    var hasStats = payload.matchStats && typeof payload.matchStats === 'object' &&
      Object.keys(payload.matchStats).some(function (key) { return INTEL_STATS_MODES[key] && typeof payload.matchStats[key] === 'object'; });
    var note = intelNode('p', 'intel-result-note', hasStats
      ? 'Match statistics are returned by the provider for Battle Royale solo, duo and squad, and for Clash Squad ranked where available. Values are shown exactly as returned; no ratio, rate or tier is calculated.'
      : 'Match, win, kill and headshot statistics were not returned for this player and are not estimated.');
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
    results.classList.add('is-scanning');
    function friendlyError(message) { var err = new Error(message); err.intelFriendly = true; return err; }
    function cleanup() {
      results.classList.remove('is-scanning');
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

  // Cursor spotlight for intelligence cards: purely visual, sets CSS variables only.
  var intelReduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!intelReduceMotion) {
    document.addEventListener('pointermove', function (e) {
      var card = e.target && e.target.closest ? e.target.closest('.intel-chart-card, .intel-rank-card, .intel-data-item, .intel-search') : null;
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, {passive: true});
  }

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
    if (form.matches && (form.matches('[data-intelligence-form]'))) return;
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

/* ----- Victor Kane: the full-screen ban notice -----
   An admin ban takes over every screen: full-screen red lightning, Victor in
   his black suit, and the banned account's name. Notices live server-side
   (one pruned row per ban); this browser remembers the last notice id it
   showed, so each ban is seen exactly once — live via polling, or on the
   next visit for anyone who was offline. The overlay node is removed the
   moment it dismisses: screen space freed, nothing left behind. */
(function initBanEnforcer(){
 var KEY='bzxBanSeen',CHECK_MS=20000;
 function storedSeen(){try{var v=window.localStorage.getItem(KEY);return v===null?null:Math.max(0,parseInt(v,10)||0);}catch(e){return 0;}}
 function markSeen(id){try{window.localStorage.setItem(KEY,String(id));}catch(e){}}
 var cursor=storedSeen(),firstVisit=cursor===null;
 var queue=[],pending={},showing=false;
 function preloadVictor(){var img=new Image();img.src='/host-victor.png';}
 function svgBolt(cls,d){
  var s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('class','ban-bolt '+cls);s.setAttribute('viewBox','0 0 60 120');s.setAttribute('aria-hidden','true');
  var p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);s.appendChild(p);return s;
 }
 function showNotice(n){
  var root=document.createElement('div');
  root.className='ban-overlay';root.setAttribute('role','alertdialog');root.setAttribute('aria-modal','true');
  root.setAttribute('aria-label','Ban notice: '+n.name+' has been banned');
  root.appendChild(svgBolt('ban-bolt-a','M34 0 L19 50 L31 50 L12 100 L47 56 L33 56 L51 0 Z'));
  root.appendChild(svgBolt('ban-bolt-b','M29 0 L15 54 L27 54 L9 106 L45 60 L30 60 L47 0 Z'));
  root.appendChild(svgBolt('ban-bolt-c','M35 0 L21 46 L32 46 L14 92 L48 52 L34 52 L52 0 Z'));
  var stage=document.createElement('div');stage.className='ban-stage';
  var img=document.createElement('img');img.className='ban-victor';img.src='/host-victor.png';img.alt='Victor Kane, the Arena Enforcer, in a black suit with his arms crossed';stage.appendChild(img);
  var card=document.createElement('div');card.className='ban-card';
  var eyebrow=document.createElement('p');eyebrow.className='ban-eyebrow';eyebrow.textContent='Ban notice';card.appendChild(eyebrow);
  var title=document.createElement('h2');title.className='ban-title';
  var nm=document.createElement('span');nm.className='ban-name';nm.textContent=n.name;title.appendChild(nm);
  title.appendChild(document.createTextNode(' has been banned'));card.appendChild(title);
  if(n.handle){var hd=document.createElement('p');hd.className='ban-handle';hd.textContent='@'+n.handle+' - BlazeZoneX account closed by admin order';card.appendChild(hd);}
  if(n.reason){var rs=document.createElement('p');rs.className='ban-reason';rs.textContent='Reason: '+n.reason;card.appendChild(rs);}
  var by=document.createElement('p');by.className='ban-by';by.textContent='By order of Victor Kane, Arena Enforcer';card.appendChild(by);
  var line=document.createElement('p');line.className='ban-line';line.textContent='\u201C'+n.line+'\u201D';card.appendChild(line);
  var hint=document.createElement('p');hint.className='ban-hint';hint.textContent='Tap anywhere to dismiss';card.appendChild(hint);
  stage.appendChild(card);root.appendChild(stage);
  document.body.appendChild(root);
  var gone=false; /* no auto-dismiss: Victor leaves only when clicked */
  function dismiss(){
   if(gone)return;gone=true;
   delete pending[n.id];
   if(cursor===null||n.id>cursor){cursor=n.id;markSeen(cursor);}
   root.classList.add('leaving');
   setTimeout(function(){root.remove();showing=false;next();},320);
  }
  root.addEventListener('click',dismiss);
  showing=true;
 }
 function next(){if(showing)return;var n=queue.shift();if(n)showNotice(n);}
 function enqueue(list){
  if(!list.length)return;
  if(firstVisit){
   /* Brand-new browser: show only the latest ban once, then remember it —
      a first-time visitor never gets a queue of old history. */
   var last=list[list.length-1];cursor=last.id;markSeen(last.id);firstVisit=false;
   pending[last.id]=1;queue.push(last);next();return;
  }
  list.forEach(function(n){if(!pending[n.id]){pending[n.id]=1;queue.push(n);}});
  next();
 }
 function check(){
  if(typeof fetch!=='function')return;
  var after=firstVisit?0:(cursor||0);
  try{
   fetch('/api/ban-notices?after='+after).then(function(r){return r.ok?r.json():null;}).then(function(res){
    if(!res||!Array.isArray(res.notices)||!res.notices.length)return;
    var fresh=res.notices.filter(function(n){return !pending[n.id]&&(firstVisit||cursor===null||n.id>cursor);});
    enqueue(fresh);
   }).catch(function(){});
  }catch(e){/* offline or old browser: try again on the next tick */}
 }
 check();
 setInterval(check,CHECK_MS);
 document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')check();});
 if(window.requestIdleCallback)window.requestIdleCallback(preloadVictor,{timeout:4000});else setTimeout(preloadVictor,2500);
})();

/* ----- Victor Kane presents: announcements -----
   The admin writes an announcement in the console block; Victor presents it
   in person (new pose, open palm) on a gold broadcast screen to every open
   tab, and exactly once to anyone who was offline. Different colours and
   motion from the red ban takeover: rotating gold rays and rising sparks.
   It stays until clicked anywhere — then the overlay node is removed,
   freeing the screen again. */
(function initVictorAnnouncements(){
 var KEY='bzxAnnSeen',CHECK_MS=20000;
 function storedSeen(){try{var v=window.localStorage.getItem(KEY);return v===null?null:Math.max(0,parseInt(v,10)||0);}catch(e){return 0;}}
 function markSeen(id){try{window.localStorage.setItem(KEY,String(id));}catch(e){}}
 var cursor=storedSeen(),firstVisit=cursor===null;
 var queue=[],pending={},showing=false;
 function preloadVictor(){var img=new Image();img.src='/host-victor-announce.png';}
 function showAnnouncement(a){
  var root=document.createElement('div');
  root.className='ann-overlay';root.setAttribute('role','alertdialog');root.setAttribute('aria-modal','true');
  root.setAttribute('aria-label','Announcement: '+a.title);
  var glow=document.createElement('div');glow.className='ann-glow';glow.setAttribute('aria-hidden','true');root.appendChild(glow);
  for(var i=0;i<7;i++){
   var pg=document.createElement('div');pg.className='ann-page';pg.setAttribute('aria-hidden','true');
   pg.style.left=(3+Math.random()*90).toFixed(1)+'%';
   pg.style.animationDuration=(8+Math.random()*6).toFixed(2)+'s';
   pg.style.animationDelay=(-Math.random()*10).toFixed(2)+'s';
   pg.style.setProperty('--dx',Math.round((Math.random()*2-1)*90)+'px');
   root.appendChild(pg);
  }
  var ticker=document.createElement('div');ticker.className='ann-ticker';ticker.setAttribute('aria-hidden','true');
  var track=document.createElement('div');track.className='ann-ticker-track';
  var tickText='+++ '+a.title+' +++ '+a.body+' +++ Victor Kane, live from the arena +++ ';
  for(var t=0;t<2;t++){var sp=document.createElement('span');sp.textContent=tickText;track.appendChild(sp);}
  ticker.appendChild(track);root.appendChild(ticker);
  var stage=document.createElement('div');stage.className='ann-stage';
  var img=document.createElement('img');img.className='ann-victor';img.src='/host-victor-announce.png';img.alt='Victor Kane presenting an announcement with an open palm';stage.appendChild(img);
  var card=document.createElement('div');card.className='ann-card';
  var eyebrow=document.createElement('p');eyebrow.className='ann-eyebrow';eyebrow.textContent='Breaking announcement';card.appendChild(eyebrow);
  var title=document.createElement('h2');title.className='ann-title';title.textContent=a.title;card.appendChild(title);
  var body=document.createElement('p');body.className='ann-body';body.textContent=a.body;card.appendChild(body);
  var by=document.createElement('p');by.className='ann-by';by.textContent='Victor Kane'+(a.by?' · sent by '+a.by:'');card.appendChild(by);
  var hint=document.createElement('p');hint.className='ann-hint';hint.textContent='Tap anywhere to dismiss';card.appendChild(hint);
  stage.appendChild(card);root.appendChild(stage);
  document.body.appendChild(root);
  var gone=false; /* no auto-dismiss: Victor leaves only when clicked */
  function dismiss(){
   if(gone)return;gone=true;
   delete pending[a.id];
   if(cursor===null||a.id>cursor){cursor=a.id;markSeen(cursor);}
   root.classList.add('leaving');
   setTimeout(function(){root.remove();showing=false;next();},480);
  }
  root.addEventListener('click',dismiss);
  showing=true;
 }
 function next(){if(showing)return;var a=queue.shift();if(a)showAnnouncement(a);}
 function enqueue(list){
  if(!list.length)return;
  if(firstVisit){
   var last=list[list.length-1];cursor=last.id;markSeen(last.id);firstVisit=false;
   pending[last.id]=1;queue.push(last);next();return;
  }
  list.forEach(function(a){if(!pending[a.id]){pending[a.id]=1;queue.push(a);}});
  next();
 }
 function check(){
  if(typeof fetch!=='function')return;
  var after=firstVisit?0:(cursor||0);
  try{
   fetch('/api/announcements?after='+after).then(function(r){return r.ok?r.json():null;}).then(function(res){
    if(!res||!Array.isArray(res.announcements)||!res.announcements.length)return;
    var fresh=res.announcements.filter(function(a){return !pending[a.id]&&(firstVisit||cursor===null||a.id>cursor);});
    enqueue(fresh);
   }).catch(function(){});
  }catch(e){/* offline or old browser: try again on the next tick */}
 }
 check();
 setInterval(check,CHECK_MS);
 document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')check();});
 if(window.requestIdleCallback)window.requestIdleCallback(preloadVictor,{timeout:4000});else setTimeout(preloadVictor,2500);
})();

// Install-the-app prompt for signed-in players (see appInstallCard in server.mjs).
// Uses the browser's native install prompt when it is offered (Chromium on
// Android/desktop); on iPhone/iPad it shows Add-to-Home-Screen steps instead.
(function () {
 if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
   navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
 }
 var card = document.querySelector('[data-app-install]');
 if (!card) return;
 var KEY = 'bzx-app-install-snoozed-until', SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
 var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
 if (standalone) return;
 var snoozed = 0;
 try { snoozed = Number(window.localStorage.getItem(KEY)) || 0; } catch (e) {}
 if (snoozed > Date.now()) return;

 var goBtn = card.querySelector('[data-install-go]');
 var laterBtn = card.querySelector('[data-install-later]');
 var hint = card.querySelector('[data-install-hint]');
 var iosText = card.querySelector('[data-install-ios]');
 var deferred = null;
 var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
 if (ios) { iosText.hidden = false; hint.hidden = true; }

 function hide() { card.hidden = true; }
 function snooze() {
  try { window.localStorage.setItem(KEY, String(Date.now() + SNOOZE_MS)); } catch (e) {}
  hide();
 }

 window.addEventListener('beforeinstallprompt', function (event) {
  event.preventDefault();
  deferred = event;
  goBtn.hidden = false;
  hint.hidden = true;
 });
 window.addEventListener('appinstalled', function () {
  deferred = null;
  snooze();
 });

 goBtn.addEventListener('click', function () {
  if (!deferred) return;
  var prompt = deferred;
  deferred = null;
  goBtn.hidden = true;
  prompt.prompt();
  prompt.userChoice.then(function (choice) {
   if (choice && choice.outcome === 'accepted') snooze();
   else { hint.hidden = false; }
  }).catch(function () {});
 });
 laterBtn.addEventListener('click', snooze);

 // Give the page a moment to settle before asking, so it is a prompt, not a popup.
 setTimeout(function () { card.hidden = false; }, 3000);
})();
