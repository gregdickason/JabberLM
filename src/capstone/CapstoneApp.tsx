import { useEffect, useMemo, useRef, useState } from 'react'
import SiteNav from '../components/SiteNav'
import LineChart from '../viz/LineChart'
import { ConvergenceGate } from '../lab/converged'
import { Trainer } from '../engine/trainer'
import { DEFAULT_FEATURE_FLAGS, DEFAULT_TRAIN_CONFIG } from '../engine/config'
import {
  buildWarehouseCorpus, trainBaskets, heldOutBaskets, warePrompt, warehouseReward,
  ATTR,
} from '../data/warehouse'
import { CAPSTONE_CFG, heldOutStats, loadWarehouseModel, runBasket, type AgentRun } from './agent'
import WarehouseDemo from './WarehouseDemo'
import ConceptMap from './ConceptMap'
import TicTacToe from './TicTacToe'
import Inspector from './Inspector'
import ClassifierDemo from './ClassifierDemo'
import PolicyGate from './PolicyGate'
import { type Board } from '../data/tictactoe'
import { BUNDLES, MEASURED } from '../data/modelStats'
import { useSectionRoute } from '../lib/useSectionRoute'

// ---- live two-phase trainer knobs (from the offline Phase-0 sweep) ----------
const WARM_TARGET = 70 // % held-out accuracy to hand SFT → RL (or WARM_CAP steps, whichever first)
const WARM_CAP = 2500
const RL_CAP = 1200
// First eval at ~step 20 (so it's clear something's happening early), then only every 60 —
// each eval runs a batch of held-out inferences (a visible pause), so keep it infrequent.
const evalInterval = (s: number) => (s < 40 ? 20 : 60)
const HELD = heldOutBaskets().slice(0, 16)
const RL_PROMPTS = trainBaskets().map(warePrompt)
const SFT = '#f59e0b', RL = '#34d399', REW = '#38bdf8'

// RL reward = the verifier's correctness (1/0). RL samples its own attempts on unseen orders
// and reinforces the correct ones, so it can push accuracy ABOVE the SFT plateau from the
// reward alone — no new labels (the same idea as the lab's RLVR tab, on a multi-step agent).
const rlReward = (prompt: string, completion: string): number => warehouseReward(prompt, completion)

type Pt = { x: number; y: number }
type View = 'bundled' | 'live'

// Short, stable section ids. The capstone had none, so nothing on it could be linked from a
// blog post or the guide; these are the addresses those links use.
const SECTIONS = ['play', 'inside', 'warehouse', 'train', 'concepts', 'policy', 'loop-halves', 'embedded', 'recap'] as const

export default function CapstoneApp() {
  const [bundled, setBundled] = useState<Trainer | null>(null)
  const [bundledStatus, setBundledStatus] = useState('loading the trained agent…')
  const [view, setView] = useState<View>('bundled')

  const [inspectBoard, setInspectBoard] = useState<Board>('XX....O..') // the position the interpretability inspector shows

  // ?section= deep links (and the scroll-spy that keeps the URL honest)
  useSectionRoute(SECTIONS, bundled)

  // live trainer
  const [running, setRunning] = useState(false)
  const [phase, setPhase] = useState<'warmup' | 'rl'>('warmup')
  const [step, setStep] = useState(0)
  const [accSft, setAccSft] = useState<Pt[]>([])
  const [accRl, setAccRl] = useState<Pt[]>([])
  const [reward, setReward] = useState<Pt[]>([])
  const [attempts, setAttempts] = useState<AgentRun[]>([])
  const [autoPaused, setAutoPaused] = useState<'converged' | 'cap' | null>(null)
  const [liveReady, setLiveReady] = useState(false)

  const live = useRef<Trainer | null>(null)
  const runningRef = useRef(false)
  const phaseRef = useRef<'warmup' | 'rl'>('warmup')
  const stepsRef = useRef(2)
  const rafRef = useRef(0)
  const stepCountRef = useRef(0)
  const lastEvalRef = useRef(0)
  const gateRef = useRef(new ConvergenceGate({ mode: 'plateau', window: 5, epsilon: 4 })) // pause when RL accuracy plateaus

  const warmCfg = useMemo(() => ({ ...DEFAULT_TRAIN_CONFIG, batchSize: 16, learningRate: 0.01 }), [])
  const rlCfg = useMemo(() => ({ ...DEFAULT_TRAIN_CONFIG, batchSize: 1, learningRate: 0.0005 }), [])

  // active model that drives the grid + concept map
  const activeTrainer = view === 'live' ? live.current : bundled
  const activeReady = view === 'live' ? liveReady : !!bundled

  // load the bundled trained agent + build the live (untrained) model once
  useEffect(() => {
    let cancelled = false
    live.current = new Trainer(buildWarehouseCorpus(60000), CAPSTONE_CFG, 7)
    setLiveReady(true)
    void (async () => {
      const t = await loadWarehouseModel()
      if (cancelled) return
      if (t) { setBundled(t); setBundledStatus(`trained agent loaded · ${t.model.params.reduce((n, p) => n + p.size, 0).toLocaleString()} params`) }
      else { setBundledStatus('no bundled agent found — switch to "your live model" and train one'); setView('live') }
    })()
    return () => { cancelled = true; runningRef.current = false; cancelAnimationFrame(rafRef.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function evalNow(s: number) {
    const t = live.current
    if (!t) return
    const { acc } = heldOutStats(t.model, t.tok, HELD)
    if (phaseRef.current === 'warmup') {
      setAccSft((c) => [...c, { x: s, y: acc }].slice(-300))
      // hand SFT → RL once competent (or at the cap) — folded in here so we don't run a second eval
      if (acc >= WARM_TARGET || s >= WARM_CAP) {
        phaseRef.current = 'rl'; setPhase('rl')
        setAccRl((c) => [...c, { x: s, y: acc }].slice(-300)) // seed the RL curve at the hand-over
        gateRef.current.record('acc', acc)
      }
    } else {
      setAccRl((c) => [...c, { x: s, y: acc }].slice(-300))
      gateRef.current.record('acc', acc)
    }
    // reshuffle which held-out orders we show each eval, so it's visibly recomputing
    const pick = [...HELD].sort(() => Math.random() - 0.5).slice(0, 6)
    setAttempts(pick.map((b) => runBasket(t.model, t.tok, b)))
    lastEvalRef.current = s
  }

  function loop() {
    const t = live.current
    if (!runningRef.current || !t) return
    const n = stepsRef.current
    for (let i = 0; i < n; i++) {
      if (phaseRef.current === 'warmup') {
        t.stepBatch(warmCfg, DEFAULT_FEATURE_FLAGS)
        stepCountRef.current += 1
      } else {
        const r = t.rlvrStep(rlCfg, DEFAULT_FEATURE_FLAGS, { prompts: RL_PROMPTS, groupSize: 4, temperature: 0.5, maxNew: 64, reward: rlReward, promptsPerStep: 2 })
        stepCountRef.current += 1
        setReward((c) => [...c, { x: stepCountRef.current, y: Math.round(r.meanReward * 100) }].slice(-300))
        if (stepCountRef.current >= WARM_CAP + RL_CAP) { runningRef.current = false; setRunning(false); setAutoPaused('cap') }
      }
      if (stepCountRef.current - lastEvalRef.current >= evalInterval(stepCountRef.current)) evalNow(stepCountRef.current)
      if (phaseRef.current === 'rl' && runningRef.current && gateRef.current.converged()) { runningRef.current = false; setRunning(false); setAutoPaused('converged') }
      if (!runningRef.current) break
    }
    setStep(stepCountRef.current)
    // (the grid isn't refreshed per-frame — that would restart its animation; the live
    //  held-out attempts panel below is the moving view. Click a basket to probe the
    //  current live model on the grid.)
    if (runningRef.current) rafRef.current = requestAnimationFrame(loop)
  }
  function play() {
    setView('live'); setAutoPaused(null); gateRef.current.reset()
    runningRef.current = true; setRunning(true); rafRef.current = requestAnimationFrame(loop)
  }
  function pause() { runningRef.current = false; setRunning(false); cancelAnimationFrame(rafRef.current) }
  function reset() {
    pause(); live.current = new Trainer(buildWarehouseCorpus(60000), CAPSTONE_CFG, 7)
    phaseRef.current = 'warmup'; setPhase('warmup'); stepCountRef.current = 0; lastEvalRef.current = 0
    setStep(0); setAccSft([]); setAccRl([]); setReward([]); setAttempts([])
    gateRef.current.reset(); setAutoPaused(null)
  }

  const accSeries = [
    { label: 'SFT — held-out accuracy', color: SFT, points: accSft },
    { label: 'RL — held-out accuracy', color: RL, points: accRl },
  ]
  const rewardSeries = [{ label: 'RL — mean reward (verifier)', color: REW, points: reward }]
  const btn = 'rounded border px-3 py-1.5 text-xs'

  return (
    <div className="min-h-screen font-mono text-sm text-slate-200">
      <SiteNav current="capstone">
        <span className="hidden text-xs text-slate-400 sm:inline">Capstone — play an agent, then look inside it</span>
      </SiteNav>

      <div className="mx-auto max-w-5xl space-y-6 p-4">
        {/* play-first hook: a tic-tac-toe agent in a closed loop, with the harness check layer */}
        <section id="play" className="scroll-mt-6 space-y-3">
          <h1 className="text-lg font-bold text-sky-200">Play a tiny transformer — then look inside it</h1>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            The opponent is a ~130K-parameter transformer trained to play tic-tac-toe. Each turn is a closed{' '}
            <b>agent loop</b>: you move, the harness sends it the new board, it <b>reads the board and
            responds</b>. A <b>harness</b> around it <b>checks every move is legal</b> — a deterministic guard
            over a probabilistic model. Switch that check off and an illegal move stands. Switch the opponent
            between the <b>undertrained</b> and <b>well-trained</b> agent: <b>same size, same architecture</b>,
            different training budget.
          </p>
          <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3">
            <div className="mb-1 text-[12px] font-semibold text-amber-200">
              Before you play — what this model was and was not told
            </div>
            <p className="max-w-3xl text-[12px] leading-relaxed text-slate-300">
              It predicts characters. That is the only thing it does. Nobody gave it the rules of
              tic-tac-toe, nobody told it that three in a row wins, and — this is the one that matters
              below — <b>nobody told it which cells are still empty</b>. It learned by being shown
              thousands of boards alongside a good player's preferred move, and it reads the board as a
              line of text where each cell carries its own index:{' '}
              <code className="font-mono text-slate-200">0X1O2.3.4.5.6.7.8.</code> Choosing a move means
              copying an index it can see, not counting squares. So when the check layer below catches an
              illegal move, it is catching a model that never knew the move was illegal.
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
            <TicTacToe onLookInside={setInspectBoard} />
          </div>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Worth naming what just happened, because it is a shape you will meet being sold. The
            agent does not write a move out as text for something to parse. It runs{' '}
            <b>one forward pass</b>, and the harness reads the scores for the nine cell tokens and
            nothing else, then turns those into a distribution — the confidence strip above. One of
            a fixed set of answers, with a probability. A <b>typed decision</b>.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Read that way, the same network is a <b>classifier</b> rather than a writer, and the
            technique is old: scoring multiple-choice answers by reading the scores for just the
            allowed options has been standard for years. It is worth knowing because models are now
            being sold on exactly this shape — one pass, a fixed set of answers, a confidence
            attached. Reading answers out of a fixed set is the old part. What those products add is
            a set that arrives with each request, and a confidence number trained to be worth
            something. The number is the part that matters: it is what lets software decide when to
            act on its own and when to ask a person, and whether it is worth anything turns out to
            be{' '}
            <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=calibration">
              measurable
            </a>
            . For this agent it is the same number on every board.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Fixing the answers in advance buys something real: a malformed move is now impossible
            rather than merely unlikely, and no parsing can fail. It is worth being precise about
            what it does <em>not</em> buy, because there are three different failures here and only
            the first is cured. A <b>malformed</b> answer is impossible by construction. An{' '}
            <b>illegal</b> answer — the occupied cells the undertrained agent keeps choosing — is
            not cured, but it could be: we could have offered it only the empty cells, and we
            deliberately did not, so the check layer has something to catch. The third is the one no
            schema reaches. The well-trained agent picks a <b>legal move that is simply worse</b> in
            about {Math.round(100 - MEASURED.ttt.strong.optimal)}% of positions, and there is no way
            to write a schema that excludes it, because the whole question is which of the allowed
            answers is right. Constraining the shape of an answer says nothing about its truth.
            Whether the confidence number tells you when to worry is measured in{' '}
            <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=calibration">
              the lab
            </a>
            , and the answer is not the obvious one.
          </p>
        </section>

        {/* look inside the agent — the interpretability payoff (Part III tools on the Part IV agent) */}
        <section id="inside" className="scroll-mt-6 space-y-3 rounded-lg border border-fuchsia-900/40 bg-slate-900/40 p-4">
          <h2 className="text-base font-bold text-fuchsia-200">Now look inside the agent you just played</h2>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            The same interpretability tools the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./lab.html">lab</a> uses, projected onto the
            board. Read each head's <b>attention</b> at the moment it chose a move, <b>ablate a head</b> and
            watch the play break, and decompose its activations with a <b>dictionary (SAE)</b>. Switch between
            the <b>undertrained</b> and <b>well-trained</b> model on a board where you threaten to win: the
            well-trained model's heads <b>land on the cell you are about to win on</b>. That difference in
            attention is the mechanism behind the difference in blocking.
          </p>
          <Inspector board={inspectBoard} onBoard={setInspectBoard} />
        </section>

        {/* ---- the warehouse demo: relational reasoning + generalisation + interpretability ---- */}
        <section id="warehouse" className="scroll-mt-6 space-y-2 border-t border-slate-800 pt-6">
          <h2 className="text-base font-bold text-sky-200">A second agent: relational reasoning in a warehouse</h2>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            The tic-tac-toe agent shows the <em>loop</em>. This one shows the <em>reasoning</em>: a
            ~24K-parameter agent packs orders where the right action depends on the whole basket.</p>
        </section>
        {/* intro */}
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-300">The warehouse task</h2>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            An order is a basket of items (SKUs <span className="font-mono">A–F</span>). The agent walks the
            warehouse, picks each item and packs it. Packing is <b>relational</b>: whether an item needs
            padding, and which box it goes in, depends on <em>what else is in the basket</em>. A{' '}
            <span style={{ color: '#f472b6' }}>fragile</span> item needs <b>padding</b> only if something{' '}
            <span style={{ color: '#60a5fa' }}>heavy</span> is in the same order; a{' '}
            <span style={{ color: '#fbbf24' }}>chemical</span> item goes in <b>box 2</b> only if there's{' '}
            <span style={{ color: '#34d399' }}>food</span> in the order. Deciding one item's action requires
            reading the others, so the model must <b>attend across the basket</b>. No SKU's attribute is ever
            a token: the model <b>infers the attributes</b> from the packing decisions.
          </p>
        </section>

        {/* live demo grid — shared with embed.html?demo=warehouse (WarehouseDemo) */}
        <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <WarehouseDemo
            trainer={activeTrainer}
            ready={activeReady}
            status={bundledStatus}
            controls={
              <span className="ml-auto flex items-center gap-1">
                <span className="text-slate-400">model:</span>
                <button className={'rounded px-2 py-0.5 text-[11px] ' + (view === 'bundled' ? 'bg-fuchsia-700 text-white' : 'bg-slate-800 text-slate-300')} onClick={() => setView('bundled')} disabled={!bundled}>trained agent</button>
                <button className={'rounded px-2 py-0.5 text-[11px] ' + (view === 'live' ? 'bg-fuchsia-700 text-white' : 'bg-slate-800 text-slate-300')} onClick={() => setView('live')}>your live model</button>
              </span>
            }
            caption={
              <p className="max-w-3xl text-[11px] leading-relaxed text-slate-400">
                {view === 'bundled'
                  ? `The ${bundled ? '' : '(loading) '}trained agent packs even baskets it never saw in training — proof it learned the rule, not a lookup table. Try a 🎲 random held-out order.`
                  : 'This is your from-scratch model below — untrained it packs nonsense; train it and watch these orders come right.'}
              </p>
            }
          />
        </section>

        {/* train it yourself */}
        <section id="train" className="scroll-mt-6 space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-sm font-semibold text-slate-200">Train one from scratch — SFT teaches the job, RL makes it better at it</h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!running ? (
              <button className={btn + ' border-emerald-600 bg-emerald-900/40 text-emerald-200'} onClick={play}>▶ {step > 0 ? 'Resume' : 'Train the agent'}</button>
            ) : (
              <button className={btn + ' border-amber-600 bg-amber-900/40 text-amber-200'} onClick={pause}>⏸ Pause</button>
            )}
            <button className={btn + ' border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'} onClick={reset}>↺ Reset</button>
            <span className="text-slate-400">step {step} · phase <span style={{ color: phase === 'warmup' ? SFT : RL }}>{phase === 'warmup' ? 'SFT (imitate the expert)' : 'RL (reward only)'}</span></span>
            {autoPaused && <span className="text-emerald-300">{autoPaused === 'converged' ? '✓ converged — auto-paused (Reset to run again)' : 'reached step cap — paused'}</span>}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1 text-[11px] text-slate-400">held-out accuracy — <span style={{ color: SFT }}>SFT</span> learns the rule &amp; generalises, then <span style={{ color: RL }}>RL</span> pushes it higher</div>
              <LineChart series={accSeries} width={440} height={180} yLabel="%" />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-slate-400"><span style={{ color: REW }}>RL mean reward</span> — the fraction of its own sampled attempts the verifier accepts</div>
              <LineChart series={rewardSeries} width={440} height={180} yLabel="%" />
            </div>
          </div>
          <div>
            <div className="mb-1 text-[11px] text-slate-400">its attempts on a fresh sample of unseen orders each eval — <span style={{ color: RL }}>correct</span> / <span style={{ color: '#f87171' }}>wrong</span></div>
            <div className="space-y-0.5 font-mono text-[12px]">
              {attempts.length === 0 ? (
                <div className="text-[11px] text-slate-400">press Train — held-out attempts appear as it learns</div>
              ) : attempts.map((a, i) => (
                <div key={i} className="flex flex-wrap items-center gap-x-1">
                  <span className="text-slate-400">order {a.basket.join(' ')} =&gt;</span>
                  <span style={{ color: a.correct ? RL : '#f87171' }}>{a.planText || '…'} {a.correct ? '✓' : '✗'}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="max-w-3xl text-[11px] leading-relaxed text-slate-400">
            <b>SFT</b> imitates a scripted expert until it packs unseen orders correctly (the accuracy climb —
            that generalisation is the proof it learned the <em>rule</em>, not a lookup). Then <b>RL</b> takes
            over: it samples its <em>own</em> attempts on unseen orders, a verifier says right/wrong, and it
            reinforces the correct ones — pushing accuracy above the SFT plateau <b>from the reward alone, no new
            labels</b> (the lab's RLVR idea, now on a multi-step agent). Honest caveats: it needs a verifiable
            task and a competent base (that's the SFT warm-up — the cold-start problem); the RL gain is a modest
            polish here, and naïve policy gradient is finicky (settings tuned offline). Give it a minute or two.
          </p>
        </section>

        {/* discovered concepts */}
        {activeTrainer && (
          <section id="concepts" className="scroll-mt-6 space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
            <h2 className="text-sm font-semibold text-slate-200">It discovered the concepts nobody labelled</h2>
            <div className="flex flex-wrap items-start gap-6">
              <ConceptMap model={activeTrainer.model} tok={activeTrainer.tok} />
              <p className="max-w-sm text-[12px] leading-relaxed text-slate-400">
                The model only ever saw SKU letters and the packing decisions — never the words
                "fragile / heavy / food / chemical". Yet projecting its learned SKU embeddings to 2-D, they
                <b> cluster by that hidden attribute</b>: to pack correctly it needed some internal notion of
                each SKU's nature, and the structure is there to be found. (Same trick as the digit "number line" on the{' '}
                <a className="text-fuchsia-300 hover:underline" href="./learn.html">How-it-works</a> page.)
                {view === 'live' && ' Train the model above and watch these clusters sharpen.'}
              </p>
            </div>
            <div className="text-[11px] text-slate-400">hidden attribute key (for reference — not shown to the model): {Object.entries(ATTR).map(([s, a]) => `${s}=${a}`).join(' · ')}</div>
            <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
              This result has a name, and the name is worth knowing because it is used for three different
              claims. A{' '}
              <a className="text-fuchsia-300 hover:underline" href="./glossary.html#world-model">world model</a>{' '}
              can mean a learned stand-in for an environment that an agent plans inside; or a video generator
              treated as a simulator; or — this one — the claim that a model trained only to predict the
              surface of something ends up representing whatever produced it. The third is the only one this
              page has evidence for, and the honest limit is the <b>kind</b> of evidence: a 2-D projection
              showing the goods separated by fragility tells you the structure is in there. It does not show
              that the packing decision <i>reads</i> it. The stronger standard belongs to the Othello
              board-game result, which went past looking and <b>edited</b> the representation, changing the
              move that came out. We have the map; they moved the territory. It is the same caution the{' '}
              <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=head-ablation">ablation</a>{' '}
              tabs carry — finding that a part is necessary is not the same as finding where the work happens.
            </p>
          </section>
        )}

        {/* the policy gate: checking the agent from outside, human on the loop */}
        <section id="policy" className="scroll-mt-6 space-y-3 rounded-lg border border-amber-900/40 bg-slate-900/40 p-4">
          <h2 className="text-base font-bold text-sky-200">Checking the agent: a human on the loop, not in it</h2>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            The agent above gets about {MEASURED.warehouseHeldOut.pct}% of unseen orders right. That is good, and it is not
            good enough to let it pack chemicals next to food unsupervised. The usual answer is a person who approves
            every action: a human <b>in</b> the loop. It works, and it turns the person into the bottleneck, approving
            hundreds of actions that were fine.
          </p>
          <p className="max-w-3xl text-[13px] leading-relaxed text-slate-300">
            The alternative is a <b>policy gate</b>. Every action the agent asks for is a typed request, and a few rules
            the model never sees decide ALLOW or DENY <em>before</em> it runs. The rules read the catalogue (which items
            are fragile, heavy, food or chemical), the very thing the model had to guess. Some rules look at one action;
            some look back over what the agent has already done in this order. A denied action never happens: the order
            stops and goes to a person, with the rule it broke. The person writes the rules and reads the escalations. That
            is a human <b>on</b> the loop. Below, the shipped agent runs every one of the {MEASURED.policyGate.orders} orders
            through the gate.
          </p>
          <PolicyGate trainer={bundled} />
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Three things to notice. <b>What the gate catches:</b> anything it has a rule for, whatever model is running,
            because the check does not move when the model does. <b>What it cannot catch:</b> an allowed action that is
            merely worse. A longer walk breaks no rule, so it is watched as a number, not blocked. <b>Where it is weakest:</b>{' '}
            the step that turns the model's text into actions. Flip to the lax parser with five tries per order and a typo
            walks straight through rules that were never wrong. AWS's automated-reasoning checks on free text carry the
            same weak point, because a model does that translation. This is why the strongest version of this idea checks{' '}
            <em>actions</em>, which are already typed, rather than prose. The same gate in front of a hijacked agent is
            in the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=injection">prompt-injection demo</a>.
          </p>
        </section>

        {/* output → input: the other half of the harness */}
        <section id="loop-halves" className="scroll-mt-6 space-y-2 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-sm font-semibold text-slate-200">Output now, input next — the two halves of a harness</h2>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Both agents use the harness for <b>output</b>: the model emits a tool call — a packing action, a
            move — and the harness runs it and <b>validates</b> it. The other half is <b>input</b>: an agent{' '}
            <b>reads a tool's result back</b> into its context and chooses the next action. The tic-tac-toe
            agent does this every turn when it reads the new board. A warehouse agent could call a{' '}
            <span className="font-mono">scan</span> tool and read an item's nature instead of inferring it.
            Read-back carries the risk: the loop writes a result into the context with no boundary between
            data and instructions, so whoever controls a result can plant the next command —{' '}
            <b>prompt injection</b>. Both are live on the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=loop">agent loop</a>{' '}
            and the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=injection">injection demo</a>.
          </p>
        </section>

        {/* embedded intelligence — the economic argument, and the number it rests on */}
        <section id="embedded" className="scroll-mt-6 space-y-3 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-base font-bold text-sky-200">
            Embedded intelligence, and the future of software
          </h2>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-300">
            Both agents above are fun, and neither is what this technology is likely to be for. So
            here is the commercial version of the same mechanism, and the argument about where
            software goes next.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Notice what has barely changed since 2019: business software. The last few years bolted
            a chat window onto the side of it, which is precisely what you would expect from a
            technology built to please a person reading the answer. Every model you have met was
            trained that way — shown pairs of answers and told which one a human preferred. That
            makes a superb assistant and a poor component. The lesson most businesses have drawn is
            blunt: do not let it make decisions that cost you anything.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            The alternative is not a cleverer chatbot. It is a model small and cheap enough to sit{' '}
            <em>inside</em> the software, deciding things, with no prose for anyone to read. Below
            is one: <b>{BUNDLES.classifier.paramsLabel} parameters</b>, trained on{' '}
            {MEASURED.classifier.nTrain.toLocaleString()} short customer messages, sorting a grocery
            operation's inbound post into eight routes. One forward pass, eight allowed answers, a
            probability on each — the same typed decision the game agent makes, doing something a
            business would actually pay for.
          </p>

          <ClassifierDemo />

          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            The threshold is the whole design. Above it the message is routed and nobody looks at
            it; below it a person does. Raise the bar for decisions that matter more — an allergy
            note misrouted is not a refund, it is a safety incident — and lower it where being
            wrong is cheap. This is what people mean by putting intelligence inside a business
            rather than beside it, and it is a genuinely different proposition from a chat window.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            It is also where the honest version of this argument gets uncomfortable. The five
            messages in the middle of that table were written to be genuinely two-sided, and the
            model is not unsure about most of them — it answers one reading at 98%, 80%, 77% and
            routes them with nobody watching. Its confidence is a report on how familiar the
            wording is, not on how ambiguous the situation is, so the threshold catches the cases
            the model knows are hard and lets through the ones it does not know are hard. Nothing
            about a fixed set of answers and a probability on each fixes that. It is the argument
            for keeping a sample of the automated route under human review, permanently, rather
            than only reviewing what the model hands over.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            The last two rows are the other half of the same limit. This model generalises over the{' '}
            <em>product</em> almost perfectly — {MEASURED.classifier.unseenProduct}% on items it has
            never seen — and over the <em>phrasing</em> hardly at all, managing{' '}
            {MEASURED.classifier.unseenPhrasing}% when the wording is new, against{' '}
            {MEASURED.classifier.chance}% for guessing. At this size it matches wording rather than
            meaning. Every deployment of this idea has a boundary like that somewhere, and finding
            where yours sits is the work.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            One more thing is worth being exact about, because a real product would not be built the
            way this one is. A production classifier would have a{' '}
            <a className="text-fuchsia-300 hover:underline" href="./glossary.html#classification-head">
              classification head
            </a>{' '}
            — the last matrix swapped for one that scores eight categories instead of thirty-seven
            characters, trained on "which route was right" rather than "which character came next".
            What is below keeps the whole character vocabulary and reads eight of its scores. It is
            the cheap version, and it is the reason the same model can be inspected everywhere else on
            this site.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            So how much does the cheap version cost? Less than expected, and the measurement is worth
            reporting because it went the other way. Discarding everything outside the eight answers
            could inflate the confidence — divide by a small remainder and any number comes out
            large. Across all {MEASURED.maskedRead.nInFormat.toLocaleString()} messages in the training
            set and both held-out sets, the mass landing outside the eight is at most{' '}
            <b>{MEASURED.maskedRead.escapedWorst}%</b>, and the highest-scoring character in the whole
            vocabulary was one of the eight <b>every single time</b>. The model learned the format so
            completely that the constraint in the reading code has nothing left to do. Which also means
            it is not hiding anything: type <b>hello</b> into the box and it comes back as{' '}
            <b>{MEASURED.maskedRead.helloRoute} at {MEASURED.maskedRead.helloShown}%</b> with nothing
            discarded at all. That confidence is the model's own, not an artefact of the reading.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            Where the two do part company is on input that stops looking like training data. Type
            forty identical letters into the box above and <b>{MEASURED.maskedRead.degenerateEscaped}%</b>{' '}
            of the model's belief lands outside the eight answers — it wants to carry on writing
            letters — and the demo still reports a route at{' '}
            <b>{MEASURED.maskedRead.degenerateShown}%</b>, computed entirely from the remainder. A
            classification head cannot do that, because it has no other tokens to prefer. That is the
            real difference: with a head the guarantee is structural and free; here it is a habit the
            model learned, which cost training capacity and holds only while the input behaves.
          </p>
          <div className="max-w-3xl overflow-x-auto">
            <table className="w-full min-w-[34rem] border-collapse text-[11px]">
              <caption className="pb-1 text-left text-[11px] text-slate-500">
                Four ways to make a model answer from a fixed set. They are routinely called the same
                thing and they are not.
              </caption>
              <thead>
                <tr className="border-b border-slate-700 text-left text-slate-300">
                  <th className="py-1 pr-3 font-semibold">shape</th>
                  <th className="py-1 pr-3 font-semibold">an answer means what it means because of</th>
                  <th className="py-1 pr-3 font-semibold">passes</th>
                  <th className="py-1 font-semibold">what the probability was trained to do</th>
                </tr>
              </thead>
              <tbody className="text-slate-400">
                <tr className="border-b border-slate-800">
                  <td className="py-1 pr-3 text-slate-300">classification head</td>
                  <td className="py-1 pr-3">training — new categories need a retrain</td>
                  <td className="py-1 pr-3">one</td>
                  <td className="py-1">be right, on its own fixed set</td>
                </tr>
                <tr className="border-b border-slate-800">
                  <td className="py-1 pr-3 text-slate-300">reading a few vocabulary scores</td>
                  <td className="py-1 pr-3">the prompt</td>
                  <td className="py-1 pr-3">one, at one position, which has only seen what came before it</td>
                  <td className="py-1">nothing — it is a by-product of predicting the next character</td>
                </tr>
                <tr className="border-b border-slate-800">
                  <td className="py-1 pr-3 text-slate-300">scoring each option against the text</td>
                  <td className="py-1 pr-3">the prompt</td>
                  <td className="py-1 pr-3">one <em>per option</em></td>
                  <td className="py-1">whatever the fine-tune happened to give it</td>
                </tr>
                <tr>
                  <td className="py-1 pr-3 text-slate-300">a decision model</td>
                  <td className="py-1 pr-3">a description supplied with the request</td>
                  <td className="py-1 pr-3">one, for every question at once</td>
                  <td className="py-1 text-slate-300">be honest — that is the whole training objective</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            This page is row two, and so is every multiple-choice benchmark score you have ever read.
            Row one is what a business would actually deploy. The bottom row is what is now being sold,
            and the honest summary is that only its last column is new: answering from a fixed set is
            decades old, and a probability that is trained to mean something is not. Which is why the
            argument always lands back on the same question, and why this site keeps measuring it.
          </p>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">
            It also rests entirely on one number being real. A threshold is only a control if the
            confidence varies with the input, and{' '}
            <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=calibration">
              the undertrained agent on this very page
            </a>{' '}
            reports the same confidence — 17.4158% to 17.4225% — on every board in the game. It
            looked exactly like a measurement for weeks. Before you design a process around a
            confidence score, check that it moves, and check what it was scored against.
          </p>
        </section>

        {/* the whole book in one page */}
        <section id="recap" className="scroll-mt-6 space-y-2 rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-sm font-semibold text-slate-200">The whole book, in one page</h2>
          <p className="max-w-3xl text-[12px] leading-relaxed text-slate-400">These two agents touch every idea in the site:</p>
          <ul className="max-w-3xl space-y-1 text-[12px] text-slate-400">
            <li>• <b>Next-token prediction</b> — every move and every packing action is one character guessed after another; you met it on{' '}
              <a className="text-fuchsia-300 hover:underline" href="./explain.html?section=prediction">the genAI overview, §1</a></li>
            <li>• <b>Attention</b> — packing depends on the whole order, the move on the whole board; you followed it through a real forward pass on{' '}
              <a className="text-fuchsia-300 hover:underline" href="./learn.html?section=attention">What a transformer is, §3</a></li>
            <li>• <b>Generalisation</b> — the warehouse packs orders it never trained on, which is a learned rule and not a lookup; you watched that jump happen in{' '}
              <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=advanced-grokking">the lab's grokking demo</a></li>
            <li>• <b>The check layer</b> — a deterministic guard around a probabilistic model, which is the toggle you flipped at the top of this page; the same idea drives{' '}
              <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=tools">Tools &amp; agents §1</a></li>
            <li>• <b>The loop, and its risk</b> — output now, input next, and whoever controls a result can plant the next command →{' '}
              <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=loop">the agent loop</a> and{' '}
              <a className="text-fuchsia-300 hover:underline" href="./harness.html?section=injection">prompt injection</a></li>
            <li>• <b>SFT → RL</b> — imitate an expert, then improve from a verifier alone →{' '}
              <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=reward-learning-rlvr">reward learning</a></li>
            <li>• <b>Interpretability</b> — heads that learned to look at danger, a head you can ablate, features you can name →{' '}
              <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=head-ablation">head ablation</a> and{' '}
              <a className="text-fuchsia-300 hover:underline" href="./lab.html?tab=dictionary-sae">the feature dictionary</a></li>
          </ul>
          <p className="max-w-3xl text-[11px] leading-relaxed text-slate-400">
            Attention, generalisation, agents, SFT→RL and interpretability, in {BUNDLES.tictactoe.paramsLabel}{' '}
            parameters. All of it is next-token prediction at a size you can see through — with one
            asterisk worth keeping: a transformer does not have to be used this way. Read only the
            nine cell scores, as this page does, and the same network is a classifier rather than a
            writer. The architecture is the general thing; predicting the next token is the job we
            usually give it.
          </p>
          <p className="max-w-3xl text-[11px] leading-relaxed text-slate-400">
            Where to go next: the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./glossary.html">glossary</a> if a word here
            was doing more work than it explained, the{' '}
            <a className="text-fuchsia-300 hover:underline" href="./lab.html">lab</a> if you want to break
            something, or{' '}
            <a className="text-fuchsia-300 hover:underline" href="./teachers.html">For teachers</a> if you
            want to run this with other people.
          </p>
        </section>
      </div>
    </div>
  )
}
