import { describe, it, expect } from 'vitest'
import { Model } from '../../engine/model'
import { DEFAULT_MODEL_CONFIG } from '../../engine/config'
import {
  quantiseMatrix,
  quantiseModel,
  modelBytes,
  levelCount,
  lloydMaxLevels,
  quantiseMatrixNonUniform,
  uniformLevels,
  effectiveBits,
  quantiseByPlan,
  modelBytesByPlan,
} from '../quantization'

// The accuracy-vs-bits curve on the real sort-model.json is validated offline (8-bit is
// ~lossless, 4-bit holds, 3-bit falls off a cliff). These tests lock the helper's maths.

describe('quantiseMatrix', () => {
  it('bits >= 32 is a no-op (full precision)', () => {
    const d = Float32Array.from([0.1, -0.37, 0.9, -0.02])
    const before = [...d]
    quantiseMatrix(d, 32)
    expect([...d]).toEqual(before)
  })

  it('stays within [−maxAbs, +maxAbs] and snaps to fewer distinct values as bits drop', () => {
    const orig = Array.from({ length: 200 }, (_, i) => Math.sin(i) * 0.5)
    const maxAbs = Math.max(...orig.map(Math.abs))
    const distinct = (bits: number) => {
      const d = Float32Array.from(orig)
      quantiseMatrix(d, bits)
      expect(Math.max(...[...d].map(Math.abs))).toBeLessThanOrEqual(maxAbs + 1e-6)
      return new Set([...d].map((x) => x.toFixed(6))).size
    }
    // int8 has many levels; 2-bit (ternary) has at most 3 → strictly fewer distinct values
    expect(distinct(2)).toBeLessThanOrEqual(3)
    expect(distinct(4)).toBeLessThan(distinct(8))
  })

  it('rounding error shrinks as precision rises', () => {
    const orig = Array.from({ length: 300 }, (_, i) => Math.cos(i * 0.7) * 0.4)
    const rms = (bits: number) => {
      const d = Float32Array.from(orig)
      quantiseMatrix(d, bits)
      let s = 0
      for (let i = 0; i < d.length; i++) s += (d[i] - orig[i]) ** 2
      return Math.sqrt(s / d.length)
    }
    expect(rms(8)).toBeLessThan(rms(4))
    expect(rms(4)).toBeLessThan(rms(2))
  })
})

describe('quantiseModel / modelBytes', () => {
  const cfg = { ...DEFAULT_MODEL_CONFIG, dModel: 16, nHeads: 2, nLayers: 2, contextLen: 16, dFF: 32, vocabSize: 20 }

  it('quantises only weight matrices (rows > 1), leaving LN/bias vectors (rows === 1) untouched', () => {
    const m = new Model(cfg, 1)
    const vecsBefore = m.params.filter((p) => p.rows === 1).map((p) => [...p.data])
    quantiseModel(m, 4)
    const vecsAfter = m.params.filter((p) => p.rows === 1).map((p) => [...p.data])
    expect(vecsAfter).toEqual(vecsBefore) // LN gains/biases + b1/b2 unchanged
    // at least one weight matrix actually changed
    const changedMatrix = new Model(cfg, 1).params.some((p, i) => {
      if (p.rows === 1) return false
      return p.data.some((x, j) => x !== m.params[i].data[j])
    })
    expect(changedMatrix).toBe(true)
  })

  it('modelBytes decreases monotonically as bits drop, and equals params×4 at fp32', () => {
    const m = new Model(cfg, 1)
    const totalWeights = m.params.reduce((n, p) => n + p.size, 0)
    expect(modelBytes(m, 32)).toBeCloseTo(totalWeights * 4)
    expect(modelBytes(m, 8)).toBeLessThan(modelBytes(m, 32))
    expect(modelBytes(m, 4)).toBeLessThan(modelBytes(m, 8))
    expect(modelBytes(m, 2)).toBeLessThan(modelBytes(m, 4))
  })
})

// A deterministic bell-shaped sample (Box-Muller on a fixed LCG), so the tests need no RNG.
function gaussian(n: number, sigma = 0.1): Float32Array {
  let s = 12345
  const u = () => ((s = (s * 1103515245 + 12345) % 2147483648) + 0.5) / 2147483648
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = sigma * Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())
  return out
}
const mse = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let e = 0
  for (let i = 0; i < a.length; i++) e += (a[i] - b[i]) ** 2
  return e / a.length
}

describe('non-uniform (Lloyd-Max) quantisation', () => {
  it('gets the same number of values as the uniform scheme — spacing is the only difference', () => {
    expect(levelCount(4)).toBe(15)
    expect(levelCount(2)).toBe(3)
    expect(uniformLevels(gaussian(500), 4)).toHaveLength(15)
    const d = gaussian(2000)
    quantiseMatrixNonUniform(d, 4)
    expect(new Set(d).size).toBeLessThanOrEqual(15)
  })

  it('recovers the textbook answer: 3 levels on N(0,1) are ≈ 0, ±1.224', () => {
    const lv = lloydMaxLevels(gaussian(50000, 1), 3)
    expect(lv[1]).toBeCloseTo(0, 1)
    expect(lv[2]).toBeCloseTo(1.224, 1)
    expect(lv[0]).toBeCloseTo(-1.224, 1)
  })

  it('beats uniform rounding on bell-shaped data at every bit width', () => {
    const orig = gaussian(4000)
    for (const bits of [2, 3, 4, 6]) {
      const u = Float32Array.from(orig)
      const nu = Float32Array.from(orig)
      quantiseMatrix(u, bits)
      quantiseMatrixNonUniform(nu, bits)
      expect(mse(orig, nu)).toBeLessThan(mse(orig, u))
    }
  })

  it('packs its values closer together near zero than out in the tails', () => {
    const lv = lloydMaxLevels(gaussian(20000), 15)
    const mid = lv[8] - lv[7]
    const tail = lv[14] - lv[13]
    expect(tail).toBeGreaterThan(mid)
  })
})

describe('effectiveBits', () => {
  it('is infinite when nothing was lost, and rises with precision', () => {
    const orig = gaussian(3000)
    expect(effectiveBits(orig, orig)).toBe(Infinity)
    const at = (bits: number) => {
      const d = Float32Array.from(orig)
      quantiseMatrixNonUniform(d, bits)
      return effectiveBits(orig, d)
    }
    expect(at(4)).toBeGreaterThan(at(2))
  })

  it('stays below the bits paid for on Gaussian data (the rate-distortion bound)', () => {
    const orig = gaussian(20000)
    for (const bits of [2, 3, 4]) {
      const d = Float32Array.from(orig)
      quantiseMatrixNonUniform(d, bits)
      expect(effectiveBits(orig, d)).toBeLessThan(bits)
    }
  })
})

describe('non-uniform at model level', () => {
  const cfg = { ...DEFAULT_MODEL_CONFIG, dModel: 16, nHeads: 2, nLayers: 2, contextLen: 16, dFF: 32, vocabSize: 20 }
  it('leaves LN/bias vectors untouched and reports effective bits', () => {
    const m = new Model(cfg, 1)
    const vecsBefore = m.params.filter((p) => p.rows === 1).map((p) => [...p.data])
    const r = quantiseModel(m, 4, 'nonuniform')
    expect(m.params.filter((p) => p.rows === 1).map((p) => [...p.data])).toEqual(vecsBefore)
    expect(r.effBits).toBeGreaterThan(0)
    expect(r.effBits).toBeLessThan(5)
  })
  it('charges the codebook to the non-uniform size', () => {
    const m = new Model(cfg, 1)
    expect(modelBytes(m, 4, 'nonuniform')).toBeGreaterThan(modelBytes(m, 4))
    expect(modelBytes(m, 32, 'nonuniform')).toBe(modelBytes(m, 32))
  })
})

describe('per-matrix bit plans (mixed precision)', () => {
  const cfg = { ...DEFAULT_MODEL_CONFIG, dModel: 16, nHeads: 2, nLayers: 2, contextLen: 16, dFF: 32, vocabSize: 20 }
  const snapshot = (m: Model) => m.params.map((p) => [...p.data])

  it('a plan that names one matrix changes that matrix and nothing else', () => {
    const m = new Model(cfg, 1)
    const before = snapshot(m)
    quantiseByPlan(m, (label) => (label === 'L1.W2' ? 3 : 32))
    m.params.forEach((p, i) => {
      const changed = p.data.some((x, j) => x !== before[i][j])
      expect(changed).toBe(p.label === 'L1.W2')
    })
  })

  it('the constant plan is exactly quantiseModel, both schemes', () => {
    for (const scheme of ['uniform', 'nonuniform'] as const) {
      const a = new Model(cfg, 1)
      const b = new Model(cfg, 1)
      const ra = quantiseModel(a, 3, scheme)
      const rb = quantiseByPlan(b, () => 3, scheme)
      expect(snapshot(a)).toEqual(snapshot(b))
      expect(ra.effBits).toBeCloseTo(rb.effBits, 10)
    }
  })

  it('a plan that quantises nothing reports full precision and full size', () => {
    const m = new Model(cfg, 1)
    expect(quantiseByPlan(m, () => 32).effBits).toBe(32)
    expect(modelBytesByPlan(m, () => 32)).toBe(modelBytes(m, 32))
  })

  it('size follows the plan: one matrix at 4 bits is between all-4 and none', () => {
    const m = new Model(cfg, 1)
    const one = modelBytesByPlan(m, (l) => (l === 'L0.W1' ? 4 : 32))
    expect(one).toBeLessThan(modelBytes(m, 32))
    expect(one).toBeGreaterThan(modelBytes(m, 4))
  })
})
