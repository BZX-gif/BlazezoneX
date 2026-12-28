/* BlazeZoneX arena hosts — three elegant hosts who greet players in context.
   Pure, stateless data + helpers: the server renders the right host for the
   first paint (and for no-JS visitors), and public/app.js reuses the same
   data (embedded once in the host dock) to greet on SPA navigations and to
   deal a fresh line every time a host appears, react when the character is
   tapped (double-tap for her secret), chat two-way with tappable answers,
   run Meera's community poll, celebrate real events and milestones, wear
   seasonal outfits in season, evening gowns at the sign-in doorway, and collect as footer stickers. Lines never
   invent activity, prizes or results — they welcome, encourage fair play
   and point at real features (free entry, squads, audited records). */

export const ARENA_HOSTS = {
  aanya: {
    id: 'aanya',
    name: 'Aanya',
    role: 'Admin host',
    image: 'host-aanya.png',
    width: 286,
    height: 640,
    alt: 'Illustrated Russian Aanya, the BlazeZoneX admin host in an elegant black evening gown',
    flirty: [
      "Well hello, {name} — the arena feels brighter the moment you walk in. Ready to turn a few heads in today's lobby?",
      "Looking sharp today, {name}. Careful — that much confidence should be illegal in a 1v1.",
      "There you are, {name}. I was just starting to miss your main-character energy.",
      "Welcome back, {name}. Just so you know, the lobby has been quietly waiting for its favourite player."
    ],
    guestLines: [
      "New here, {name}? Join BlazeZoneX free in a minute — sign up, claim your handle, and your first lobby is waiting.",
      "First-time feeling, {name}? Create your free account to join tournaments, build a squad and save your results.",
      "Welcome in, {name}. If you love this place already, wait till your name is on the leaderboard — sign up free to begin."
    ],
    interactions: [
      { text: "Quick question, {name} — solo glory today, or squad chemistry? Tell me with a tap below.", links: [['Solo glory', '/tournaments?mode=Solo'], ['Find my squad', '/squads']] },
      { text: "I have saved you the good lobby energy, {name}. Shall we put it to work?", links: [['Open lobbies', '/tournaments?state=Registration+open&slots=1'], ['Hall of fame', '/rankings']] },
      { text: "Your arena, your rules, {name} — where shall we begin today's story?", links: [['Browse tournaments', '/tournaments'], ['Meet the community', '/community']] }
    ],
    guestInteractions: [
      { text: "Enjoying the tour, {name}? One free signup and this arena is yours — log in anytime.", links: [['Sign up free', '/signup'], ['Browse tournaments', '/tournaments']] },
      { text: "Curious where you stand, {name}? Have a peek at the legends — then come claim your place.", links: [['Hall of fame', '/rankings'], ['Find a squad', '/squads?recruiting=1']] }
    ],
    sticker: { message: 'Welcome home, champion — your first lobby awaits.', href: '/', cta: 'Start at home' },
    seasonal: { image: 'host-aanya-diwali.png', width: 396, height: 640, alt: 'Illustrated Russian Aanya in a maroon and gold Diwali gown holding a lit diya lamp', from: '10-18', to: '11-12' },
    auth: { image: 'host-aanya-auth.png', width: 261, height: 640, alt: 'Illustrated Russian Aanya in an elegant black satin evening gown with a thigh-high slit' },
    tapLines: [
      "Oh! A tap, {name} — I felt that. Tap me again for a secret… and tap my words when you've heard enough.",
      "Careful, {name} — tap me again and I might start expecting this every visit.",
      "You have my full attention now, {name}. The arena can wait thirty seconds.",
      "Tap received, {name}. Consider yourself officially noticed by the admin herself."
    ],
    doubleTapLine: "A double-tap, {name}? Bold. Between us — the lobby you want opens sooner than the others. Check the open slots first. — Aanya's little secret.",
    goodbye: [
      "Off you go, {name} — I'll be right here when the arena calls.",
      "Until next lobby, {name}. Play fair, play fearless.",
      "Dismissed with love, {name}. Your host approves of your efficient wandering."
    ],
    returning: [
      "Welcome back, {name}. Absence makes the lobby grow fonder — glad you're here.",
      "Back again, {name}? The arena kept your place warm. It always does.",
      "Returning champion energy, {name}. We noticed — and quietly cheered."
    ],
    daypart: {
      morning: ["Good morning, {name} — early grind or first lobby of the day? Either way, welcome home."],
      evening: ["Good evening, {name} — the arena glows a little warmer at this hour. Settle in."],
      night: ["Still up, {name}? Late-night grinders are my favourite guests. Welcome in."]
    },
    festival: {
      diwali: [
        "Happy Diwali, {name} — may your drops be bright and your lobbies full of light. Shubh Deepavali!",
        "Diwali at BlazeZoneX, {name}: good games, warm squads, and four lamps of luck already lit for you."
      ],
      newyear: [
        "Happy New Year, {name}! A fresh season, a clean slate, and the same fearless welcome — let's make this year yours.",
        "New year, new clutch, {name}. Season 01 is calling your name."
      ],
      eid: [
        "Eid Mubarak, {name} — may your break be restful and your return to the arena triumphant.",
        "Eid greetings, {name}. The circuit wishes you and your squad a joyful, peaceful Eid."
      ]
    },
    deepLink: [
      "{mode} mode — noted, {name}. Aanya has excellent taste in formats.",
      "Ah, the {mode} queue. Filter honoured, champion. Shall we find your lobby?"
    ],
    tips: {
      home: [{ text: "Host tip: filter tournaments by mode and open slots to find a lobby instantly — no endless scrolling.", links: [['Find open lobbies', '/tournaments?state=Registration+open&slots=1']] }],
      tournaments: [{ text: "Registration closes exactly when a lobby fills — claim your slot early and you never miss matchday.", links: [['Browse tournaments', '/tournaments']] }],
      squads: [{ text: "Squads that state a role and play-time recruit noticeably faster — captains, fill the form with rhythm in mind.", links: [['Meet squads', '/squads?recruiting=1']] }],
      rankings: [{ text: "Career points come only from completed, public tournaments — every honest match moves your name up.", links: [['See the rankings', '/rankings']] }],
      community: [{ text: "Shared clutches lift the whole circuit — post yours with a kind word for a rival and watch the cheers roll in.", links: [['Visit the comms', '/community']] }],
      dashboard: [{ text: "Your joined tournaments and upcoming rooms live on your dashboard — check it before matchday.", links: [['Open dashboard', '/dashboard']] }],
      auth: [{ text: "Aanya's doorway tip: new here, {name}? Creating your free account takes a minute — the sign-up form is right here.", links: [['Sign up free', '/signup']] }],
      default: [{ text: "Free tournaments, honest hosts, clear rules — every arena door here is open to you, {name}.", links: [['Explore the arena', '/tournaments']] }]
    },
    chats: [
      { id: 'grand-tour', text: "First visit? I could show you around the arena myself, {name}. Tournaments, squads, rankings — the full circuit.", answers: [
        { label: 'Show me around', action: 'guide', react: "Wonderful. Follow me, {name} — tournaments first, they're Zara's pride and joy." },
        { label: 'Just browsing', href: '/tournaments', react: "Browsing is a fine strategy, {name}. The lobbies will keep." }
      ] },
      { id: 'format-pick', text: "Tell me honestly, {name} — is today a solo-glory day or a squad-chemistry day?", answers: [
        { label: 'Solo glory', href: '/tournaments?mode=Solo', react: "Solo it is, {name}. Brave. Zara will keep your slot warm." },
        { label: 'Squad day', href: '/squads', react: "A squad day — wise. Meera will find you your people." }
      ] }
    ],
    events: {
      posted: [
        "Posted! The comms just got brighter, {name}. Kind words travel fast here.",
        "Your story is live, {name}. The circuit thanks you for sharing it."
      ],
      won: [
        "A win! {name}, the arena felt that one. Congratulations, champion.",
        "That's how it's done, {name} — recorded, verified, celebrated. Well played."
      ],
      rankUp: [
        "Moving up the table, {name}? The Hall of Fame notices climbers like you.",
        "Points earned, position improved — {name}, your grind is showing. Beautiful."
      ],
      anniversary: [
        "Happy arena anniversary, {name}! A whole year of honest games — Aanya raises a glass to you.",
        "One more year of {name} in this arena. Thank you for growing with us."
      ]
    },
    nudges: {
      default: ["Still browsing, {name}? No rush — the lobbies aren't going anywhere. Well, most of them."],
      tournaments: ["Still deciding? Registration-open lobbies fill fast — trust me, I've watched it happen."],
      squads: ["Your perfect fourth is one roster away, {name}. Take your time — chemistry can't be rushed."],
      rankings: ["Admiring the legends, {name}? Good. Now imagine your name there after one honest session."],
      home: ["Take your time, {name}. When you're ready, a free signup takes a minute."],
      community: ["Reading the stories? The best clutches always spark a sequel. Yours could be next."],
      dashboard: ["All yours, {name} — your matches, your squads, your record. Plan the next step whenever you're ready."]
    },
    goals: {
      gap: [
        "You are {gap} points behind the player above you, {name} — one strong placement session and that view changes.",
        "Just {gap} points to the next name up, {name}. The climb is closer than it looks."
      ],
      slots: [
        "Your squad could still welcome {slots} more, {name} — the right faces make all the difference.",
        "Open seats at your squad's table: {slots}, {name}. Shall we fill them with the right people?"
      ]
    },
    crossover: [
      { from: 'meera', text: "Meera whispered: 'Your squad page is looking lovely today — open seats and all.'" },
      { from: 'zara', text: "Zara sent word: 'Open lobbies are filling. Tell {name} to claim a slot before someone braver does.'" }
    ],
    guide: {
      home: { text: "And this is home, {name} — your lobby door. Everything starts here.", chip: ['Next: Tournaments', '/tournaments'] },
      tournaments: { text: "Zara's Tournament Arena. Solo, Duo or Squad — filter by format and open slots, then claim yours.", chip: ['Next: Squads', '/squads'] },
      squads: { text: "SquadLink, Meera's domain. Recruit by role and rhythm — chemistry wins games here.", chip: ['Next: Rankings', '/rankings'] },
      rankings: { text: "The Hall of Fame — every point earned in completed, public matches. Honest numbers only.", chip: ['Next: Community', '/community'] },
      community: { text: "The comms — stories, clutches and kind words. This is where the circuit talks.", chip: ['Finish tour', '/dashboard'] },
      dashboard: { text: "Tour complete, {name}! Your dashboard keeps your tournaments, squads and record in one place. Now go make it yours." },
      tournament: { text: "Every tournament page is Zara's stage — rules up top, schedule clear, fair play always.", chip: ['Keep exploring', '/tournaments'] },
      other: { text: "Every corner of this arena has a host watching over it, {name}. Keep exploring.", chip: ['Keep exploring', '/tournaments'] }
    },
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
      auth: [
        "Welcome in, {name}. One quick sign-in and the arena is yours — Aanya kept your lobby warm.",
        "Good to see you, {name}. Sign in and your tournaments, squad and points are right where you left them.",
        "Ah, the doorway to the arena, {name}. Step in — your handle and your first lobby are minutes away."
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
    flirty: [
      "Back again, {name}? The Tournament Arena missed you — and frankly, so did the trophy.",
      "Looking like a champion today, {name}. I saved you the good lobby energy.",
      "Well, well, {name} — come to claim another Booyah? I like the confidence.",
      "There is my favourite contender, {name}. Shall we find you a lobby worthy of you?"
    ],
    guestLines: [
      "New to the arena, {name}? Sign up free, pick Solo, Duo or Squad, and claim your first lobby today.",
      "Your first tournament is one free signup away, {name} — log in or create an account and step in.",
      "Welcome, {name}. Champions begin with one click — sign up free and let me find you a match."
    ],
    interactions: [
      { text: "Feeling lucky, {name}? Pick your battlefield and I'll keep your slot warm.", links: [['Open lobbies', '/tournaments?state=Registration+open&slots=1'], ['Solo glory', '/tournaments?mode=Solo']] },
      { text: "Duo or Squad tonight, {name}? Your lobby is one tap away.", links: [['Duo tournaments', '/tournaments?mode=Duo'], ['Squad rooms', '/tournaments?mode=Squad']] },
      { text: "Show me that champion confidence, {name} — where do we strike first?", links: [['Find a tournament', '/tournaments'], ['Compare rankings', '/rankings']] }
    ],
    guestInteractions: [
      { text: "First lobby nerves, {name}? Totally normal. Sign up free and I'll walk you in.", links: [['Sign up free', '/signup'], ['How it works', '/info/toolkit']] },
      { text: "Shall we find you a team, {name}? Great players never queue alone for long.", links: [['Find a squad', '/squads?recruiting=1'], ['Browse tournaments', '/tournaments']] }
    ],
    sticker: { message: 'Pick your format, claim your slot, play fearless.', href: '/tournaments', cta: 'Enter the arena' },
    seasonal: { image: 'host-zara-trophy.png', width: 345, height: 640, alt: 'Illustrated Zara in a shimmering gold gown proudly holding a gold trophy', from: '12-26', to: '01-03' },
    auth: { image: 'host-zara-auth.png', width: 333, height: 640, alt: 'Illustrated Zara in a shimmering crimson sequin evening gown with a thigh-high slit' },
    tapLines: [
      "A tap from {name}! Careful — champions who tap the host get noticed. Tap my words to send me off.",
      "Yes, {name}? I am listening. The trophy can wait — barely.",
      "Ooh, attention, {name}. Say the word and I'll find you the fastest-filling lobby in the arena.",
      "Tapped and logged, {name}. Zara remembers her favourites."
    ],
    doubleTapLine: "Double-tap confession, {name}: the fastest way up the table is a full squad you trust. Solo is glory — squads are history.",
    goodbye: [
      "Go on then, {name} — claim that slot before someone braver does.",
      "Off to glory, {name}. I'll keep the trophy polished.",
      "Dismissed! Now go turn that confidence into points."
    ],
    returning: [
      "Welcome back, {name}! The lobbies missed your aim. One brave click?",
      "There you are, {name}. Return of the contender — the arena noticed before I did.",
      "Back for more, {name}? Good. Champions always come back for another lobby."
    ],
    daypart: {
      morning: ["Morning, {name}! Early lobbies, fresh aim — my favourite kind of champion."],
      evening: ["Evening, {name} — prime time. The lobbies are warm and the trophy is polished."],
      night: ["Burning the midnight oil, {name}? Night lobbies hit different. Welcome in."]
    },
    festival: {
      diwali: [
        "Happy Diwali, {name}! May your season sparkle brighter than the lamps — and your placements glow brighter still.",
        "Diwali nights and full lobbies, {name}. That's the good stuff. Shubh Deepavali!"
      ],
      newyear: [
        "Happy New Year, {name}! New season, same trophy — and it could have your name on it.",
        "A brand-new year of champions, {name}. First lobby decides the story."
      ],
      eid: [
        "Eid Mubarak, {name}! Rest well — the trophy isn't going anywhere, and neither is your ambition.",
        "Eid greetings, {name}. Joy to you and your squad, from your tournament host."
      ]
    },
    deepLink: [
      "{mode} queue recognised, {name}. Filter on, champion mode engaged.",
      "The {mode} bracket, {name}? Bold taste. Let's find your lobby."
    ],
    tips: {
      tournaments: [{ text: "Host tip: Duo and Squad rooms fill in waves — register when registration opens and your team never watches from outside.", links: [['See open lobbies', '/tournaments?state=Registration+open&slots=1']] }],
      tournament: [{ text: "Zara's briefing tip: read the rules before matchday and keep room details inside the lobby — smooth tournaments start prepared.", links: [['How tournaments run', '/info/toolkit']] }],
      home: [{ text: "Free entry, verified results, honest hosts — filter by mode and claim a slot in under a minute.", links: [['Browse tournaments', '/tournaments']] }],
      rankings: [{ text: "Points only count from completed public tournaments, {name} — pick verified lobbies and climb clean.", links: [['Career rankings', '/rankings']] }],
      squads: [{ text: "A registered squad beats a last-minute queue every time — build yours before tournament day, not during it.", links: [['Find a squad', '/squads?recruiting=1']] }],
      community: [{ text: "Share a result with grace — winners who praise rivals earn the loudest cheers in this arena.", links: [['Celebrate in the comms', '/community']] }],
      dashboard: [{ text: "Your upcoming matches wait on your dashboard — check room access before the lobby opens.", links: [['My dashboard', '/dashboard']] }],
      auth: [{ text: "Zara's doorway tip: sign in, then claim an open lobby before the wave fills it — regulars always do.", links: [['Open lobbies', '/tournaments?state=Registration+open&slots=1']] }],
      default: [{ text: "Claim early, play fair, log results — that's the Zara formula for a clean season.", links: [['Open the arena', '/tournaments']] }]
    },
    chats: [
      { id: 'lucky-lobby', text: "Feeling lucky, {name}? Give me a format and I'll point you at the friendliest open lobby.", answers: [
        { label: 'Solo, please', href: '/tournaments?mode=Solo', react: "Solo glory. Bold, {name} — the bracket is yours to conquer." },
        { label: 'Squad energy', href: '/tournaments?mode=Squad', react: "Squad energy! Bring your people — I'll keep the lobby loud." }
      ] },
      { id: 'first-lobby', text: "First trophy nerves are real, {name}. Want my honest advice for lobby one?", answers: [
        { label: 'Yes, please', href: '/info/toolkit', react: "Advice logged: prepare early, play clean, and let the table remember you kindly." },
        { label: "I've got this", href: '/tournaments', react: "Confidence! I like it, {name}. Go claim that slot." }
      ] }
    ],
    events: {
      joined: [
        "Slot claimed, {name}! This lobby just got interesting. See you at matchday — play fair, play fearless.",
        "You're in, {name}! Registration logged. Now warm up that aim."
      ],
      firstJoined: [
        "Your very first lobby, {name}! Zara remembers everyone's first — make it count, champion.",
        "First registration logged, {name}. Every legend's story starts exactly here. Welcome to the arena."
      ],
      left: [
        "No hard feelings, {name} — slots taken today can be claimed tomorrow. The arena stays open.",
        "Withdrawn and noted, {name}. When you're ready, a braver lobby awaits."
      ],
      won: [
        "A champion's result, {name}! The table remembers — and so will I. Congratulations!",
        "Verified win logged, {name}. That's trophy behaviour. Take the bow."
      ],
      rankUp: [
        "Climbing, {name}? I saw the points move. The trophy shelf has your name warming up.",
        "Up the table you go, {name}. Keep that pace and the lobby will know your name."
      ],
      anniversary: [
        "A year of {name} in my arena! Happy anniversary, champion — here's to the next trophy.",
        "One full year, {name}. Zara applauds — loudly, and with confetti energy."
      ]
    },
    nudges: {
      default: ["Still here, {name}? The arena loves a thinker — but lobbies love a decider more."],
      tournaments: ["Tick tock, {name} — open lobbies fill in waves. Claim first, decide details second."],
      tournament: ["Reviewed the rules yet, {name}? Prepared players make happy hosts."],
      rankings: ["Staring up at the top, {name}? Everyone up there once stared too. Your turn is earned, not given."],
      home: ["Still hovering, {name}? One click and you're browsing live lobbies — free, fair, verified."],
      squads: ["A squad is just strangers until the first win, {name}. Go say hello to a roster."],
      community: ["Read every story? Now write yours, {name} — the comms reward the brave."],
      dashboard: ["Your next match won't schedule itself, {name}. Have a look and lock something in."]
    },
    goals: {
      gap: [
        "{gap} points behind the player above you, {name}. One monster lobby and you're looking down at them.",
        "The gap is {gap} points, {name}. That's one honest, brave session — shall we?"
      ],
      slots: [
        "Your squad table still has {slots} open chair(s), {name} — fill them before tournament day.",
        "{slots} seats empty at your squad's table, {name}. Great teams don't queue incomplete."
      ]
    },
    crossover: [
      { from: 'meera', text: "Meera asked me to tell you: 'Rankings update after every completed match. Your name belongs up there.'" },
      { from: 'aanya', text: "Aanya's admin note, relayed by Zara: 'Free entry, {name} — there is no reason to wait.'" }
    ],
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
      auth: [
        "The champion's doorway, {name}. Sign in and your lobbies are waiting exactly where you left them.",
        "Welcome, {name}. One quick sign-in — then claim a slot like you mean it."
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
    width: 276,
    height: 640,
    alt: 'Illustrated Italian Meera, the BlazeZoneX squad and rankings host in an elegant teal outfit',
    flirty: [
      "Hello again, {name} — you have a way of making this arena feel like home.",
      "Welcome back, {name}. That determined look suits you — the leaderboard won't know what hit it.",
      "Good to see you, {name}. Between us, the Hall of Fame has been saving you a spot.",
      "There you are, {name}. Ready to make the rankings a little jealous today?"
    ],
    guestLines: [
      "New here, {name}? Sign up free to meet your squad and start climbing the Hall of Fame.",
      "First visit, {name}? Create your free account — your squad and your first points are waiting.",
      "Welcome in, {name}. Log in or sign up free, and let your journey to the top begin."
    ],
    interactions: [
      { text: "Who lifts you higher, {name} — a great squad or a brave solo run? Choose your path.", links: [['Find a squad', '/squads?recruiting=1'], ['Solo glory', '/tournaments?mode=Solo']] },
      { text: "The leaderboard is watching, {name}. Ready to give it something to talk about?", links: [['Hall of fame', '/rankings'], ['Open lobbies', '/tournaments?state=Registration+open&slots=1']] },
      { text: "Every legend needs a witness, {name}. Share your next story with the circuit.", links: [['Community', '/community'], ['Find tournaments', '/tournaments']] }
    ],
    guestInteractions: [
      { text: "New faces are our favourite faces, {name}. Join free and find your people here.", links: [['Sign up free', '/signup'], ['Meet squads', '/squads']] },
      { text: "Dreaming of the top, {name}? Take one honest step — it starts with a free account.", links: [['Sign up free', '/signup'], ['See the leaders', '/rankings']] }
    ],
    sticker: { message: 'Great squads, honest rankings — together we rise.', href: '/squads', cta: 'Find your squad' },
    seasonal: { image: 'host-meera-winter.png', width: 221, height: 640, alt: 'Illustrated Italian Meera in a teal winter coat and cream scarf holding a warm mug', from: '12-01', to: '02-28' },
    auth: { image: 'host-meera-auth.png', width: 277, height: 640, alt: 'Illustrated Italian Meera in an emerald satin evening gown with a thigh-high slit' },
    tapLines: [
      "A gentle tap, {name}? I noticed. Tap my words when you're ready to wander on.",
      "Hello hello, {name} — tapping the rankings host. Bold and charming.",
      "You have my attention, {name}. Shall we talk squads, standings, or just good games?",
      "Tap logged with a smile, {name}. Meera remembers the kind ones."
    ],
    doubleTapLine: "Secret's out, {name}: the fastest risers in the Hall of Fame play in stable squads. Chemistry first, points follow. — Meera, confidentially",
    goodbye: [
      "Go gently, {name} — your squad and your standings will keep. Until next time.",
      "Safe travels through the arena, {name}. I'll keep the table honest.",
      "Arrivederci for now, {name} — come back and tell me how it went."
    ],
    returning: [
      "Welcome back, {name}. Home feels right with you in it. How have the games been treating you?",
      "There you are, {name}. The Hall of Fame kept a seat warm — it always does for regulars.",
      "Back again, {name}? Good days in this arena start exactly like this."
    ],
    daypart: {
      morning: ["Buongiorno, {name} — fresh morning, fresh standings. A good day to climb."],
      evening: ["Buonasera, {name} — the arena is calm and the squads are talkative tonight. Welcome."],
      night: ["A quiet night owl, {name}? The late session suits you. The table is yours to study."]
    },
    festival: {
      diwali: [
        "Happy Diwali, {name} — may your squad's light burn bright all season. Shubh Deepavali.",
        "From my heart to your lobby, {name}: a bright, kind, victorious Diwali."
      ],
      newyear: [
        "Happy New Year, {name} — may this season bring your squad closer and your name higher.",
        "New year in the Hall of Fame, {name}. Let's write your chapter in it."
      ],
      eid: [
        "Eid Mubarak, {name} — peace to you and your squad, today and always.",
        "Eid greetings, {name}. Rest, celebrate, and return when you're ready to rise."
      ]
    },
    deepLink: [
      "{mode} mode, {name}? Noted with admiration — Meera likes a player with a format.",
      "You filtered by {mode}, {name}. The right search makes the right squad — and the right lobby."
    ],
    tips: {
      squads: [{ text: "Meera's recruiting tip: captains who list a role, language and play-time find their fourth noticeably faster.", links: [['Squads recruiting now', '/squads?recruiting=1']] }],
      rankings: [{ text: "Career points are audited from completed public matches — steady honest placements beat one lucky game.", links: [['See career rankings', '/rankings']] }],
      home: [{ text: "Squads with a stated rhythm — language, role, play-time — hold together through every tournament.", links: [['Browse squads', '/squads']] }],
      tournaments: [{ text: "Enter with a formed squad when you can, {name} — registered teams keep their lobby together.", links: [['Tournaments', '/tournaments']] }],
      community: [{ text: "A kind comment on a rival's clutch earns more respect here than a hundred boasts. Share the glory.", links: [['Community stories', '/community']] }],
      dashboard: [{ text: "Your squads and career points live on your dashboard — a quick check keeps ambitions honest.", links: [['Open dashboard', '/dashboard']] }],
      auth: [{ text: "Meera's doorway tip: sign in and your squad page keeps every roster, role and ranking in one safe place.", links: [['Find your squad', '/squads']] }],
      default: [{ text: "Match your rhythm to the right squad, then let the rankings take care of themselves.", links: [['Find your squad', '/squads']] }]
    },
    chats: [
      { id: 'fourth-player', text: "Shall we find your missing piece, {name}? Every great squad has one seat still open somewhere.", answers: [
        { label: 'Find my squad-mate', href: '/squads?recruiting=1', react: "Wonderful. Meera-approved players are waiting on the board." },
        { label: 'Show me the leaders', href: '/rankings', react: "Ambitious — I adore it. Study the table, then climb it." }
      ] },
      { id: 'climb-or-cheer', text: "Today, {name} — are we climbing the table, or cheering the legends from the Hall of Fame?", answers: [
        { label: 'Climb', href: '/tournaments', react: "Climb it is. One honest placement at a time, {name}." },
        { label: 'Cheer & learn', href: '/rankings', react: "Learning from legends is a champion's habit. Enjoy the view." }
      ] }
    ],
    events: {
      squadCreated: [
        "A new squad is born! {name}, captain — may your roster be loyal and your comms kind.",
        "Squad created, {name}. Meera has logged it with a smile. Now, the fun part: recruiting."
      ],
      squadJoined: [
        "Welcome to the roster, {name}! A new squad just got stronger. Chemistry time.",
        "You're in, {name} — Meera approves of this team already. Make them proud."
      ],
      requested: [
        "Request sent, {name}. Captains respect a clear, kind note — fingers crossed for a fast yes.",
        "Your request is with the captain, {name}. Good squads answer good players quickly."
      ],
      posted: [
        "A new story in the comms, {name} — thank you for sharing it with the circuit.",
        "Posted with heart, {name}. The community grows one honest story at a time."
      ],
      won: [
        "A verified win, {name}! The Hall of Fame just got a new story to tell. Bravissima.",
        "Victory recorded, {name} — earned cleanly, celebrated loudly. Well done."
      ],
      rankUp: [
        "Climbing again, {name}? The table rewards patience, and yours is paying off beautifully.",
        "Points up, position up — {name}, your honest grind is becoming a legend in progress."
      ],
      anniversary: [
        "Happy anniversary, {name} — a year of your honest games in this arena. Meera is grateful.",
        "Another year of {name} here. Thank you for growing with us, truly."
      ]
    },
    nudges: {
      default: ["Still here, {name}? Take your time — Meera's favourite guests always find their place."],
      squads: ["Still browsing rosters, {name}? The right fourth is one kind message away."],
      rankings: ["Studying the leaders, {name}? Notice how every name there started with a single placement."],
      home: ["No rush, {name} — but your first honest climb is one click closer than it feels."],
      tournaments: ["Formats are many, {name}, but open lobbies are few. When ready, claim boldly."],
      community: ["Lurking is fine, {name} — but your story could be the one the circuit quotes tonight."],
      dashboard: ["Everything you have earned, kept safe here, {name}. Plan the next honest step whenever ready."]
    },
    goals: {
      gap: [
        "Only {gap} points between you and the name above, {name}. The Hall of Fame loves a close chase.",
        "You trail the next player by {gap} points, {name} — one strong session rewrites that story."
      ],
      slots: [
        "Your squad still welcomes {slots} more, {name}. The right teammates turn potential into podium.",
        "{slots} open seat(s) at your table, {name} — shall we find faces that fit?"
      ]
    },
    crossover: [
      { from: 'zara', text: "Zara insisted I pass this on: 'Open lobbies, {name} — before someone braver claims them.'" },
      { from: 'aanya', text: "A word from Aanya, delivered warmly: 'Tell {name} the free signup takes one minute.'" }
    ],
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
      auth: [
        "Welcome home, {name}. Sign in and your squad, your points and your story are all kept safe here.",
        "Buongiorno, {name} — the arena door is open. Sign in and let your climb continue."
      ],
      other: [
        "Welcome, {name}. I'm Meera — may your time in this arena be calm, rewarding and full of good games.",
        "Hello, {name}. Every visitor here matters. Explore gently, compete boldly, and leave kinder than you came."
      ]
    }
  }
};

export const HOST_IDS = Object.keys(ARENA_HOSTS);
const HIDDEN_PREFIXES = ['/admin', '/organizer'];
const AUTH_PREFIXES = ['/login', '/signup'];

/* Route -> host + speaking context. Home welcomes with Aanya, the Tournament
   Arena (and each tournament page) is Zara's stage, squads and rankings are
   Meera's, community and the dashboard belong to Aanya. The sign-in/sign-up
   doorway stays host-free (no floating host on /login or /signup; the footer
   stickers there still wear the evening looks). Admin and organizer
   workspaces stay host-free too so nothing is cluttered. */
export function hostContextForPath(pathname) {
  const clean = String(pathname || '/').split('?')[0].split('#')[0] || '/';
  if (AUTH_PREFIXES.some(p => clean === p || clean.startsWith(p + '/')))
    return { context: 'auth', hostId: 'aanya', hidden: true };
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
   screen) is respected whenever the pool has more than one line, so
   re-entering a page never repeats the same words twice. Signed-in players
   also hear the host's playful `flirty` compliments; guests instead hear
   `guestLines` inviting them to sign up or log in — never both. */
export function pickHostLine(hostId, context, { name = '', random = Math.random, avoid = '' } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pool = (host.lines && host.lines[context]) || [];
  const fallback = (host.lines && host.lines.other) || [];
  const extra = firstNameOf(name) ? (host.flirty || []) : (host.guestLines || []);
  const choices = (pool.length ? pool : fallback).concat(extra);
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

/* Seasonal outfits and festival greetings key off MM-DD windows (inclusive).
   A window whose end precedes its start wraps across the new year. */
const mmddOf = d => `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inWindow = (mmdd, from, to) => from <= to ? (mmdd >= from && mmdd <= to) : (mmdd >= from || mmdd <= to);
export function seasonalVariantFor(hostId, date = new Date()) {
  const s = (ARENA_HOSTS[hostId] || {}).seasonal;
  return s && inWindow(mmddOf(date), s.from, s.to) ? s : null;
}
/* Festival windows are generous approximations around the lunar dates, which
   drift a few days year to year — these are greetings, not a calendar service. */
export function festivalForDate(date = new Date()) {
  const m = mmddOf(date);
  if (inWindow(m, '10-18', '11-12')) return 'diwali';
  if (inWindow(m, '12-26', '01-03')) return 'newyear';
  if (inWindow(m, '03-10', '04-01') || inWindow(m, '05-17', '06-06')) return 'eid';
  return null;
}
export function daypartForHour(h) {
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 17 && h < 22) return 'evening';
  if (h >= 22 || h < 5) return 'night';
  return 'day';
}

/* Pick from any pool (strings or objects) honouring the never-repeat rule. */
function pickFromPool(pool, { name = '', random = Math.random, avoid = '', textOf = null } = {}) {
  if (!pool || !pool.length) return null;
  const text = p => fillHostLine(textOf ? textOf(p) : p, name);
  let pick = pool[Math.floor(random() * pool.length) % pool.length];
  if (pool.length > 1 && avoid) {
    let guard = 0;
    while (text(pick) === avoid && guard++ < 8)
      pick = pool[Math.floor(random() * pool.length) % pool.length];
    if (text(pick) === avoid) pick = pool.find(c => text(c) !== avoid) || pick;
  }
  return pick;
}

/* Sometimes a host asks the visitor to interact: with some probability she
   deals an `interactions` (signed-in) or `guestInteractions` (guest) prompt
   plus tappable suggestion links instead of a plain line. The never-repeat
   `avoid` rule applies across both kinds of message.
   Richer appearances stack on top, in order: festival greetings (in season),
   returning-visitor welcomes, two-way `chats` (answers are chips with
   reactions), interaction prompts, real-stat goal nudges (when `stats` are
   supplied by the client), contextual tips, inter-host crossover lines,
   daypart flavour, and finally a plain line. Returns {line, links, kind}
   plus `chat` for two-way chats. `date` is injectable for tests. */
export function pickHostMessage(hostId, context, { name = '', random = Math.random, avoid = '', date = null, stats = null, returning = false } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const d = date || new Date();
  const fresh = line => line && (!avoid || line !== avoid);

  const fest = festivalForDate(d);
  const festPool = fest && host.festival && host.festival[fest];
  if (festPool && festPool.length && random() < 0.34) {
    const picked = pickFromPool(festPool, { name, random, avoid });
    const line = picked ? fillHostLine(picked, name) : '';
    if (fresh(line)) return { line, links: [], kind: 'festival' };
  }
  if (returning && host.returning && host.returning.length && random() < 0.55) {
    const picked = pickFromPool(host.returning, { name, random, avoid });
    const line = picked ? fillHostLine(picked, name) : '';
    if (fresh(line)) return { line, links: [], kind: 'returning' };
  }
  if (host.chats && host.chats.length && random() < 0.14) {
    const chat = pickFromPool(host.chats, { name, random, avoid, textOf: c => c.text });
    const line = chat ? fillHostLine(chat.text, name) : '';
    if (chat && fresh(line)) return { line, links: [], kind: 'chat', chat };
  }
  const pool = firstNameOf(name) ? (host.interactions || []) : (host.guestInteractions || []);
  if (pool.length && random() < 0.30) {
    /* Never repeat the previous line: if the dealt prompt matches it, rotate
       to another prompt from the pool instead of dropping to a plain line. */
    const start = Math.floor(random() * pool.length) % pool.length;
    for (let i = 0; i < pool.length; i++) {
      const it = pool[(start + i) % pool.length];
      const line = fillHostLine(it.text, name);
      if (!avoid || line !== avoid) return { line, links: it.links || [], kind: 'interaction' };
    }
  }
  if (stats) {
    const goalPool = [];
    if (stats.gap != null && stats.gap > 0 && host.goals && host.goals.gap) goalPool.push(...host.goals.gap);
    if (stats.slots > 0 && host.goals && host.goals.slots) goalPool.push(...host.goals.slots);
    if (goalPool.length && random() < 0.20) {
      let line = pickFromPool(goalPool, { name, random, avoid });
      if (line) {
        line = fillHostLine(line, name).split('{gap}').join(String(stats.gap ?? '')).split('{slots}').join(String(stats.slots ?? ''));
        if (!avoid || line !== avoid)
          return { line, links: stats.slots > 0 ? [['Find teammates', '/squads?recruiting=1']] : [['Open lobbies', '/tournaments?state=Registration+open&slots=1']], kind: 'goal' };
      }
    }
  }
  const tips = (host.tips && (host.tips[context] || host.tips.default)) || [];
  if (tips.length && random() < 0.12) {
    const tip = pickFromPool(tips, { name, random, avoid, textOf: t => t.text });
    const line = tip ? fillHostLine(tip.text, name) : '';
    if (tip && fresh(line)) return { line, links: tip.links || [], kind: 'tip' };
  }
  if (host.crossover && host.crossover.length && random() < 0.07) {
    const x = pickFromPool(host.crossover, { name, random, avoid, textOf: c => c.text });
    const line = x ? fillHostLine(x.text, name) : '';
    if (x && fresh(line)) return { line, links: [], kind: 'crossover' };
  }
  const dp = daypartForHour(d.getHours());
  const dpPool = dp !== 'day' && host.daypart && host.daypart[dp];
  if (dpPool && dpPool.length && random() < 0.16) {
    const picked = pickFromPool(dpPool, { name, random, avoid });
    const line = picked ? fillHostLine(picked, name) : '';
    if (fresh(line)) return { line, links: [], kind: 'daypart' };
  }
  return { line: pickHostLine(hostId, context, { name, random, avoid }), links: [], kind: 'line' };
}

/* Event reactions: she responds to something the player just did (joined a
   lobby, created a squad, posted…). Milestones (first lobby, a win, ranking
   up, account anniversary) ride the same rails. */
export function pickEventLine(hostId, kind, { name = '', random = Math.random, avoid = '' } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pick = pickFromPool((host.events && host.events[kind]) || [], { name, random, avoid });
  return pick ? fillHostLine(pick, name) : '';
}
/* Tap reactions: tapping the character deals a tap-only line; a quick double
   tap deals her secret line, which never appears anywhere else. */
export function pickTapLine(hostId, { name = '', random = Math.random, avoid = '', doubleTap = false } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  if (doubleTap && host.doubleTapLine) return fillHostLine(host.doubleTapLine, name);
  const pick = pickFromPool(host.tapLines || [], { name, random, avoid });
  return pick ? fillHostLine(pick, name) : '';
}
/* Idle nudges: one contextual line per section after a minute of stillness. */
export function pickNudgeLine(hostId, context, { name = '', random = Math.random, avoid = '' } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pool = (host.nudges && (host.nudges[context] || host.nudges.default)) || [];
  const pick = pickFromPool(pool, { name, random, avoid });
  return pick ? fillHostLine(pick, name) : '';
}
export function pickGoodbyeLine(hostId, { name = '', random = Math.random } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pick = pickFromPool(host.goodbye || [], { name, random });
  return pick ? fillHostLine(pick, name) : '';
}
/* Deep-link awareness: arriving with ?mode=Duo earns a knowing nod. */
export function pickDeepLinkLine(hostId, mode, { name = '', random = Math.random, avoid = '' } = {}) {
  const host = ARENA_HOSTS[hostId] || ARENA_HOSTS.aanya;
  const pick = pickFromPool(host.deepLink || [], { name, random, avoid });
  return pick ? fillHostLine(pick, name).split('{mode}').join(String(mode || '')) : '';
}

/* Meera's community poll. Seed counts keep day-one results alive; real votes
   are stored by the server and added on top. */
export const HOST_POLL = {
  id: 'meera-drop',
  question: "Meera is asking the circuit",
  ask: "Meera is asking the circuit, {name} — where do good lobbies drop? Tap your vote below.",
  options: [
    { label: 'Pochinok', base: 412 },
    { label: 'Riverside', base: 287 },
    { label: 'Factory', base: 201 }
  ],
  results: {
    majority: [
      "The circuit agrees with you, {name} — {pct}% of {total} players picked {choice}. Meera trusts this crowd.",
      "{pct}% chose {choice}, {name} — the majority has spoken, and you're standing with it."
    ],
    minority: [
      "Bold, {name} — only {pct}% of {total} players picked {choice}. Meera respects an original call.",
      "A minority view, {name}: {pct}% picked {choice} out of {total} votes. The arena remembers its originals."
    ]
  }
};
export function pollResultLine(counts, mine, { name = '', random = Math.random } = {}) {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = counts.indexOf(Math.max(...counts));
  const pct = total && counts[mine] != null ? Math.round(100 * counts[mine] / total) : 0;
  const pool = mine === top ? HOST_POLL.results.majority : HOST_POLL.results.minority;
  const tpl = pool[Math.floor(random() * pool.length) % pool.length];
  return fillHostLine(tpl, name)
    .split('{pct}').join(String(pct))
    .split('{total}').join(String(total))
    .split('{choice}').join(HOST_POLL.options[mine] ? HOST_POLL.options[mine].label : '');
}

/* The one host dock, rendered by the shell on every page (outside <main>, so
   SPA swaps never duplicate it and no existing page section moves). The full
   host data travels once inside a <template> so app.js can greet on client
   navigations with zero extra requests. `esc`/`version` are the shell's.
   One tap on her character or bubble sends her off for good (app.js
   remembers the dismissal across visits); the dock is hidden outright on
   the sign-in/sign-up doorway and in admin/organizer workspaces. */
export function arenaHostMarkup({ path, userName = '', esc, version, now = null }) {
  const { context, hostId, hidden } = hostContextForPath(path);
  const host = ARENA_HOSTS[hostId];
  const who = firstNameOf(userName);
  const date = now || new Date();
  const shown = context === 'auth' && host.auth ? host.auth : (seasonalVariantFor(hostId, date) || host);
  const message = pickHostMessage(hostId, context === 'hidden' ? 'home' : context, { name: who, date });
  const line = message.line;
  const versioned = HOST_IDS.flatMap(id => [ARENA_HOSTS[id].image, ...(ARENA_HOSTS[id].seasonal ? [ARENA_HOSTS[id].seasonal.image] : []), ...(ARENA_HOSTS[id].auth ? [ARENA_HOSTS[id].auth.image] : [])]);
  const data = esc(JSON.stringify({
    hosts: ARENA_HOSTS,
    versions: Object.fromEntries(versioned.map(f => [f, version(f)])),
    poll: HOST_POLL
  }));
  const img = (h) => `/${h.image}?v=${version(h.image)}`;
  return `<aside class="arena-host" data-arena-host data-host-context="${esc(context)}" data-host-user="${esc(who)}" aria-labelledby="arena-host-title"${hidden ? ' hidden' : ''}>
<template data-arena-host-data>${data}</template>
<div class="arena-host-stage" data-host-card data-host-accent="${esc(host.id)}">
<button type="button" class="arena-host-char" data-host-tap aria-label="Dismiss ${esc(host.name)}, your arena host"><img class="arena-host-photo" data-host-photo src="${esc(img(shown))}" width="${shown.width}" height="${shown.height}" alt="" loading="lazy" decoding="async"></button>
<div class="arena-host-bubble" data-host-bubble>
<h2 class="sr-only" id="arena-host-title">Your arena host</h2>
<p class="arena-host-role" data-host-role>${esc(host.name)} · ${esc(host.role)}</p>
<p class="arena-host-line" data-host-line aria-live="polite">${esc(line)}</p>
<span class="arena-host-links" data-host-links${message.links.length ? '' : ' hidden'}>${message.links.map(([label, href]) => `<a class="arena-host-link" href="${esc(href)}">${esc(label)}</a>`).join('')}</span>
<a class="arena-host-cta" data-host-cta href="/signup"${who || context === 'auth' ? ' hidden' : ''}>Sign up free</a>
</div>
</div>
</aside>`;
}

/* Host stickers at the page end (footer): each host as a tilted sticker
   card with her proper message, linking to her section. Portraits reuse
   the dock images (lazy, already cacheable URLs). Visiting a host's section
   collects her sticker (app.js stamps it); collecting all three reveals the
   secret Golden Champion sticker, Zara's trophy portrait. */
export function arenaHostStickers({ esc, version, path = '/' }) {
  const secret = ARENA_HOSTS.zara.seasonal;
  const onAuth = hostContextForPath(path).context === 'auth';
  return `<div class="footer-hosts">
<h2 class="footer-hosts-title">Meet your arena hosts</h2>
<div class="footer-hosts-grid">${HOST_IDS.map(id => {
    const h = ARENA_HOSTS[id], s = h.sticker, shown = onAuth && h.auth ? h.auth : h;
    return `<a class="host-sticker sticker-${id}" data-sticker-host="${id}" href="${esc(s.href)}"><span class="host-sticker-media"><img src="/${shown.image}?v=${version(shown.image)}" width="${shown.width}" height="${shown.height}" alt="" loading="lazy" decoding="async"></span><span class="host-sticker-copy"><b>${esc(h.name)}</b><span>${esc(s.message)}</span><em>${esc(s.cta)}</em></span></a>`;
  }).join('')}
<article class="host-sticker sticker-secret" data-secret-sticker hidden><span class="host-sticker-media"><img src="/${secret.image}?v=${version(secret.image)}" width="${secret.width}" height="${secret.height}" alt="" loading="lazy" decoding="async"></span><span class="host-sticker-copy"><b>Golden Champion</b><span>Collected every host — the arena salutes you, champion.</span><em>Secret sticker unlocked</em></span></article>
</div>
</div>`;
}
