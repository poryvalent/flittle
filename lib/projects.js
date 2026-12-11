// The portfolio has one entry and one shelf book per project.
// Each record supplies its summary, full description, tags and public destinations.
// Private client projects have no external links. `kicker` identifies the project context.
// `image` is the card's cover, a screenshot of the project in `assets/work/`.
// Optional `imageFit` and `imagePosition` control its framing on desktop and mobile.
export const PROJECTS = [
  {
    title: 'Lawit.ai',
    kicker: 'Legal AI platform · lawit.ai · live',
    summary: 'A lawyer-focused AI platform used by 50+ law firms across Delhi NCR.',
    body: [
      'Lawit.ai is a complete legal AI platform built around the way lawyers and legal teams work. Its core product is A.L.I.E, the Applied Legal Intelligence Emulator, shaped to the needs of each legal practice.',
      'We designed and built the platform experience, now used by more than 50 law firms across Delhi NCR.',
    ],
    tags: ['Legal AI', 'Platform', 'Product engineering'],
    links: [{ label: 'Visit Lawit.ai', url: 'https://lawit.ai/' }],
    image: 'assets/work/lawit.png',
    imageFit: 'contain',
    imagePosition: 'center center',
  },
  {
    title: 'Wealth Management CRM',
    kicker: 'Client work · custom ERP · wealth management',
    summary: 'A custom ERP and CRM we built for a wealth management firm.',
    body: [
      'We designed and built an internal system shaped around the wealth management firm\'s own workflows.',
      'It is a private, internal system, so there is no public link.',
    ],
    tags: ['Client work', 'ERP / CRM', 'Finance'],
    links: [],
    image: 'assets/work/wealth-management-crm-redacted.png',
    imagePosition: 'left top',
  },
  {
    title: 'AcreSync',
    kicker: 'Prototype · real-estate tokenisation',
    summary: 'A prototype for tokenising real estate with smart contracts, modelled on SEBI’s SM-REIT framework. Not a live or regulated product.',
    body: [
      'A framework for tokenising real estate: a property is represented by tokens issued and governed by smart contracts on Ethereum, so shares in it can be held and transferred on-chain instead of on paper.',
      'The prototype includes a console where investors bid on sample offerings and operators run the schemes and their proofs. It runs on test data, not real offerings.',
    ],
    tags: ['Prototype', 'Smart contracts', 'Web app'],
    links: [{ label: 'Open the prototype', url: 'https://realestate-tokenization-framework.vercel.app/' }],
    image: 'assets/work/realestate-tokenization.jpg',
  },
  {
    title: 'Trumio website',
    kicker: 'Previous version of trumio.ai',
    summary: 'A previous version of the public website for Trumio, a proof-of-work platform for engineering teams.',
    body: [
      'Design and build of an earlier version of the site that introduced trumio.ai: a platform that replaces certificates with verified evidence of what engineers can do.',
      'The live trumio.ai is no longer this version. The link opens our build as it was.',
    ],
    tags: ['Website', 'Design', 'Front end'],
    links: [{ label: 'See the previous version', url: 'https://trumio-website.vercel.app/' }],
    image: 'assets/work/trumio.jpg',
  },
  {
    title: 'BidFair',
    kicker: 'Built for a client · did not launch',
    summary: 'A bidding-based ticketing platform we built for a client. The product did not launch.',
    body: [
      'Instead of selling seats at a set price, BidFair takes bids and allocates tickets fairly, so real fans get them and scalpers do not.',
      'We built the site that presents how the model works for organisers and buyers. The client did not take the platform to launch.',
    ],
    tags: ['Client work', 'Product', 'Web app'],
    links: [{ label: 'See the build', url: 'https://unnamed-bidding-platform.vercel.app/' }],
    image: 'assets/work/bidding-platform.jpg',
  },
  {
    title: 'Lawyer Management CRM',
    nda: true,
    kicker: 'Private client work · intellectual property · firm management',
    summary: 'A complete management system for an intellectual property firm, covering email, billing, bulk transactions and day-to-day administration.',
    body: [
      'We built an internal platform that brings the firm’s correspondence, billing and bulk processing into one workspace.',
      'The system supports document generation, mail merge, email intelligence, client records and invoices, alongside team administration.',
      'Client details and access to the system remain private under NDA.',
    ],
    tags: ['Legal operations', 'CRM', 'Workflow automation'],
    links: [],
    image: 'assets/work/lawyer-management-crm.png',
    imageFit: 'contain',
    imagePosition: 'center center',
  },
  {
    title: 'Work Management Platform',
    nda: true,
    kicker: 'Private client work · work management · team collaboration',
    summary: 'A custom workspace for coordinating tasks, follow-ups, team communication and meeting schedules.',
    body: [
      'We built an internal work management platform that brings a team’s daily activities into one shared workspace.',
      'Tasks, follow-ups and replies sit alongside team coordination and a calendar for meetings and events.',
      'The client’s identity and access to the system remain private under NDA.',
    ],
    tags: ['Work management', 'Team collaboration', 'Internal tool'],
    links: [],
    image: 'assets/work/hotel-management-crm.png',
    imageFit: 'contain',
    imagePosition: 'center center',
  },
];
