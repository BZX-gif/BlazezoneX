/* BlazeZoneX arena hosts — three elegant hosts who greet players in context.
   Pure, stateless data + helpers: the server renders the right host for the
   first paint (and for no-JS visitors), and public/app.js reuses the same
   data (embedded once in the host dock) to greet on SPA navigations and to
   deal a fresh line every time a host appears or is tapped again.
   Lines never invent activity, prizes or results — they welcome, encourage
   fair play and point at real features (free entry, squads, audited records). */

export const ARENA_HOSTS = {
  aanya: {
    id: 'aanya',
    name: 'Aanya',
    role: 'Welcome host',
    image: 'host-aanya.png',
    width: 212,
    height: 640,
    alt: 'Illustrated Aanya, the BlazeZoneX welcome host in an elegant violet outfit',
    lines: {
      home: [
        "Welcome to BlazeZoneX, {name}. I'm Aanya, your host here. May your queue be quick and your Booyah sweet.",
        "Good to see you, {name}. This is your arena — free tournaments, real squads and records that honour every grind.",
        "A warm welcome, {name}. Take a breath, pick your format — Solo, Duo or Squad — and step in like you belong here. You do.",
        "Welcome, {name}. Champions are built lobby by lobby, never in a single match. Your journey starts right here.",
        "Hello, {name} — I'm Aanya. Whether you came to compete, recruit teammates or cheer your squad on, you are in the right place.",
        "Welcome to the circuit, {name}. Everyone on the podium once stood exactly where you are now: at the start, full of hope."
      ],
      tournaments: [
        "Welcome to the Tournament Arena, {name}. I'm Aanya — and Zara, our tournament host, would tell you: find a lobby and claim your slot.",
        "Tournaments are where the circuit comes alive, {name}. Browse with grace, pick your format, and play it fair and fearless.",
        "Free custom rooms, honest hosts, clear rules — welcome to the arena, {name}. Your next match could be one click away."
      ],
      tournament: [
        "Welcome to this tournament, {name}. Read the brief, respect the rules, and give every match your honest best.",
        "A beautiful lobby begins with clean preparations, {name}. Check the schedule and keep room details private to those inside.",
        "May your rotations be calm and your finish proud, {name}. This host is cheering for your best game."
      ],
      squads: [
        "Welcome to SquadLink, {name}. I'm Aanya — great teams are built on trust, kindness and one shared comms channel.",
        "Looking for your people, {name}? Meera tells every newcomer: the right squad makes every match feel like home.",
        "Here, squads are formed with respect, {name}. Find players who match your rhythm, and grow together."
      ],
      rankings: [
        "Welcome to the Hall of Fame, {name}. Every name here earned its place in real, audited matches.",
        "The leaderboard honours grind and good sport alike, {name}. Take a look — your turn may be closer than you think."
      ],
      community: [
        "Welcome to the comms, {name}. Share your clutches, celebrate your squad — good energy keeps this circuit glowing.",
        "This is where the arena talks, {name}. Kind words, bold stories, zero hate. Join in and make yourself heard.",
        "A story a day keeps the lobby lively, {name}. Drop a highlight and let the whole circuit celebrate with you."
      ],
      dashboard: [
        "Welcome back, {name}. Your arena missed you — take a look at your joined tournaments and upcoming matches.",
        "Good to see you again, {name}. Small, honest steps every day are exactly how rankings are climbed.",
        "Welcome back, {name}. Your next match is closer than you think. Shall we make it count?",
        "Hello again, {name}. Everything you have earned lives right here — and the next chapter is yours to write."
      ],
      other: [
        "Welcome, {name}. I'm Aanya — explore freely, and may every visit here leave you a little more inspired.",
        "Good to see you in the circuit, {name}. Whenever you need a match, a squad or a story, this arena is home."
      ]
    }
  },
  zara: {
    id: 'zara',
    name: 'Zara',
    role: 'Tournament host',
    image: 'host-zara.png',
    width: 279,
    height: 640,
    alt: 'Illustrated Zara, the BlazeZoneX tournament host in an elegant gold outfit',
    lines: {
      home: [
        "Welcome to BlazeZoneX, {name}. I'm Zara — I host the tournaments, so trust me: your first lobby is one brave click away.",
        "Hello, {name}. Solo, Duo or Squad, free entry and verified results — the Tournament Arena is where I will be waiting for you.",
        "Welcome, {name}. Champions are not born in one match; they are built lobby by lobby. Let me show you the arena."
      ],
      tournaments: [
        "Welcome to the Tournament Arena, {name}. I'm Zara — find a lobby, claim your slot, and play it fair and fearless.",
        "The lobbies are calling, {name}. Solo, Duo or Squad — there is a free custom room with your name on it.",
        "Looking for your next match, {name}? Filter by format, check the open slots, and lock in before the lobby fills.",
        "This arena rewards courage and clean play, {name}. Pick your tournament, respect the host, and give it everything.",
        "Welcome, {name}. Every Booyah starts with a brave click — go claim your slot.",
        "Free entry, real records, honest hosts — that is the BlazeZoneX promise, {name}. Your first lobby awaits."
      ],
      tournament: [
        "Welcome to this tournament, {name}. I'm Zara — read the rules, meet your lobby, and play with pride. May your aim be true.",
        "You are in good company, {name}. Check the schedule, save the date, and keep room details private to the lobby.",
        "Every great run begins with preparation, {name}. Study the format, warm up well, and step in ready.",
        "This is your moment to shine cleanly, {name}. Fair play first — glory follows those who earn it honestly.",
        "Welcome, {name}. The lobby is set, the hosts keep it fair, and the standings will remember your game."
      ],
      squads: [
        "Welcome to SquadLink, {name}. I'm Zara — no great tournament run begins without a squad that trusts each other.",
        "Bring me a team with chemistry, {name}, and I will bring you a tournament worth remembering.",
        "Great squads win tournaments, {name}. Find your people here, then come and claim a lobby together."
      ],
      rankings: [
        "Welcome to the Hall of Fame, {name}. I'm Zara — every point on this table was earned under fair, watched play.",
        "Dreaming of the top spot, {name}? It is earned one honest placement at a time. Your climb starts today.",
        "These standings remember every elimination and every placement, {name}. Make yours unforgettable."
      ],
      community: [
        "Welcome to the comms, {name}. I'm Zara — bring your best plays and your fiercest kindness to this feed.",
        "The loudest cheers live here, {name}. Share a clutch, praise a rival's play, and keep the arena glowing."
      ],
      dashboard: [
        "Welcome back, {name}. I'm Zara — your joined tournaments and room access are waiting. Let's play.",
        "Good to see you again, {name}. Check your upcoming matches, and step into the next one like you own it.",
        "Welcome back, {name}. The arena kept your place warm. Time for your next honest game."
      ],
      other: [
        "Welcome, {name}. I'm Zara. Wherever you wander in this circuit, may you find a match worthy of your courage.",
        "Hello, {name}. Fair play, bold plans and a warm lobby — that is my wish for every visit you make here."
      ]
    }
  },
  meera: {
    id: 'meera',
    name: 'Meera',
    role: 'Squad & rankings host',
    image: 'host-meera.png',
    width: 247,
    height: 640,
    alt: 'Illustrated Meera, the BlazeZoneX squad and rankings host in an elegant teal outfit',
    lines: {
      home: [
        "Welcome to BlazeZoneX, {name}. I'm Meera — I look after our squads and our Hall of Fame, and I am glad you are here.",
        "Hello, {name}. Whether you climb alone or rise with a squad, this arena keeps a true record of your journey.",
        "Welcome, {name}. Great players need great teammates and honest standings — you will find both here."
      ],
      tournaments: [
        "Welcome to the Tournament Arena, {name}. I'm Meera — choose your format thoughtfully, and may your lobby be full of worthy rivals.",
        "A free tournament, a fair host and a table that remembers everything, {name}. That is a good day's play.",
        "Welcome, {name}. Enter boldly, play cleanly, and let your results speak for you."
      ],
      tournament: [
        "Welcome to this tournament, {name}. I'm Meera — prepare quietly, play respectfully, and let your game shine.",
        "Every placement here is recorded fairly, {name}. Give the lobby your calmest, cleverest game.",
        "May this match bring you lessons and pride in equal measure, {name}. That is how champions are made."
      ],
      squads: [
        "Welcome to SquadLink, {name}. I'm Meera — the right teammates turn good players into champions.",
        "Great squads are built on trust, {name}. Find players who match your role, language and rhythm.",
        "No more queuing with strangers, {name}. Recruit kindly, communicate clearly, and grow together.",
        "Your perfect fourth is out there, {name}. Browse the rosters here — chemistry wins games.",
        "Here, every roster is a promise, {name}. Choose yours with care and keep it with pride."
      ],
      rankings: [
        "Welcome to the Hall of Fame, {name}. I'm Meera — every point here was earned in real, audited matches.",
        "Legends are made one placement at a time, {name}. See who is leading — then go write your name up there.",
        "This table does not lie, {name}. It honours grind, skill and sportsmanship equally.",
        "Chasing the top starts with one honest game, {name}. Your climb begins today.",
        "Take a moment to admire the leaders, {name} — then imagine your name beside theirs, earned the same honest way."
      ],
      community: [
        "Welcome to the comms, {name}. I'm Meera — stories shared here with kindness make this circuit a family.",
        "Behind every great play is a story, {name}. Share yours, and honour the stories of others."
      ],
      dashboard: [
        "Welcome back, {name}. I'm Meera — your progress, your squad and your record are all kept safe here.",
        "Good to see you again, {name}. Look how far your honest matches have brought you. The next step is yours.",
        "Welcome back, {name}. Rest a moment, plan your next game, and return when you are ready to rise."
      ],
      other: [
        "Welcome, {name}. I'm Meera — may your time in this arena be calm, rewarding and full of good games.",
        "Hello, {name}. Every visitor here matters. Explore gently, compete boldly, and leave kinder than you came."
      ]
    }
  }
};

export const HOST_IDS = Object.keys(ARENA_HOSTS);
const HIDDEN_PREFIXES = ['/admin', '/organizer', '/login', '/signup'];

/* Route -> host + speaking context. Home welcomes with Aanya, the Tournament
   Arena (and each tournament page) is Zara's stage, squads and rankings are
   Meera's, community and the dashboard belong to Aanya. Professional
   workspaces (admin, organizer, auth) stay host-free so nothing is cluttered. */
export function hostContextForPath(pathname) {
  const clean = String(pathname || '/').split('?')[0].split('#')[0] || '/';
  if (HIDDEN_PREFIXES.some(p => clean === p || clean.startsWith(p + '/')))
    return { context: 'hidden', hostId: 'aanya', hidden: true };
  if (clean === '/') return { context: 'home', hostId: 'aanya', hidden: false };
  if (clean.startsWith('/tournaments/')) return { context: 'tournament', hostId: 'zara', hidden: false };
  if (clean === '/tournaments' || clean.startsWith('/tournaments?')) return { context: 'tournaments', hostId: 'zara', hidden: false };
  if (clean.startsWith('/squads')) return { context: 'squads', hostId: 'meera', hidden: false };
  if (clean.startsWith('/rankings')) return { context: 'rankings', hostId: 'meera', hidden: false };
  if (clean.startsWith('/community')) return { context: 'community', hostId: 'aanya', hidden: false };
  if (clean.startsWith('/dashboard')) return { context: 'dashboard', hostId: 'aanya', hidden: false };
  return { context: 'other', hostId: 'meera', hidden: false };
}

export const firstNameOf = name => String(name || '').trim().split(/\s+/).filter(Boolean)[0] || '';

/* Personalise a line: {name} becomes the player's first name, or a warm,
   respectful "Sir" for guests — "Welcome, Sir" — per the house greeting. */
export function fillHostLine(line, name) {
  const who = firstNameOf(name) || 'Sir';
  return String(line).split('{name}').join(who);
}

/* Deal a fresh line for a host in a context. `avoid` (the line currently on
   screen) is respected whenever the pool has more than one line, so tapping
   "Another word" or re-entering a page never repeats the same words twice. */
export function pickHostLine(hostId, context, { name = '', random = Math.random, avoid = '' } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pool = (host.lines && host.lines[context]) || [];
  const fallback = (host.lines && host.lines.other) || [];
  const choices = pool.length ? pool : fallback;
  if (!choices.length) return '';
  let pick = choices[Math.floor(random() * choices.length) % choices.length];
  if (choices.length > 1 && avoid) {
    let guard = 0;
    while (fillHostLine(pick, name) === avoid && guard++ < 8)
      pick = choices[Math.floor(random() * choices.length) % choices.length];
    if (fillHostLine(pick, name) === avoid)
      pick = choices.find(c => fillHostLine(c, name) !== avoid) || pick;
  }
  return fillHostLine(pick, name);
}

/* The one host dock, rendered by the shell on every page (outside <main>, so
   SPA swaps never duplicate it and no existing page section moves). The full
   host data travels once inside a <template> so app.js can greet on client
   navigations with zero extra requests. `esc`/`version` are the shell's. */
export function arenaHostMarkup({ path, userName = '', esc, version }) {
  const { context, hostId, hidden } = hostContextForPath(path);
  const host = ARENA_HOSTS[hostId];
  const who = firstNameOf(userName);
  const line = pickHostLine(hostId, context === 'hidden' ? 'home' : context, { name: who });
  const data = esc(JSON.stringify({
    hosts: ARENA_HOSTS,
    versions: Object.fromEntries(HOST_IDS.map(id => { const f = ARENA_HOSTS[id].image; return [f, version(f)]; }))
  }));
  const img = (h) => `/${h.image}?v=${version(h.image)}`;
  return `<aside class="arena-host" data-arena-host data-host-context="${esc(context)}" data-host-user="${esc(who)}" aria-labelledby="arena-host-title"${hidden ? ' hidden' : ''}>
<template data-arena-host-data>${data}</template>
<div class="arena-host-card" data-host-card>
<img class="arena-host-photo" data-host-photo src="${esc(img(host))}" width="${host.width}" height="${host.height}" alt="${esc(host.alt)}" loading="lazy" decoding="async">
<div class="arena-host-copy">
<h2 class="sr-only" id="arena-host-title">Your arena host</h2>
<p class="arena-host-role" data-host-role>${esc(host.role)}</p>
<p class="arena-host-name" data-host-name>${esc(host.name)}</p>
<p class="arena-host-line" data-host-line>${esc(line)}</p>
<div class="arena-host-actions">
<button type="button" class="arena-host-btn" data-host-next>Another word</button>
<button type="button" class="arena-host-btn arena-host-hide" data-host-hide>Hide</button>
</div>
<div class="arena-host-switch" role="group" aria-label="Choose your host">${HOST_IDS.map(id => `<button type="button" data-host-pick="${id}" aria-pressed="${id === hostId ? 'true' : 'false'}">${esc(ARENA_HOSTS[id].name)}</button>`).join('')}</div>
</div>
</div>
</aside>
<button type="button" class="arena-host-reopen" data-host-show hidden>Meet your host</button>`;
}
