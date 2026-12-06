// The embeddable "popup" demos: single-purpose pages a lecturer, trainer or presenter can
// drop into their own site with one <iframe>, or open full-screen on a projector.
//
// One HTML entry (embed.html) selects the demo from the query string — `?demo=tictactoe`.
// Query, not a fragment, for the same reason the lab's tabs are: Cloudflare's beacon reports
// pathname + search, so every embedded demo is countable on its own (see src/lab/tabRoute.ts).
//
// This module is deliberately pure (strings in, data out) so it is testable under vitest's
// node environment; EmbedApp maps an id to its React component.

export type DemoId =
  | 'tictactoe'
  | 'harness-tools'
  | 'agent-loop'
  | 'prompt-injection'
  | 'lora'
  | 'tokenizer'
  | 'embeddings'
  | 'adder'
  | 'head-ablation'
  | 'warehouse'
  | 'next-token'
  | 'attention'
  | 'hallucination'
  | 'instruction'
  | 'rag'
  | 'quantisation'
  | 'flaky-harness'
  | 'what-fits'
  | 'verifiers-budget'
  | 'calibration'
  | 'classifier'

export interface Demo {
  id: DemoId
  /** Browser-tab / index title. Not rendered inside the frame — an embed carries no blurb. */
  title: string
  /** The full lesson this demo is lifted from, for the index page and docs. */
  source: { label: string; href: string }
  /**
   * Fixed box, in rem, for demos whose content appears as you use them (a trace, a second
   * column). Without it the frame would grow mid-demo and the host page would jump under a
   * presenter mid-sentence. rem, not px, so `?scale=` still resizes the whole thing; the box
   * scrolls if a narrow host squeezes it. Omitted = the demo sizes itself (tic-tac-toe).
   */
  frame?: { w: number; h: number }
  /** The page it comes from sets the type: the harness page is sans, the lab/capstone mono. */
  font?: 'sans' | 'mono'
}

export const DEMOS: Demo[] = [
  {
    id: 'tictactoe',
    title: 'Play a tiny transformer at tic-tac-toe',
    source: { label: 'Play an AI agent', href: './capstone.html' },
  },
  {
    id: 'harness-tools',
    title: 'Watch a tool call go through the harness',
    source: { label: 'Tools & agents §1', href: './harness.html' },
    frame: { w: 54, h: 28 },
    font: 'sans',
  },
  {
    id: 'agent-loop',
    title: 'Loop it — and it is an agent',
    source: { label: 'Tools & agents §3', href: './harness.html' },
    frame: { w: 54, h: 22 },
    font: 'sans',
  },
  {
    id: 'prompt-injection',
    title: 'Prompt injection — the agent obeys the tool output',
    source: { label: 'Tools & agents §4', href: './harness.html' },
    frame: { w: 60, h: 24 },
    font: 'sans',
  },
  {
    id: 'lora',
    title: 'LoRA — re-task a frozen model with a tiny overlay',
    source: { label: 'Research lab', href: './lab.html?tab=lora-fine-tuning' },
    frame: { w: 68, h: 26 },
    font: 'mono',
  },
  {
    id: 'tokenizer',
    title: 'Why it cannot count the letters in strawberry',
    source: { label: 'genAI overview', href: './explain.html' },
    frame: { w: 44, h: 18 },
    font: 'sans',
  },
  {
    id: 'embeddings',
    title: 'Word vectors — nearest neighbours, analogies, and a 2-D map',
    source: { label: 'genAI overview', href: './explain.html' },
    frame: { w: 44, h: 32 },
    font: 'sans',
  },
  {
    id: 'adder',
    title: 'A reasoning loop — the model does every sum, the harness holds the place',
    source: { label: 'Tools & agents §5', href: './harness.html' },
    frame: { w: 54, h: 54 },
    font: 'sans',
  },
  {
    id: 'head-ablation',
    title: 'Ablate an attention head and watch a skill collapse',
    source: { label: 'Research lab', href: './lab.html?tab=head-ablation' },
    frame: { w: 60, h: 30 },
    font: 'mono',
  },
  {
    id: 'warehouse',
    title: 'A relational agent — packing depends on the whole basket',
    source: { label: 'Play an AI agent', href: './capstone.html' },
    frame: { w: 56, h: 30 },
    font: 'mono',
  },
  // --- the Part I/II spine: the posts that had no embeddable demo until now ---------------
  {
    id: 'next-token',
    title: 'Watch it choose the next character',
    source: { label: 'genAI overview', href: './explain.html?section=prediction' },
    frame: { w: 44, h: 30 },
    font: 'sans',
  },
  {
    id: 'attention',
    title: 'What it can see — the context window, lit up',
    source: { label: 'genAI overview', href: './explain.html?section=context' },
    frame: { w: 44, h: 22 },
    font: 'sans',
  },
  {
    id: 'hallucination',
    title: 'A confident answer, invented on the spot',
    source: { label: 'genAI overview', href: './explain.html?section=hallucination' },
    frame: { w: 44, h: 20 },
    font: 'sans',
  },
  {
    id: 'instruction',
    title: 'Why it answers instead of continuing',
    source: { label: 'genAI overview', href: './explain.html?section=instruction' },
    frame: { w: 54, h: 30 },
    font: 'sans',
  },
  {
    id: 'rag',
    title: 'Retrieval — find the passage, then answer from it',
    source: { label: 'genAI overview', href: './explain.html?section=rag' },
    frame: { w: 48, h: 34 },
    font: 'sans',
  },
  {
    id: 'quantisation',
    title: 'The precision cliff — and how smarter rounding moves it',
    source: { label: 'genAI overview', href: './explain.html?section=quantisation' },
    // measured after a full run: 45.9rem of content (bars, chart, effective-precision line,
    // the weight histogram) — plus slack
    frame: { w: 48, h: 48 },
    font: 'sans',
  },
  {
    id: 'flaky-harness',
    title: 'A malformed call, and the harness catching it',
    source: { label: 'Tools & agents §2', href: './harness.html?section=robust' },
    frame: { w: 48, h: 20 },
    font: 'sans',
  },
  // --- Limits: the two tabs that measure rather than train, so a frame can carry them ------
  {
    id: 'what-fits',
    title: 'Where one forward pass runs out',
    source: { label: 'Research lab — Limits', href: './lab.html?tab=what-fits' },
    frame: { w: 62, h: 46 },
    font: 'mono',
  },
  {
    id: 'verifiers-budget',
    title: "A checker that catches every error and is worth nothing",
    source: { label: 'Research lab — Limits', href: './lab.html?tab=verifiers-budget' },
    frame: { w: 62, h: 34 },
    font: 'mono',
  },
  {
    id: 'classifier',
    title: 'A model that routes the post, and knows when to ask a person',
    source: { label: 'Play an AI agent', href: './capstone.html?section=embedded' },
    frame: { w: 60, h: 40 },
    font: 'mono',
  },
  {
    id: 'calibration',
    title: 'Does the confidence number mean anything?',
    source: { label: 'Research lab — Limits', href: './lab.html?tab=calibration' },
    frame: { w: 62, h: 30 },
    font: 'mono',
  },
]

export const demoOf = (id: string | null | undefined): Demo | undefined =>
  DEMOS.find((d) => d.id === (id ?? '').toLowerCase().trim())

export const demoFromUrl = (search: string): Demo | undefined =>
  demoOf(new URLSearchParams(search).get('demo'))

// Presenters project these; `?scale=` multiplies the root font size, and every size in the
// embedded demos is rem-based so the whole thing grows with it. Default is deliberately
// larger than the site's own pages — an embed is read from the back of a room.
export const DEFAULT_SCALE = 1.25
export const MIN_SCALE = 0.75
export const MAX_SCALE = 2.5
export const BASE_FONT_PX = 16

export const scaleFromUrl = (search: string): number => {
  const raw = parseFloat(new URLSearchParams(search).get('scale') ?? '')
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_SCALE
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw))
}

export const rootFontPx = (search: string) => `${BASE_FONT_PX * scaleFromUrl(search)}px`
