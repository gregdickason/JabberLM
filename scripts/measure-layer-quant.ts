// Does it pay to quantise different parts of a model differently? (A LinkedIn question on the
// "Making models smaller" dispatch, Dec 2026.) Three experiments, on any bundled model that sorts:
//
//   1. SENSITIVITY — everything else at fp32, quantise ONE matrix (then one group) to 4/3/2 bits,
//      both schemes. Which parts are fragile? Each matrix's outlier ratio (max|w|/σ) is printed
//      beside its drop, so "this layer's job is sensitive" can be told apart from "this layer has
//      an outlier".
//   2. PROTECT ONE — everything at the collapse setting (3-bit uniform; 2-bit non-uniform), then
//      keep one group at fp32. Does sparing one small part rescue the model?
//   3. SAME BUDGET — mixed precision only "wins" if it beats spending the same bits evenly. At an
//      average of 3 and of 4 bits per weight, compare: all-even, greedy by measured sensitivity
//      (from exp 1 — chosen on the same test, so it flatters itself; said so in the output),
//      greedy by outlier ratio (needs no test), and three random orders (seeded) as a control.
//
//   node node_modules/vitest/node_modules/vite-node/vite-node.mjs scripts/measure-layer-quant.ts [sort|multitask]
//
// Writes a JSON of every run next to the console tables (OUT env, default scratch path below).
import { readFileSync, writeFileSync } from 'node:fs'
import { deserialize, type SavedModel } from '../src/engine/persist'
import { sortAccuracy } from '../src/interp/ablation'
import { sortHeldOut } from '../src/data/tasks'
import { quantiseByPlan, modelBytesByPlan, type BitPlan, type Scheme } from '../src/interp/quantization'
import { buildMultitaskCorpus } from './multitask-corpus'

const which = process.argv[2] ?? 'sort'
const file = which === 'multitask' ? 'public/multitask-model.json' : 'public/sort-model.json'
const held = which === 'multitask' ? buildMultitaskCorpus().sortHeldOut : sortHeldOut()
const saved = JSON.parse(readFileSync(file, 'utf8')) as SavedModel
const OUT = process.env.OUT ?? `layer-quant-${which}.json`

const matrices = saved.params.filter((p) => p.rows > 1)
const labels = matrices.map((p) => p.label)
const sizeOf = Object.fromEntries(matrices.map((p) => [p.label, p.rows * p.cols])) as Record<string, number>
const outlierOf = Object.fromEntries(
  matrices.map((p) => {
    const d = p.data as number[]
    let s = 0
    let s2 = 0
    let mx = 0
    for (const x of d) {
      s += x
      s2 += x * x
      mx = Math.max(mx, Math.abs(x))
    }
    return [p.label, mx / Math.sqrt(s2 / d.length - (s / d.length) ** 2)]
  }),
) as Record<string, number>
const N = labels.reduce((a, l) => a + sizeOf[l], 0)

// groups: attention and MLP per layer, and the two embeddings on their own (the token embedding
// is ALSO the output layer here — weight tying — so it is never lumped in with anything)
const nLayers = saved.config.nLayers
const GROUPS: Record<string, string[]> = {}
for (let l = 0; l < nLayers; l++) {
  GROUPS[`L${l} attention`] = ['Wq', 'Wk', 'Wv', 'Wo'].map((w) => `L${l}.${w}`)
  GROUPS[`L${l} MLP`] = ['W1', 'W2'].map((w) => `L${l}.${w}`)
}
GROUPS['token embed (+output)'] = ['tokenEmbed']
GROUPS['position embed'] = ['posEmbed']

type Run = { exp: string; scheme: Scheme; label: string; plan: Record<string, number>; acc: number; effBits: number; kb: number }
const runs: Run[] = []
let t0 = Date.now()
const fp32 = (() => {
  const tr = deserialize(saved)
  return sortAccuracy(tr.model, tr.tok, held)
})()
const msPerRun = Date.now() - t0

function run(exp: string, scheme: Scheme, label: string, plan: BitPlan): Run {
  const tr = deserialize(saved)
  const { effBits } = quantiseByPlan(tr.model, plan, scheme)
  const acc = sortAccuracy(tr.model, tr.tok, held)
  const r: Run = {
    exp,
    scheme,
    label,
    plan: Object.fromEntries(labels.map((l) => [l, plan(l)])),
    acc,
    effBits,
    kb: modelBytesByPlan(tr.model, plan, scheme) / 1024,
  }
  runs.push(r)
  return r
}
const pad = (s: string | number, n: number) => String(s).padEnd(n)
const lpad = (s: string | number, n: number) => String(s).padStart(n)

console.log(`\n${file} · ${held.length} held-out lists · fp32 accuracy ${fp32}% · ${labels.length} matrices, ${N.toLocaleString()} weights`)
console.log(`(each run ≈ ${(msPerRun / 1000).toFixed(1)}s; one list = ${(100 / held.length).toFixed(2)} points)\n`)

const SCHEMES: Scheme[] = ['uniform', 'nonuniform']
const BITS = [4, 3, 2]

// ── 1a. one matrix at a time ───────────────────────────────────────────────────────────────
console.log('EXP 1a — quantise ONE matrix, everything else fp32. Accuracy (%) at 4/3/2 bits.')
console.log(`${pad('matrix', 12)}${lpad('size', 6)}${lpad('max/σ', 7)}   uniform 4/3/2     non-uniform 4/3/2`)
const sens: Record<Scheme, Record<number, Record<string, number>>> = { uniform: {}, nonuniform: {} }
for (const sc of SCHEMES) for (const b of BITS) sens[sc][b] = {}
for (const l of labels) {
  const cells: string[] = []
  for (const sc of SCHEMES) {
    const accs = BITS.map((b) => {
      const r = run('1a', sc, l, (x) => (x === l ? b : 32))
      sens[sc][b][l] = fp32 - r.acc
      return r.acc
    })
    cells.push(accs.map((a) => lpad(a, 4)).join(' '))
  }
  console.log(`${pad(l, 12)}${lpad(sizeOf[l], 6)}${lpad(outlierOf[l].toFixed(1), 7)}   ${cells[0]}     ${cells[1]}`)
}

// ── 1b. one group at a time ────────────────────────────────────────────────────────────────
console.log('\nEXP 1b — quantise ONE group, everything else fp32. Accuracy (%) at 4/3/2 bits.')
console.log(`${pad('group', 24)}${lpad('weights', 8)}   uniform 4/3/2     non-uniform 4/3/2`)
for (const [g, ms] of Object.entries(GROUPS)) {
  const cells = SCHEMES.map((sc) =>
    BITS.map((b) => lpad(run('1b', sc, g, (x) => (ms.includes(x) ? b : 32)).acc, 4)).join(' '),
  )
  console.log(`${pad(g, 24)}${lpad(ms.reduce((a, m) => a + sizeOf[m], 0), 8)}   ${cells[0]}     ${cells[1]}`)
}

// ── 2. protect one group ───────────────────────────────────────────────────────────────────
for (const [sc, b] of [['uniform', 3], ['nonuniform', 2]] as [Scheme, number][]) {
  console.log(`\nEXP 2 — everything at ${b}-bit ${sc}, then keep ONE group at fp32.`)
  const base = run('2', sc, 'protect nothing', () => b)
  console.log(`${pad('protect nothing', 24)}${lpad(base.acc, 5)}%`)
  for (const [g, ms] of Object.entries(GROUPS)) {
    const r = run('2', sc, `protect ${g}`, (x) => (ms.includes(x) ? 32 : b))
    console.log(`${pad(g, 24)}${lpad(r.acc, 5)}%   (${((ms.reduce((a, m) => a + sizeOf[m], 0) / N) * 100).toFixed(0)}% of the weights kept at fp32)`)
  }
}

// ── 3. same budget ─────────────────────────────────────────────────────────────────────────
// Deep-first greedy: everyone starts at the floor; walk the ranking and give each matrix the
// highest level the remaining budget allows. Budget = average bits × total weights (codebook
// bytes for non-uniform are reported in kb, not charged to the budget — they are ~1%).
const LEVELS = [2, 3, 4, 6, 8]
function allocate(order: string[], avg: number, floor: number): Record<string, number> {
  const plan: Record<string, number> = Object.fromEntries(labels.map((l) => [l, floor]))
  let left = avg * N - floor * N
  for (const l of order) {
    for (const lv of [...LEVELS].reverse()) {
      if (lv <= plan[l]) break
      const cost = (lv - plan[l]) * sizeOf[l]
      if (cost <= left + 1e-9) {
        left -= cost
        plan[l] = lv
        break
      }
    }
  }
  return plan
}
function rng(seed: number) {
  let s = seed
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
}
const shuffled = (seed: number) => {
  const a = [...labels]
  const r = rng(seed)
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const avgBits = (plan: Record<string, number>) => labels.reduce((a, l) => a + plan[l] * sizeOf[l], 0) / N
const describe = (plan: Record<string, number>) => {
  const by: Record<number, string[]> = {}
  for (const l of labels) (by[plan[l]] ??= []).push(l)
  return Object.keys(by)
    .map(Number)
    .sort((a, b) => b - a)
    .map((b) => `${b}b: ${by[b].length > 6 ? by[b].length + ' matrices' : by[b].join(' ')}`)
    .join(' | ')
}

for (const avg of [3, 4]) {
  for (const sc of SCHEMES) {
    console.log(`\nEXP 3 — average ${avg} bits per weight, ${sc}.`)
    const floor = avg - 1
    const sensBits = Math.max(2, avg - 1) // rank by the damage at the floor width
    const bySens = [...labels].sort((a, b) => sens[sc][sensBits][b] - sens[sc][sensBits][a] || outlierOf[b] - outlierOf[a])
    const byOutlier = [...labels].sort((a, b) => outlierOf[b] - outlierOf[a])
    const arms: [string, Record<string, number>][] = [
      [`even (all ${avg})`, Object.fromEntries(labels.map((l) => [l, avg]))],
      ['by measured sensitivity*', allocate(bySens, avg, floor)],
      ['by outlier ratio', allocate(byOutlier, avg, floor)],
      ['random order, seed 1', allocate(shuffled(1), avg, floor)],
      ['random order, seed 2', allocate(shuffled(2), avg, floor)],
      ['random order, seed 3', allocate(shuffled(3), avg, floor)],
    ]
    for (const [name, plan] of arms) {
      const r = run(`3 avg${avg}`, sc, name, (l) => plan[l])
      console.log(`${pad(name, 26)}${lpad(r.acc, 5)}%  avg ${avgBits(plan).toFixed(2)}b  ${r.kb.toFixed(1)} KB   ${describe(plan)}`)
    }
  }
}
// ── 3b. gentler mixed precision ──────────────────────────────────────────────────────────
// Exp 3's deep-first greedy paid for 8-bit matrices by pushing ~15 others to the floor, and
// exp 1 shows the floor (2 bits) is ruinous almost anywhere — so it partly measured a bad
// allocator, not mixed precision. Two fairer arms:
//   capped greedy: deep-first down the sensitivity ranking, but never above avg+2 — so the
//     most fragile get +1/+2 and only the rest drop to avg−1. (A round-robin version was tried
//     first and is NOT here: its first pass lifted every matrix back to avg and spent the whole
//     budget, so it reproduced "even" exactly — a duplicate, not a test.)
//   depth taper: what exp 1 found, written by hand — embeddings 8, first layer avg+1, the
//     rest avg−1. Its size is whatever that comes to (under budget on the sort model, slightly
//     over on the three-skill one, whose token embedding is bigger); the avg column says which.
//   embeddings 8, rest even: the commonest real-world mix. Over budget by the embeddings'
//     share; reported, not hidden.
function allocateCapped(order: string[], avg: number, floor: number, cap: number): Record<string, number> {
  const plan: Record<string, number> = Object.fromEntries(labels.map((l) => [l, floor]))
  let left = avg * N - floor * N
  for (const l of order) {
    for (const lv of LEVELS.filter((x) => x > floor && x <= cap).reverse()) {
      const cost = (lv - plan[l]) * sizeOf[l]
      if (cost <= left + 1e-9) {
        left -= cost
        plan[l] = lv
        break
      }
    }
  }
  return plan
}
const depthTaper = (avg: number): Record<string, number> =>
  Object.fromEntries(
    labels.map((l) => [l, l === 'tokenEmbed' || l === 'posEmbed' ? 8 : l.startsWith('L0.') ? avg + 1 : avg - 1]),
  )
for (const avg of [3, 4]) {
  for (const sc of SCHEMES) {
    console.log(`\nEXP 3b — average ${avg} bits per weight, ${sc}: gentler mixes.`)
    const bySens = [...labels].sort((a, b) => sens[sc][avg - 1][b] - sens[sc][avg - 1][a] || outlierOf[b] - outlierOf[a])
    const arms: [string, Record<string, number>][] = [
      [`even (all ${avg})`, Object.fromEntries(labels.map((l) => [l, avg]))],
      ['capped greedy by sensitivity*', allocateCapped(bySens, avg, avg - 1, avg + 2)],
      ['depth taper (by hand)', depthTaper(avg)],
      ['embeddings 8, rest even', Object.fromEntries(labels.map((l) => [l, l === 'tokenEmbed' || l === 'posEmbed' ? 8 : avg]))],
    ]
    for (const [name, plan] of arms) {
      const r = run(`3b avg${avg}`, sc, name, (l) => plan[l])
      console.log(`${pad(name, 30)}${lpad(r.acc, 5)}%  avg ${avgBits(plan).toFixed(2)}b  ${r.kb.toFixed(1)} KB   ${describe(plan)}`)
    }
  }
}
console.log('\n* chosen from exp 1 on the SAME 145 lists it is scored on, so it flatters itself;')
console.log('  "by outlier ratio" needs no test at all, and the random orders are the control.')

writeFileSync(OUT, JSON.stringify({ file, n: held.length, fp32, outlierOf, sizeOf, groups: GROUPS, runs }, null, 1))
console.log(`\n${runs.length} runs · ${((Date.now() - t0) / 60000).toFixed(1)} min · wrote ${OUT}`)
