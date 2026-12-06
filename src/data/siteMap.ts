// The site's one path, as data. The landing page draws it as a line down the page, the nav
// lists it in this order and points "Next →" along it, and the teachers page reads its names
// and times from it — so a label, a link or a time estimate cannot drift between them again
// (the welcome popup once said "~10 min" for the page the nav called "20 min").
//
// Order is simplest first: concept → mechanism → agents → a game → train your own → the lab.
// Agents sit ABOVE the training dashboard on purpose: for most visitors agents are why they
// came, and training a model is the hobbyist's stop. See docs/ENTRY-FLOW-plan.md.

export type SpineKey = 'explain' | 'learn' | 'harness' | 'capstone' | 'playground' | 'lab'
export type RefKey = 'teachers' | 'series' | 'glossary'

export interface Branch {
  label: string
  href: string
}

export interface Stop {
  key: SpineKey
  /** The full name — what the visitor gets, not what we call the page internally. */
  title: string
  /** Short form for the nav bar. */
  nav: string
  href: string
  /** One sentence: the promise. */
  promise: string
  /** Who it is for, completing "for …". */
  forWho: string
  /** Measured against the actual prose and demos, not aspirational. */
  minutes: string
  branches: Branch[]
}

export const SPINE: Stop[] = [
  {
    key: 'explain',
    title: 'Quick genAI overview',
    nav: 'genAI overview',
    href: './explain.html',
    promise:
      'How the AI you use at work picks its words, why it gives different answers, why it makes things up, and what it costs. No maths.',
    forWho: 'anyone who uses AI at work',
    minutes: '20 min',
    branches: [
      { label: 'Why it makes things up', href: './explain.html?section=hallucination' },
      { label: 'Why it can’t count the r’s in “strawberry”', href: './explain.html?section=tokens' },
      { label: 'Looking things up first (RAG)', href: './explain.html?section=rag' },
      { label: 'Cost, and what to ask a vendor', href: './explain.html?section=cost' },
    ],
  },
  {
    key: 'learn',
    title: 'What a transformer is',
    nav: 'What a transformer is',
    href: './learn.html',
    promise:
      'Follow one real prediction through every step of a real model, then watch that model learn.',
    forWho: 'the curious: a little maths, no code',
    minutes: '15 min',
    branches: [
      { label: 'Attention: how words look at each other', href: './learn.html?section=attention' },
      { label: 'The moment it “gets it”', href: './learn.html?section=grokking' },
      { label: 'From this to the big models', href: './learn.html?section=scale' },
    ],
  },
  {
    key: 'harness',
    title: 'Tools, agents & guardrails',
    nav: 'Tools & agents',
    href: './harness.html',
    promise:
      'How a model calls tools, how a loop turns it into an agent, and how that loop gets hijacked.',
    forWho: 'anyone building with or buying AI',
    minutes: '12 min',
    branches: [
      { label: 'The agent loop', href: './harness.html?section=loop' },
      { label: 'Prompt injection', href: './harness.html?section=injection' },
      { label: 'Checking an agent before it acts', href: './capstone.html?section=policy' },
    ],
  },
  {
    key: 'capstone',
    title: 'Play an AI agent',
    nav: 'Play an agent',
    href: './capstone.html',
    promise: 'Play tic-tac-toe against a tiny AI agent, then look inside its head to see why it moved.',
    forWho: 'everyone: it’s a game',
    minutes: '20 min',
    branches: [
      { label: 'Look inside its head', href: './capstone.html?section=inside' },
      { label: 'A warehouse agent', href: './capstone.html?section=warehouse' },
      { label: 'AI inside a business process', href: './capstone.html?section=embedded' },
    ],
  },
  {
    key: 'playground',
    title: 'Train your own model',
    nav: 'Train your own',
    href: './playground.html',
    promise: 'Train a model from scratch in this browser tab and watch it suddenly work out how to sort.',
    forWho: 'the hands-on',
    minutes: '10 min',
    branches: [
      { label: 'Guided training tour', href: './playground.html?tour=1' },
      { label: 'Teach it to sort', href: './playground.html?dataset=sort' },
      { label: 'Teach it poems', href: './playground.html?dataset=jabber' },
    ],
  },
  {
    key: 'lab',
    title: 'Research lab',
    nav: 'Research lab',
    href: './lab.html',
    promise:
      'Seventeen experiments on the model’s insides: switch parts off, fine-tune it, make it forget, and measure what it cannot do.',
    forWho: 'the technical',
    minutes: 'explore',
    branches: [
      { label: 'Observe: attention heads', href: './lab.html?tab=attention-heads' },
      { label: 'Intervene: switch a head off', href: './lab.html?tab=head-ablation' },
      { label: 'Adapt: LoRA fine-tuning', href: './lab.html?tab=lora-fine-tuning' },
      { label: 'Scale: mixture of experts', href: './lab.html?tab=mixture-of-experts' },
      { label: 'Limits: what fits in one pass', href: './lab.html?tab=what-fits' },
    ],
  },
]

/** Off the line: references, not stops. Never anyone's "Next →". */
export const REFERENCES: { key: RefKey | 'guide' | 'github'; label: string; href: string; external?: boolean }[] = [
  { key: 'teachers', label: 'For teachers & presenters', href: './teachers.html' },
  { key: 'series', label: 'Read the series', href: './series.html' },
  { key: 'glossary', label: 'Glossary', href: './glossary.html' },
  { key: 'guide', label: 'Full written guide', href: './guide.html' },
  { key: 'github', label: 'GitHub', href: 'https://github.com/gregdickason/JabberLM', external: true },
]

export const stopOf = (key: SpineKey): Stop => SPINE.find((s) => s.key === key)!

/** The next stop along the line, or null at the end (and for anything off the line). */
export const nextStop = (key: string): Stop | null => {
  const i = SPINE.findIndex((s) => s.key === key)
  return i >= 0 && i < SPINE.length - 1 ? SPINE[i + 1] : null
}

/**
 * Tag a link followed from the landing page, so analytics can tell which stop people pick.
 * Cloudflare's beacon reports `pathname + search`; no cookie, nothing stored.
 */
export const fromMap = (href: string): string => {
  if (/^https?:/.test(href)) return href
  return href + (href.includes('?') ? '&' : '?') + 'from=map'
}
