// Everything the page shows lives here.

export type LinkItem = { label: string; href: string };

/**
 * A recording in public/, made once in each color theme so it matches the page:
 * `${base}-light.mp4` and `${base}-dark.mp4`, each with a .jpg poster.
 * `label` says what it shows, for people who can't see it.
 */
export type Video = { base: string; width: number; height: number; label: string };
export const VIDEO_THEMES = ["light", "dark"] as const;

export type Entry = {
  title: string;
  paragraphs: string[];
  points?: { label: string; text: string }[];
  video?: Video;
  closing?: string;
  links?: LinkItem[];
};

export const profile = {
  name: "Thomas Mickley-Doyle",
  role: "Lead of the data team at StackBlitz, and I still enjoy writing SQL",
  focus: "Evaluation, small models, and data tools people can trust",
  status: "Online - Available for opportunities",
  location: "Ithaca, New York, USA - working remotely",
  // GitHub profile photo (github.com/tmickleydoyle.png redirects here).
  avatar: "https://avatars.githubusercontent.com/u/8069675",
  intro:
    "Hi, I'm Thomas. I took the long way into tech: Navy Seabee, then classroom teacher in New Orleans, then data scientist, and eventually building and leading data teams at GitHub, Vercel, and now StackBlitz. I like work where you have to prove the thing is right: test it on data it hasn't seen, write down what didn't help, then ship it. Most evenings I'm building small models on my own hardware. When I'm off the keyboard, I'm usually in the garden or halfway through a home project.",
};

export const connections: LinkItem[] = [
  { label: "[github] → tmickleydoyle", href: "https://github.com/tmickleydoyle" },
  { label: "[huggingface] → tmickleydoyle", href: "https://huggingface.co/tmickleydoyle" },
  { label: "[email] → tmickleydoyle@gmail.com", href: "mailto:tmickleydoyle@gmail.com" },
];

export const stackblitz: Entry[] = [
  {
    title: "Now: StackBlitz",
    paragraphs: [
      "I lead the data team at StackBlitz, and I still enjoy writing SQL. My job is making sure the people around me can get honest answers out of our data without needing to be data experts themselves, and helping my team do the best work of their careers.",
    ],
  },
  {
    title: "The problem",
    paragraphs: [
      "Every company I've worked at hits the same wall. A handful of people know how to get a trustworthy number out of the warehouse, and everyone else waits in line or guesses. Then two people pull the same metric two different ways and walk into the same meeting with different answers.",
    ],
  },
  {
    title: "What I built: an analyst you can ask",
    paragraphs: [
      "So I built an analyst anyone at the company can talk to. Ask a question the way you'd ask a teammate. It finds the right tables, writes the SQL, runs it, and hands back a chart with the query attached, so anyone can check the work. It lives where people already are: in the browser, in Slack, or on a schedule that drops the answer in a channel every Monday morning.",
    ],
    points: [
      {
        label: "One definition per metric",
        text: "Each metric is written down once, along with the filters it always needs. Ask for active users and you get the company's number, not your own version of it.",
      },
      {
        label: "The things nobody wrote down",
        text: "A plain notes file holds what a new analyst learns the hard way: which tables are retired, what a term means here, which join double-counts.",
      },
      {
        label: "Work you can check",
        text: "Every answer keeps its SQL, the tables it read, and the steps it took. Good answers become dashboards and write-ups that refresh from those same queries.",
      },
      {
        label: "Fences",
        text: "It can only read. Every query is limited to what the person asking is allowed to see, and the database enforces that a second time.",
      },
    ],
  },
  {
    title: "The evals: proving it's right",
    paragraphs: [
      "A wrong number that looks right is worse than no answer, so most of my effort goes into measurement. I treat it like any model going to production: you don't get to say it works until you've tested it on questions it hasn't seen.",
    ],
    points: [
      {
        label: "On every change",
        text: "Fast, exact tests for the plumbing. Does a revenue question reach for the right tool? Is anything other than a read refused? They cost nothing to run, so they gate every pull request.",
      },
      {
        label: "Every night",
        text: "A suite of real business questions, each paired with a reference query that produces the known answer. Each question is asked cold and graded three ways: did it take sensible steps, do its numbers match the reference, and does the write-up hold up against a written rubric.",
      },
      {
        label: "Against the last good run",
        text: "Every run is scored against a baseline. A drop on any question is posted to the team the next morning, with the case that slipped.",
      },
      {
        label: "From real mistakes",
        text: "Any conversation can be saved as a test case, and each team can write cases for the questions it cares about. The suite grows out of the misses that happened, not the ones I imagined.",
      },
    ],
    closing:
      "I also read what people ask it. The misses in those transcripts decide what gets built next.",
  },
  {
    title: "What it changed",
    paragraphs: [
      "People get a first answer while the question is still fresh, the definitions stay the same from one meeting to the next, and my team spends its time on the hard questions instead of the queue. The rest of the job is quieter: the pipelines behind the numbers leadership runs the company on, privacy work like honoring deletion requests on time, and helping the people on my team grow.",
    ],
  },
  {
    title: "Open source: Query",
    paragraphs: [
      "After ten months of building it and using it every day, the data team released it as an open source project called Query. In those ten months it unlocked about three years' worth of data requests. I'm a co-creator and co-lead of the project.",
      "It's one app you run yourself, pointed at your own warehouse, and the evals come with it.",
    ],
    links: [{ label: "[code: stackblitz/query-new]", href: "https://github.com/stackblitz/query-new" }],
  },
];

export const ghostTyper: Entry = {
  title: "ghost-typer: finishes your sentences, never takes the byline",
  paragraphs: [
    "Gray autocomplete text for the prompts people type to a coding assistant. The twist is that it's compiled, not trained: no gradient descent and no GPU. I counted patterns in about 126,000 lines of human-typed text and wrote those counts straight into the weights of a transformer, so the network is an exact implementation of a classic 5-gram model (modified Kneser-Ney). Compiling it takes 21 seconds on a laptop.",
    "It only autocompletes when it's confident. On prompts it has never seen, it's right 90.8% of the time it shows a suggestion and saves 23% of keystrokes. The confidence threshold is a dial you can turn at runtime: turn it up and precision reaches 97%, with fewer suggestions. The browser build is 10.7 MB, answers in about 2.5 ms per keystroke, and sends nothing to a server.",
    "My favorite part is what didn't work, which I measured and wrote down: looking back further than four tokens never helped, and an extra attention head for the topic of the prompt didn't either.",
  ],
  links: [
    { label: "[live demo]", href: "https://tmickleydoyle.github.io/ghost-typer/" },
    { label: "[hugging face: model]", href: "https://huggingface.co/tmickleydoyle/ghost-typer" },
    { label: "[hugging face: browser build]", href: "https://huggingface.co/tmickleydoyle/ghost-typer-web" },
    { label: "[code]", href: "https://github.com/tmickleydoyle/ghost-typer" },
  ],
};

export const learningAutocomplete: Entry = {
  title: "Learning autocomplete: picks up your prompts as you send them",
  paragraphs: [
    "A 2.8-million-parameter transformer I trained from scratch on my laptop's CPU in a little over an hour. It finishes prompts in gray text, only when it's confident, and it learns from you as you go.",
    "Send a prompt and a copy of the model takes a few training steps on your three most recent ones, in under a second. After \"what is the capital of Ohio?\", typing \"The capital o\" gets \"f Ohio\", and so does asking a different way. It's the model's own prediction, not a lookup. Left to train freely it started finishing unrelated prompts with what it had just learned, so it stops as soon as a prompt is learned, and one button puts it back.",
  ],
  video: {
    base: "/demos/learning-autocomplete",
    width: 1520,
    height: 700,
    label:
      "Twenty-second recording, no sound: typing \"The capital o\" gets \"f the\"; a question about the capital of Ohio is sent and learned; the same typing now gets \"f Ohio\", and so does a reworded prompt.",
  },
};

export const journey: Entry[] = [
  {
    title: "GitHub & Vercel",
    paragraphs: [
      "At GitHub I built metrics, forecasting, and alerting, and spent a lot of time teaching folks SQL. At Vercel I got to start the data team from scratch: the first architecture, the first pipelines, the hiring process, and eventually systems handling 100M+ events a day. Starting something from zero is still my favorite kind of work.",
    ],
  },
  {
    title: "Lucid: my first tech job",
    paragraphs: [
      "Lucid, in New Orleans, was my first tech job, straight out of the classroom. It's where I cut my teeth on SQL, and where I learned that the syntax is the easy part. The hard part is the business logic underneath: what counts as a customer, which rows are test data, why two reports disagree. It's also where I first saw what machine learning looks like in production, which is very little like the notebook. Most of the work is the data feeding the model, the checks around it, and noticing when it has quietly stopped being right.",
    ],
  },
  {
    title: "Teaching in New Orleans",
    paragraphs: [
      "I taught for four years at Lagniappe Academies while earning my M.S. in Predictive Analytics at Northwestern. Teaching shaped how I lead: explain it plainly, meet people where they are, and make sure they leave able to do it without you. From there I moved into data science at Lucid.",
    ],
  },
  {
    title: "US Navy Seabees",
    paragraphs: [
      "I started out in the Navy as a Seabee out of Gulfport, Mississippi, working construction and managing projects. It taught me to plan carefully, build things that hold up, and look after the crew. I'm a disabled veteran, and I still carry those lessons into every team I'm on.",
    ],
  },
];

export const projectsIntro =
  "What I've been building lately, mostly late at night on my own hardware:";

// href defaults to github.com/tmickleydoyle/<name>.
export const projects: { name: string; description: string; href?: string }[] = [
  { name: "ghost-typer", description: "compiled, not trained; it only autocompletes when it's confident" },
  {
    name: "query-new",
    description:
      "the analytics agent the data team at StackBlitz built, used for ten months, then open-sourced; I'm a co-creator and co-lead",
    href: "https://github.com/stackblitz/query-new",
  },
  {
    name: "opencode-bench",
    description:
      "OpenCode's evals, which I co-authored as an open source contributor: coding agents redo real production commits, and three judges score how close they get",
    href: "https://github.com/anomalyco/opencode-bench",
  },
  { name: "tiny-research", description: "95 five-minute training runs on one GPU; the winner is a 34M-param model that autocompletes in your browser" },
  { name: "agentic-coding-rl", description: "an RL environment for training agentic coding models, one rung at a time" },
  { name: "zidane-agent-flow", description: "watch a coding agent think, live, as a tree, timeline, and graph" },
  { name: "is-agent-running", description: "a little Swift app to tell me whether my agents are still working" },
  { name: "fill-in-the-middle", description: "fine-tuning Qwen3-8B for code completion" },
  { name: "shallow-explore", description: "quickly explore a CSV from the command line" },
  { name: "moonwalk", description: "walk the working directory up toward the root" },
];

export const interests: Entry[] = [
  {
    title: "Community Gardening",
    paragraphs: [
      "I care a lot about sustainable urban agriculture and mutual aid. I help keep community gardens going, organize volunteers, and swap what I know about regenerative gardening with my neighbors. Growing food together is one of the best ways I know to build a community.",
    ],
  },
  {
    title: "Building Things",
    paragraphs: [
      "The Seabees gave me a love of hands-on work that never left. I'm happiest with a DIY project going, fixing up the house, or helping friends with their renovations. Working with my hands is as much a part of me as writing code.",
    ],
  },
];

// ---------------------------------------------------------------------------
// The map of the page, for the navigation. Built from the entries above, so a
// renamed or added entry shows up in the menu without anyone remembering to.

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** An entry's short name: its title up to the colon. */
export const entryLabel = (entry: Entry) => entry.title.split(":")[0];
/** The anchor an entry can be linked to, e.g. #the-evals. */
export const entryId = (entry: Entry) => slug(entryLabel(entry));

export type NavItem = { id: string; label: string; tag?: string; children?: NavItem[] };

const entryLinks = (entries: Entry[]): NavItem[] => entries.map((entry) => ({ id: entryId(entry), label: entryLabel(entry) }));

/** Every place a reader can jump to, top to bottom, in the order it appears on the page. */
export const navigation: NavItem[] = [
  { id: "about", label: "About" },
  { id: "contact", label: "Contact" },
  // The first entry is the section's own introduction, so the section link covers it.
  { id: "work", label: "Work at StackBlitz", children: entryLinks(stackblitz.slice(1)) },
  { id: "ghost-typer", label: "ghost-typer" },
  { id: entryId(learningAutocomplete), label: entryLabel(learningAutocomplete) },
  { id: "career", label: "Career", children: entryLinks(journey) },
  { id: "projects", label: "Projects" },
  { id: "interests", label: "Interests" },
  { id: "playground", label: "Playground", tag: "try it" },
];
