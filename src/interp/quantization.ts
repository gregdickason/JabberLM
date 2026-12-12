import { Model } from '../engine/model'

// Weight quantisation — the 4th "cheaper inference" lever (alongside distillation,
// Mixture-of-Experts, and KV-caching). A model's weights are stored as 32-bit floats;
// quantisation stores them with far fewer bits, shrinking the model (and the memory
// bandwidth that dominates inference) at some cost to accuracy.
//
// We simulate it honestly with **quantise → dequantise**: round each weight to one of
// 2^bits levels, then map it back to a float. The stored *value* is now one a low-bit
// model could hold, but the forward pass still runs in float — so we measure the exact
// accuracy hit of that rounding, with no engine change. The forward pass reads each
// Tensor's `.data` on every call, so mutating those arrays changes inference directly.

export type Scheme = 'uniform' | 'nonuniform'

/** How many distinct values a `bits`-bit matrix may hold. Shared by BOTH schemes. */
export const levelCount = (bits: number) => 2 * ((1 << (bits - 1)) - 1) + 1 // 4-bit → 15, 2-bit → 3

/**
 * Symmetric quantise→dequantise of one weight matrix to `bits` precision, in place.
 * Levels span [−maxAbs, +maxAbs] as a signed integer range (int8 → −127..127); each
 * value snaps to the nearest level. `bits >= 32` is a no-op (already full precision).
 */
export function quantiseMatrix(data: Float32Array, bits: number): void {
  if (bits >= 32) return
  const levels = (1 << (bits - 1)) - 1 // int8 → 127, int4 → 7, "2-bit" → 1 (ternary)
  if (levels < 1) return // 1-bit sign-only is out of scope; sweep uses bits >= 2
  let maxAbs = 0
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i])
    if (a > maxAbs) maxAbs = a
  }
  if (maxAbs === 0) return
  const scale = maxAbs / levels
  for (let i = 0; i < data.length; i++) {
    let q = Math.round(data[i] / scale)
    if (q > levels) q = levels
    else if (q < -levels) q = -levels
    data[i] = q * scale
  }
}

// A weight *matrix* has both dims > 1 (token/pos embeddings, Wq/Wk/Wv/Wo, W1/W2, gate,
// unembed). The LayerNorm gains/biases and MLP biases are all 1×d vectors (rows === 1) —
// tiny in count but high-impact, so real quantisation schemes keep them in full precision.
const isWeightMatrix = (rows: number) => rows > 1

// ─── Non-uniform quantisation ────────────────────────────────────────────────────────
//
// Uniform spacing spends as many of its values on the rare weights out in the tails as on
// the crowded middle. A NON-UNIFORM grid puts its values where the weights are: close
// together near zero, far apart in the tails. The best such grid for a given set of numbers
// (least squared rounding error) is found by Lloyd-Max — one-dimensional k-means: start
// somewhere, give every weight to its nearest value, move each value to the mean of the
// weights it was given, repeat.
//
// Fair comparison: it gets exactly the same NUMBER of values as the uniform scheme
// (`levelCount`), so the only thing that differs is where they sit. It does need to store
// those values (a codebook per matrix), which `modelBytes` charges for.

/**
 * The Lloyd-Max grid for `data`: `k` values, ascending, minimising squared rounding error.
 * Works on a sorted copy with prefix sums, so each iteration is O(k log n), not O(n·k).
 *
 * Two starts, keep the better. Lloyd's algorithm never increases the error, but it stops at
 * a LOCAL optimum, and the obvious start (evenly spaced quantiles) can be a poor one:
 * measured on 4,000 bell-shaped values at 6 bits it settles ~9% WORSE than plain uniform
 * rounding, however long it runs. Starting a second run from the uniform grid itself means
 * the result can never be worse than uniform.
 */
export function lloydMaxLevels(data: ArrayLike<number>, k: number, iters = 60): number[] {
  const n = data.length
  const xs = Float64Array.from(data as ArrayLike<number>).sort()
  const pre = new Float64Array(n + 1)
  const pre2 = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    pre[i + 1] = pre[i] + xs[i]
    pre2[i + 1] = pre2[i] + xs[i] * xs[i]
  }
  // first index whose value is >= t
  const lower = (t: number) => {
    let lo = 0
    let hi = n
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (xs[mid] < t) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const fromQuantiles = Array.from(
    { length: k },
    (_, j) => xs[Math.min(n - 1, Math.floor(((j + 0.5) / k) * n))],
  )
  const maxAbs = Math.max(Math.abs(xs[0]), Math.abs(xs[n - 1]))
  const fromUniform = Array.from({ length: k }, (_, j) =>
    k === 1 ? 0 : -maxAbs + (2 * maxAbs * j) / (k - 1),
  )
  const a = lloyd(fromQuantiles)
  const b = lloyd(fromUniform)
  return sse(a) <= sse(b) ? a : b

  function sse(lv: number[]): number {
    // squared error of snapping the sorted data to lv, via prefix sums of x and x²
    let e = 0
    let start = 0
    for (let j = 0; j < k; j++) {
      const end = j === k - 1 ? n : lower((lv[j] + lv[j + 1]) / 2)
      const cnt = end - start
      if (cnt > 0) e += pre2[end] - pre2[start] - 2 * lv[j] * (pre[end] - pre[start]) + cnt * lv[j] * lv[j]
      start = end
    }
    return e
  }

  function lloyd(init: number[]): number[] {
    let lv = init
    for (let it = 0; it < iters; it++) {
      const next = lv.slice()
      let moved = 0
      let start = 0
      for (let j = 0; j < k; j++) {
        const end = j === k - 1 ? n : lower((lv[j] + lv[j + 1]) / 2)
        if (end > start) next[j] = (pre[end] - pre[start]) / (end - start)
        moved = Math.max(moved, Math.abs(next[j] - lv[j]))
        start = end
      }
      lv = next.sort((p, q) => p - q)
      if (moved < 1e-9) break
    }
    return lv
  }
}

/** Snap every value to its nearest entry in an ascending codebook, in place. */
function snapTo(data: Float32Array, lv: number[]): void {
  for (let i = 0; i < data.length; i++) {
    const x = data[i]
    let lo = 0
    let hi = lv.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (lv[mid] <= x) lo = mid
      else hi = mid
    }
    data[i] = Math.abs(x - lv[lo]) <= Math.abs(x - lv[hi]) ? lv[lo] : lv[hi]
  }
}

/** Non-uniform (Lloyd-Max) quantise→dequantise of one matrix, in place. Returns the grid. */
export function quantiseMatrixNonUniform(data: Float32Array, bits: number): number[] {
  if (bits >= 32 || data.length === 0) return []
  const lv = lloydMaxLevels(data, levelCount(bits))
  snapTo(data, lv)
  return lv
}

/** The grid the uniform scheme would use for this matrix — for drawing, not for rounding. */
export function uniformLevels(data: ArrayLike<number>, bits: number): number[] {
  const half = (1 << (bits - 1)) - 1
  let maxAbs = 0
  for (let i = 0; i < data.length; i++) maxAbs = Math.max(maxAbs, Math.abs(data[i]))
  const step = maxAbs / half
  return Array.from({ length: 2 * half + 1 }, (_, j) => (j - half) * step)
}

// ─── Effective precision ─────────────────────────────────────────────────────────────
//
// AWS's re:Invent 2026 framing: of the bits you pay for, how many actually carry
// information? Rate-distortion theory gives the yardstick for bell-shaped data: a perfect
// R-bit code leaves mean squared error σ²·2^(−2R). Turn that round and the rounding error
// you actually got tells you the bits you actually got:
//
//     effective bits = ½ · log2(σ² / MSE)
//
// Caveat worth stating wherever this is shown: the yardstick assumes Gaussian weights, and
// AWS first mixes their weights to make them so. Ours are measured raw, as trained.

/** Effective bits of one quantised matrix against its original. */
export function effectiveBits(original: ArrayLike<number>, quantised: ArrayLike<number>): number {
  const n = original.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += original[i]
  mean /= n
  let v = 0
  let e = 0
  for (let i = 0; i < n; i++) {
    v += (original[i] - mean) ** 2
    e += (original[i] - quantised[i]) ** 2
  }
  if (e === 0) return Infinity
  return 0.5 * Math.log2(v / e)
}

/**
 * A per-matrix bit plan: how many bits each weight matrix gets, by its label (`L0.W1`,
 * `tokenEmbed`, …). 32 or more means "leave this one at full precision". Mixed precision —
 * different layers at different widths — is just a plan that isn't constant.
 */
export type BitPlan = (label: string) => number

/**
 * Quantise each weight matrix in place to the bits its plan gives it; LayerNorm gains/biases
 * and MLP biases always stay fp32. Returns the number of weights quantised and their
 * size-weighted effective bits (32 when the plan quantises nothing).
 * Operate on a throwaway copy (e.g. a fresh `deserialize`) — this mutates the model.
 */
export function quantiseByPlan(
  model: Model,
  plan: BitPlan,
  scheme: Scheme = 'uniform',
): { n: number; effBits: number } {
  let n = 0
  let eff = 0
  for (const p of model.params) {
    if (!isWeightMatrix(p.rows)) continue
    const bits = plan(p.label)
    if (bits >= 32) continue
    const before = Float32Array.from(p.data)
    if (scheme === 'uniform') quantiseMatrix(p.data, bits)
    else quantiseMatrixNonUniform(p.data, bits)
    eff += effectiveBits(before, p.data) * p.size
    n += p.size
  }
  return { n, effBits: n ? eff / n : 32 }
}

/**
 * Quantise every weight matrix of a model in place to `bits` precision; leaves the
 * LayerNorm gains/biases and MLP biases in fp32. Returns the number of weights quantised
 * and their size-weighted effective bits. (The constant plan.)
 * Operate on a throwaway copy (e.g. a fresh `deserialize`) — this mutates the model.
 */
export function quantiseModel(
  model: Model,
  bits: number,
  scheme: Scheme = 'uniform',
): { n: number; effBits: number } {
  if (bits >= 32) {
    let n = 0
    for (const p of model.params) if (isWeightMatrix(p.rows)) n += p.size
    return { n, effBits: 32 }
  }
  return quantiseByPlan(model, () => bits, scheme)
}

/**
 * Bytes to store the model's weights when the matrices use `bits` per value and the
 * small LN/bias vectors stay fp32 — the "size" side of the accuracy-vs-size trade-off.
 * The non-uniform scheme also pays for its codebook: `levelCount(bits)` fp32 values per matrix.
 */
export function modelBytes(model: Model, bits: number, scheme: Scheme = 'uniform'): number {
  return modelBytesByPlan(model, () => bits, scheme)
}

/** `modelBytes` for a per-matrix plan. */
export function modelBytesByPlan(model: Model, plan: BitPlan, scheme: Scheme = 'uniform'): number {
  let totalBits = 0
  for (const p of model.params) {
    if (!isWeightMatrix(p.rows)) {
      totalBits += p.size * 32
      continue
    }
    const bits = Math.min(32, plan(p.label))
    totalBits += p.size * bits + (scheme === 'nonuniform' && bits < 32 ? levelCount(bits) * 32 : 0)
  }
  return totalBits / 8
}
