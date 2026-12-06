// Uniform vs non-uniform (Lloyd-Max) quantisation on the shipped sort model: held-out sort
// accuracy, size, and "effective bits" (½·log2(σ²/MSE), the rate-distortion yardstick AWS's
// re:Invent 2026 "effective precision" figures are built on). The numbers in the
// quantisation demo's copy and in MEASURED.quantisation come from this script.
//   node node_modules/vitest/node_modules/vite-node/vite-node.mjs scripts/measure-quantisation.ts
import { readFileSync } from 'node:fs'
import { deserialize, type SavedModel } from '../src/engine/persist'
import { sortAccuracy } from '../src/interp/ablation'
import { sortHeldOut } from '../src/data/tasks'
import { quantiseModel, modelBytes, type Scheme } from '../src/interp/quantization'

const file = process.argv[2] ?? 'public/sort-model.json'
const saved = JSON.parse(readFileSync(file, 'utf8')) as SavedModel
const held = sortHeldOut()
console.log(`${file} · ${held.length} held-out lists`)
console.log('bits  scheme      acc%   effBits  eff%    KB')
for (const bits of [32, 8, 6, 5, 4, 3, 2]) {
  for (const scheme of ['uniform', 'nonuniform'] as Scheme[]) {
    if (bits === 32 && scheme === 'nonuniform') continue
    const t0 = Date.now()
    const tr = deserialize(saved)
    const { effBits } = quantiseModel(tr.model, bits, scheme)
    const acc = sortAccuracy(tr.model, tr.tok, held)
    const kb = modelBytes(tr.model, bits, scheme) / 1024
    const pct = bits < 32 ? ((effBits / bits) * 100).toFixed(0) + '%' : '—'
    console.log(
      `${String(bits).padStart(4)}  ${scheme.padEnd(10)}  ${String(acc).padStart(4)}   ${bits < 32 ? effBits.toFixed(2).padStart(6) : '     —'}  ${pct.padStart(4)}  ${kb.toFixed(1).padStart(6)}   (${Date.now() - t0}ms)`,
    )
  }
}
