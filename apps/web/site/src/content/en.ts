export const en = {
  // Provisional launch copy. The header, footer and home page read everything above `architecture`.
  nav: {
    blog: 'Blog',
    home: 'Overview',
    architecture: 'Architecture',
    docs: 'Documentation',
    ui: 'Components',
    foundations: 'Design foundations',
  },
  start: 'Setup guide',
  play: 'Play',
  language: 'Language',
  theme: 'Appearance',
  themeToggle: 'Dark theme',
  system: 'System',
  light: 'Light',
  dark: 'Dark',
  skip: 'Skip to content',
  source: 'Source code',
  backTop: 'Back to top',
  footerBody: 'An expedition game set in a tower of 100 floors. Early prototype, open source.',
  footerProject: 'Project',
  repoDocs: 'Repository guides',
  apiGuide: 'API and authentication guide',
  home: {
    title: 'Void Layer: a story-driven RPG with turn-based combat',
    description:
      'A story-driven browser RPG. Choose the route, ready your party, and fight in turns or let them fight for you. Play the first scene with no download or sign-up.',
    sectionsLabel: 'Sections',
    sections: ['The game', 'Races', 'What’s next'],
    headline: 'You are reborn before a hundred-floor tower',
    intro:
      'Void Layer is a story-driven RPG for your browser. Choose the route, ready your party, and fight turn by turn, or let them fight for you.',
    cta: 'Play the first scene',
    note: 'Early prototype, text only for now. No download, no sign-up.',
    ideaTitle: 'Like reading a novel, with you inside it',
    ideaBody:
      'You read a chapter, then a decision comes that is yours to make. It shapes the danger you meet, what you bring back, and what the story tells you next.',
    combatTitle: ['You decide.', 'Your party fights.'],
    steps: [
      [
        'Choose the route',
        'Each path has its own danger and its own reward. You know which one is riskier before you go in.',
      ],
      ['Ready your party', 'Last longer, hit harder, or guard better. There is only time for one.'],
      [
        'Step into the fight',
        'Your party fights on its own, turn by turn, and you can take control whenever you like. If it holds, it brings back an item, a clue, and another decision. If you leave, the expedition goes on until you return.',
      ],
    ],
    racesTitle: ['You arrive as a soul.', 'You choose who to be.'],
    racesBody: 'You will create your character and pick their race. These are the first ones, and more will come.',
    racesLabel: 'Races',
    races: [
      [
        'soul',
        'Soul',
        'This is how you arrive. The rest is up to you.',
        'A soul with turquoise hair and robes, eyes closed and arms open.',
      ],
      [
        'human',
        'Human',
        'A sword at the belt, a cloak on the shoulder, and a lantern to go first.',
        'A human in a red cloak and steel breastplate, holding a lit lantern.',
      ],
      [
        'elf',
        'Elf',
        'A bow on her back and her eyes always on the road.',
        'An elf with a long braid and a green cloak, a bow on her back.',
      ],
      [
        'goblin',
        'Goblin',
        'Carries a hammer where others carry a sword.',
        'A goblin with large ears and a gray beard, in a leather apron with tools.',
      ],
    ],
    racesNote: 'Character creation isn’t playable yet. Today you set out with a ready-made party.',
    worldTitle: 'A world to live in at your own pace',
    worldBody: 'They say great rewards await whoever reaches the last floor. Nobody makes you climb today.',
    promises: [
      ['Money buys no advantage', 'There is no pay-to-win, and there never will be.'],
      ['No daily chores', 'No streaks, no energy that runs out, and no rewards you lose by staying away.'],
      ['Resting isn’t punished', 'Leave for a week if you like, and come back with no penalty.'],
    ],
    progressTitle: 'The tower is just beginning',
    nowTitle: 'Playable now',
    now: [
      'The first scene, with two routes',
      'One preparation to choose before you leave',
      'Expeditions that go on after you close the game',
      'Turn-based combat, automatic or manual',
      'Your progress, saved in your browser',
    ],
    laterTitle: 'Coming later',
    later: [
      'The art on this page, inside the game',
      'Your own character and race',
      'Followers who join you on the way',
      'Other players in the same world',
    ],
    progressBody: 'The code is public. You can read it, follow every change, and propose your own.',
    codeLink: 'See the code on GitHub',
    code: 'Code',
    privacy: 'Privacy',
    questionsTitle: 'Before you go in',
    questions: [
      ['Do I need to download anything?', 'No. It opens in your browser, on a phone or a computer.'],
      [
        'Does it cost anything?',
        'Playing the first scene costs nothing. How the game will support itself isn’t decided yet, but paying will never buy an advantage.',
      ],
      ['Can I play with other people?', 'Not yet. Playing with others is part of the plan.'],
      ['When is the full game out?', 'There is no date. It’s a prototype, and it gets updated as it grows.'],
    ],
    closingTitle: 'The door is open',
    closingBody: 'The first scene is waiting in your browser, on your phone or your computer.',
  },
  // Visomi Stack template copy for the architecture and setup pages. Their routes are not generated.
  architecture: {
    title: 'How Visomi Stack works',
    description: 'See how the website, app, and API run together, and what’s planned.',
    eyebrow: 'ARCHITECTURE',
    intro:
      'The Express gateway serves the website, app, and API. Business rules stay in the part of the stack that owns them.',
    diagramTitle: 'How requests are routed',
    current: 'Available today',
    direction: 'Planned work',
    gatewayNote: 'Serves the website, Angular app, and API. Starts and closes shared services.',
    map: [
      ['Website', 'Astro SSR', '/en/ · /es/'],
      ['API', 'Express', '/api/'],
      ['Application', 'Angular SSR', '/en/ · /es/'],
    ],
    implementedTitle: 'What’s available now',
    implemented: [
      [
        'Public website',
        'Astro renders the site through the Express gateway, including localized routes, public assets and the component catalog.',
      ],
      [
        'Application foundation',
        'Angular SSR shares the gateway with the website and API, with localized builds, Signal Forms examples and a responsive shell.',
      ],
      [
        'Identity backend',
        'The API includes passkeys, account verification, recovery and PostgreSQL-backed sessions used by the Angular authentication screens.',
      ],
      [
        'Shared UI',
        'Typed visual recipes power native Angular and Astro adapters. Each framework owns its composition and interaction.',
      ],
    ],
    directionTitle: 'What’s planned',
    directionIntro: 'These plans describe future work.',
    future: [
      [
        'Background execution',
        'Give scheduled and long-running work a dedicated worker, with handlers owned by the relevant business capability.',
      ],
      [
        'Realtime delivery',
        'Keep connection authorization and event delivery separate from HTTP requests and background execution.',
      ],
      [
        'Client-protected data',
        'Explore client-owned keys and encrypted envelopes. Security assumptions, recovery and production guarantees need explicit design and review.',
      ],
    ],
    principlesTitle: 'How the code is organized',
    principles: [
      [
        'Organize code by domain',
        'Organize business capabilities around their domain. Keep genuinely cross-cutting concerns shared.',
      ],
      [
        'The executable owns startup',
        'Importing an application does not open a port. The owning executable starts and closes process resources.',
      ],
      [
        'Tests run through Nx',
        'Nx targets, unit suites and browser checks verify behavior alongside the implementation.',
      ],
    ],
    nextTitle: 'Read the code and guides',
    nextBody: 'Run the stack locally, then use the repository guides to find out how the parts fit together.',
  },
  docs: {
    title: 'Run Visomi Stack locally',
    description:
      'Get Visomi Stack running locally with Node, pnpm and Nx. Explore the Astro website, Angular application, shared UI and Express gateway.',
    eyebrow: 'SETUP GUIDE',
    intro: 'Run the website or app locally. You can explore the public pages before setting up authentication.',
    requirements: 'Before you start',
    requirementsBody: 'Use the versions listed in the repository. You need access to clone it.',
    stepOne: 'Clone the repository',
    stepOneBody: 'Clone the repository, open its folder, and install the pinned dependencies.',
    stepTwo: 'Choose what to run',
    stepTwoBody: 'Run a command in your terminal, then use pnpm ports to find the port for its local address.',
    entries: [
      [
        'Public website',
        'Astro development server. Start here for the website and UI catalog.',
        'pnpm nx serve web-site',
        'http://127.0.0.1:<site>/en/',
      ],
      [
        'Angular app',
        'Angular SSR development server, running independently.',
        'pnpm nx serve web-app',
        'http://localhost:<app>/en/',
      ],
      [
        'Express gateway',
        'Builds and mounts the compiled Astro site and Express API.',
        'pnpm nx serve web-gateway',
        'http://localhost:<gateway>/en/',
      ],
    ],
    authNoteTitle: 'Set up authentication',
    authNoteBody:
      'Authentication needs PostgreSQL, secrets, and provider settings. The public site works without them. Sign-in stays unavailable until authentication is configured.',
    stepThree: 'Find files in the repository',
    stepThreeBody: 'Each app has its own entry point. The shared libraries contain code used by more than one app.',
    structure:
      'apps/web/site/        Astro website\napps/web/app/         Angular application\napps/web/api/         Express API\napps/web/gateway/     HTTP composition\nlibs/web/frontend/ui/ Shared visual recipes',
    checksTitle: 'Run the checks',
    checksBody:
      'Run the Nx checks for the part you changed. The website browser tests use the compiled site through Express.',
    nextTitle: 'Related guides',
    nextItems: [
      ['architecture', 'Understand the architecture', 'How the parts run together and what’s planned.'],
      ['ui', 'Explore the component catalog', 'Live examples with Angular, Astro and shared recipe usage.'],
      ['foundations', 'Review the visual foundations', 'Typography, surfaces, colors and light/dark themes.'],
    ],
  },
} as const;
