import { card } from './ui'

// What "fewer bits" does to one number, before the demo below does it to a whole model.
// Two 8-bit values (0–255) cut to 4 bits (0–15) by dropping their last four bits — then
// read back, so the cost is visible as a number you lost. Everything is computed from the
// input, so the example can be changed without the arithmetic drifting from the picture.
//
// The footnote matters: dropping bits always rounds DOWN (truncation). Real quantisers round
// to the NEAREST allowed value, which is what `quantiseMatrix` does (Math.round) and roughly
// halves the worst-case error. The diagram shows the simple version and then says so.

const EXAMPLES = [60, 200]
const bin8 = (n: number) => n.toString(2).padStart(8, '0')

function Row({ n }: { n: number }) {
  const b = bin8(n)
  const kept = b.slice(0, 4)
  const dropped = b.slice(4)
  const q = n >> 4 // dropping the last 4 bits
  const exact = (n / 256) * 16
  const back = q * 16
  const near = Math.min(15, Math.round(exact))
  return (
    <div className="rounded border border-slate-800 bg-slate-950/40 p-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[13px]">
        <span className="text-slate-100">{n}</span>
        <span className="text-slate-500">→ 8 bits</span>
        <span>
          <span className="text-sky-300">{kept}</span>
          <span className="text-rose-400/80 line-through decoration-2">{dropped}</span>
        </span>
        <span className="text-slate-500">→ keep 4 bits</span>
        <span className="text-sky-300">{kept}</span>
        <span className="text-slate-500">=</span>
        <span className="text-slate-100">{q}</span>
        <span className="text-slate-500">→ read back as</span>
        <span className="text-amber-300">
          {q} × 16 = {back}
        </span>
      </div>
      <div className="mt-1 text-[12px] text-slate-400">
        {n} ÷ 256 × 16 = <span className="text-slate-200">{exact}</span>; dropping bits throws away the
        fraction, so it becomes {q}.{' '}
        <span className="text-amber-200/90">
          {n} comes back as {back}: off by {n - back}.
        </span>
        {Math.abs(n - near * 16) < n - back && (
          <>
            {' '}
            Rounding to the nearest value instead gives {near}, which comes back as {near * 16} (off by{' '}
            {Math.abs(n - near * 16)}).
          </>
        )}
      </div>
    </div>
  )
}

export default function RoundingDiagram() {
  return (
    <div className={card}>
      <div className="mb-2 text-[12px] leading-relaxed text-slate-300">
        What rounding to fewer bits does to a single number. An 8-bit number can be any of 256 values (0
        to 255); a 4-bit number only 16 (0 to 15). The simplest way to go from 8 bits to 4 is to drop the
        last four bits:
      </div>
      <div className="space-y-2">
        {EXAMPLES.map((n) => (
          <Row key={n} n={n} />
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        Each of the 16 values now stands for a band of 16 originals, and everything in a band comes back
        the same. Dropping bits always rounds down; real quantisers round to the nearest value, which is
        what the model below does. A model's weights are decimals like 0.013 rather than whole numbers,
        but the idea is the same: a few allowed values, and every weight snapped to one of them.
      </p>
    </div>
  )
}
