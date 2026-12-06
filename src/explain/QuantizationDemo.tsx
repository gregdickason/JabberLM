import { useEffect, useMemo, useRef, useState } from 'react'
import { deserialize, type SavedModel } from '../engine/persist'
import { sortAccuracy } from '../interp/ablation'
import { sortHeldOut } from '../data/tasks'
import {
  quantiseModel,
  modelBytes,
  uniformLevels,
  lloydMaxLevels,
  levelCount,
  type Scheme,
} from '../interp/quantization'
import { MEASURED } from '../data/modelStats'
import LineChart from '../viz/LineChart'
import { card } from './ui'

// The sweep: 32-bit (full precision) down to 2-bit, two ways of rounding. UNIFORM spaces the
// allowed values evenly; NON-UNIFORM (Lloyd-Max) puts them where the weights actually are.
// Same number of values either way — only the spacing differs. On the bundled sort model
// the uniform curve holds then falls off a cliff at 3 bits; non-uniform moves the cliff
// down a bit (figures in MEASURED.quantisation, from scripts/measure-quantisation.ts).
const BITS = [32, 8, 4, 3, 2]
const U = '#a78bfa' // violet — uniform
const NU = '#2dd4bf' // teal — non-uniform
// The matrix the histogram opens on: the one with the most extreme outlier (its largest
// weight is ~14 standard deviations out), so the even grid's waste is easiest to see. The
// copy says it was chosen for that, and the picker lets a reader check any other.
const DEFAULT_MATRIX = 'L2.W2'

type Cell = { acc: number; eff: number; bytes: number }
type Row = { bits: number; u: Cell; nu?: Cell }

/**
 * The sweep as measured offline (MEASURED.quantisation, scripts/measure-quantisation.ts), so the
 * result is on screen when the page loads. It used to appear only after pressing the button,
 * and with the histogram rendering on load underneath, readers took the histogram for the whole
 * demo and could not find the cliff. Sizes are computed from the real model, not stored.
 */
function measuredRows(s: SavedModel): Row[] {
  const m = deserialize(s).model
  const Q = MEASURED.quantisation
  return BITS.flatMap((bits): Row[] => {
    if (bits === 32) return [{ bits, u: { acc: Q.fp32, eff: 32, bytes: modelBytes(m, 32) } }]
    const r = Q.rows.find((x) => x.bits === bits)
    if (!r) return []
    return [
      {
        bits,
        u: { acc: r.uniform, eff: r.effU, bytes: modelBytes(m, bits) },
        nu: { acc: r.nonuniform, eff: r.effNU, bytes: modelBytes(m, bits, 'nonuniform') },
      },
    ]
  })
}

const q = MEASURED.quantisation.rows.find((r) => r.bits === 3)!

function describe(label: string): string {
  const m = /^L(\d+)\.(\w+)$/.exec(label)
  const names: Record<string, string> = {
    Wq: 'attention query',
    Wk: 'attention key',
    Wv: 'attention value',
    Wo: 'attention output',
    W1: 'MLP input',
    W2: 'MLP output',
  }
  if (m) return `layer ${Number(m[1]) + 1} ${names[m[2]] ?? m[2]}`
  return label === 'tokenEmbed' ? 'token embedding' : label === 'posEmbed' ? 'position embedding' : label
}

/** One real weight matrix as a histogram, with each scheme's allowed values drawn under it. */
function GridPicture({ saved }: { saved: SavedModel }) {
  const matrices = useMemo(() => saved.params.filter((p) => p.rows > 1), [saved])
  const [label, setLabel] = useState(
    matrices.some((m) => m.label === DEFAULT_MATRIX) ? DEFAULT_MATRIX : matrices[0]?.label ?? '',
  )
  const [bits, setBits] = useState(3)
  const mat = matrices.find((m) => m.label === label) ?? matrices[0]

  const pic = useMemo(() => {
    if (!mat) return null
    const data = mat.data as number[]
    let maxAbs = 0
    let s = 0
    let s2 = 0
    for (const x of data) {
      maxAbs = Math.max(maxAbs, Math.abs(x))
      s += x
      s2 += x * x
    }
    const sd = Math.sqrt(s2 / data.length - (s / data.length) ** 2)
    const BINS = 61
    const counts = new Array(BINS).fill(0)
    for (const x of data) counts[Math.min(BINS - 1, Math.floor(((x + maxAbs) / (2 * maxAbs)) * BINS))]++
    return {
      maxAbs,
      outlier: maxAbs / sd,
      n: data.length,
      counts,
      peak: Math.max(...counts),
      u: uniformLevels(data, bits),
      nu: lloydMaxLevels(data, levelCount(bits)),
    }
  }, [mat, bits])

  if (!pic) return null
  const W = 480
  const X = (v: number) => 8 + ((v + pic.maxAbs) / (2 * pic.maxAbs)) * (W - 16)
  const bw = (W - 16) / pic.counts.length
  const ticks = (lv: number[], y: number, color: string) =>
    lv.map((v, i) => (
      <line key={i} x1={X(v)} x2={X(v)} y1={y} y2={y + 12} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    ))

  return (
    <div className="mt-3 rounded border border-slate-800 bg-slate-950/40 p-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
        <span>Where the allowed values sit, on one real matrix:</span>
        <select
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[11px] text-slate-200"
        >
          {matrices.map((m) => (
            <option key={m.label} value={m.label}>
              {describe(m.label)}
            </option>
          ))}
        </select>
        <span className="ml-auto flex gap-1">
          {[4, 3, 2].map((b) => (
            <button
              key={b}
              onClick={() => setBits(b)}
              className={
                'rounded px-1.5 py-0.5 font-mono text-[11px] ' +
                (b === bits ? 'bg-slate-700 text-slate-100' : 'bg-slate-800/60 text-slate-400 hover:bg-slate-800')
              }
            >
              {b}-bit
            </button>
          ))}
        </span>
      </div>
      {/* Fixed rem height, stretched to the width: scaling with width made it 69px tall and
          unreadable on a phone. No text inside, so the stretch distorts nothing that matters. */}
      <svg
        viewBox={`0 0 ${W} 112`}
        preserveAspectRatio="none"
        className="mt-1 block h-[7.5rem] w-full"
        role="img"
        aria-label="weight histogram with each scheme's allowed values marked underneath"
      >
        {pic.counts.map((c, i) => {
          const h = (c / pic.peak) * 70
          return <rect key={i} x={8 + i * bw} y={74 - h} width={Math.max(0.5, bw - 0.4)} height={h} fill="#475569" />
        })}
        <line x1={8} x2={W - 8} y1={74.5} y2={74.5} stroke="#334155" vectorEffect="non-scaling-stroke" />
        {ticks(pic.u, 80, U)}
        {ticks(pic.nu, 97, NU)}
      </svg>
      <div className="flex gap-4 text-[11px]">
        <span style={{ color: U }}>▮ top row: evenly spaced values</span>
        <span style={{ color: NU }}>▮ bottom row: non-uniform values</span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
        {pic.n.toLocaleString()} weights, {levelCount(bits)} allowed values each way. The grey hump is how
        the weights are spread: most crowd near zero. The largest sits {pic.outlier.toFixed(1)} standard
        deviations out, and the <span style={{ color: U }}>even grid</span> has to stretch to reach it,
        leaving its values in empty space. The <span style={{ color: NU }}>non-uniform grid</span> crowds its
        values into the hump.
        {label === DEFAULT_MATRIX && ' (This matrix opens first because its outlier is the most extreme; pick another to compare.)'}
      </p>
    </div>
  )
}

export default function QuantizationDemo() {
  const [rows, setRows] = useState<Row[]>([])
  const [live, setLive] = useState(false) // false = the offline measurement is showing
  const [status, setStatus] = useState('loading the model…')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<SavedModel | null>(null)
  const savedRef = useRef<SavedModel | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch(import.meta.env.BASE_URL + 'sort-model.json')
        if (!res.ok) throw new Error('fetch failed')
        const s = (await res.json()) as SavedModel
        if (cancelled) return
        savedRef.current = s
        setSaved(s)
        setRows(measuredRows(s))
        setStatus('')
      } catch {
        if (!cancelled) setStatus('could not load the model (public/sort-model.json)')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function run() {
    const s = savedRef.current
    if (!s) return
    setBusy(true)
    setLive(true)
    setRows([])
    const held = sortHeldOut()
    const out: Row[] = []
    const measure = async (bits: number, scheme: Scheme): Promise<Cell> => {
      setStatus(`measuring ${bits}-bit ${scheme === 'uniform' ? 'uniform' : 'non-uniform'}…`)
      await new Promise((r) => setTimeout(r, 20)) // let the status/chart paint
      const tr = deserialize(s) // fresh independent copy each time
      const { effBits } = quantiseModel(tr.model, bits, scheme)
      return { acc: sortAccuracy(tr.model, tr.tok, held), eff: effBits, bytes: modelBytes(tr.model, bits, scheme) }
    }
    for (const bits of BITS) {
      const row: Row = { bits, u: await measure(bits, 'uniform') }
      out.push(row)
      setRows([...out])
      if (bits < 32) {
        row.nu = await measure(bits, 'nonuniform')
        setRows([...out])
      }
    }
    setStatus('')
    setBusy(false)
  }

  const fp32 = rows.find((r) => r.bits === 32)?.u.bytes ?? 0
  const series = [
    // x = step along the sweep (0 = 32-bit … 4 = 2-bit), evenly spaced: plotting against bits
    // gave 32→8 most of the width and crushed the 4→3→2 drop against the right edge
    { label: 'uniform', color: U, points: rows.map((r) => ({ x: BITS.indexOf(r.bits), y: r.u.acc })) },
    {
      label: 'non-uniform',
      color: NU,
      points: rows.flatMap((r) =>
        r.bits === 32 ? [{ x: 0, y: r.u.acc }] : r.nu ? [{ x: BITS.indexOf(r.bits), y: r.nu.acc }] : [],
      ),
    },
  ]
  const r4 = rows.find((r) => r.bits === 4)
  const pct = (e: number) => Math.round((e / 4) * 100)

  const bar = (acc: number, color: string) => (
    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800">
      <div className="h-full rounded" style={{ width: `${Math.max(2, acc)}%`, background: color, opacity: acc < 50 ? 0.45 : 0.85 }} />
    </div>
  )

  return (
    <div className={card}>
      <div className="mb-2 text-[12px] leading-relaxed text-slate-300">
        A model is a big pile of numbers. Each is normally stored in <b>32 bits</b>. <b>Quantisation</b>{' '}
        keeps fewer bits per number — so the model takes less memory and runs faster. The catch is
        precision: fewer bits means fewer allowed values, and every weight gets rounded to the nearest one.
        There are two ways to choose those values: space them{' '}
        <b style={{ color: U }}>evenly</b>, or put them{' '}
        <b style={{ color: NU }}>where the weights actually are</b>. Measured live on the sorting model (we
        round every weight, then re-test on unseen lists):
      </div>
      <button
        onClick={() => void run()}
        disabled={busy || !saved}
        className="rounded border border-violet-700 bg-violet-900/40 px-3 py-1 text-xs text-violet-200 hover:bg-violet-900/70 disabled:opacity-50"
      >
        {busy ? 'measuring…' : live ? 'Measure again' : '▶ Re-measure it live'}
      </button>
      {status ? (
        <span className="ml-2 text-[11px] text-slate-400">{status}</span>
      ) : (
        !live &&
        rows.length > 0 && (
          <span className="ml-2 text-[11px] text-slate-400">
            showing the measurement we made; press to repeat all of it in your browser (about 30 s)
          </span>
        )
      )}

      {rows.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 text-[12px]">
            {rows.map((r) => (
              <div key={r.bits}>
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-slate-300">{r.bits}-bit</span>
                  <span className="text-[11px] text-slate-400">
                    {r.bits === 32 ? (
                      <>full precision · <span style={{ color: U }}>{r.u.acc}%</span></>
                    ) : (
                      <>
                        <span style={{ color: U }}>{r.u.acc}%</span> ·{' '}
                        <span style={{ color: NU }}>{r.nu ? `${r.nu.acc}%` : '…'}</span> ·{' '}
                        {(fp32 / r.u.bytes).toFixed(1)}× smaller
                      </>
                    )}
                  </span>
                </div>
                <div className="mt-0.5 space-y-0.5">
                  {bar(r.u.acc, U)}
                  {r.bits < 32 && bar(r.nu?.acc ?? 0, NU)}
                </div>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 text-[11px] text-slate-400">
              held-out sort accuracy (%) · <span style={{ color: U }}>uniform</span> ·{' '}
              <span style={{ color: NU }}>non-uniform</span>
            </div>
            <LineChart series={series} width={280} height={170} />
            <p className="mt-1 text-[11px] text-slate-400">
              one step per row: 32 → 8 → 4 → 3 → 2 bits, left to right.
            </p>
          </div>
        </div>
      )}

      {r4?.nu && (
        <div className="mt-3 rounded border border-slate-800 bg-slate-950/40 p-2 text-[11px] leading-relaxed text-slate-300">
          <span className="font-semibold text-slate-200">Effective precision at 4 bits:</span> of the 4 bits
          paid for, the even grid makes{' '}
          <b style={{ color: U }}>
            {r4.u.eff.toFixed(1)} count ({pct(r4.u.eff)}%)
          </b>
          , the non-uniform grid{' '}
          <b style={{ color: NU }}>
            {r4.nu.eff.toFixed(1)} ({pct(r4.nu.eff)}%)
          </b>
          . That is the yardstick AWS used at re:Invent 2026, where it quoted 78% for uniform, 84% for
          non-uniform and 98% for Trainium4's trellis coding, which rounds up to 256 weights together
          instead of one at a time. Those are AWS's own figures for its own models. Ours are lower because we
          measure the weights as trained, outliers and all, while AWS first mixes its weights so they look
          bell-shaped. (Effective bits = ½·log₂(variance ÷ rounding error²), the best a perfect code could
          do on bell-shaped numbers.)
        </div>
      )}

      {saved && <GridPicture saved={saved} />}

      <div className="mt-3 rounded border border-violet-900/60 bg-violet-950/30 p-2 text-[11px] leading-relaxed text-slate-300">
        <span className="font-semibold text-violet-300">The pattern:</span> you can shrink a model{' '}
        <span className="text-slate-100">a lot</span> before it degrades, and <em>how</em> you round decides
        where it breaks. In this toy model <b>8-bit</b> is effectively lossless either way. With evenly spaced
        values, <b>3-bit</b> falls off a cliff ({q.uniform}% in our measurement); with the values placed where
        the weights are, the same 3 bits keep {q.nonuniform}%. It costs one small table of values per
        matrix, nothing else. Production results vary by model and task, so benchmark the workflows that
        matter. This is the third of the three levers above, and it has company elsewhere:{' '}
        <span className="text-slate-100">distillation</span>,{' '}
        <span className="text-slate-100">Mixture-of-Experts</span>, and{' '}
        <span className="text-slate-100">KV-caching</span>. It's why you can run a capable model on a laptop or
        phone: the same weights, stored in a quarter of the space.
      </div>
    </div>
  )
}
