# Is it worth quantising different layers differently?

A question from a reader of the "Making models smaller" post (December 2026). I tested it on two
of JabberLM's models. The short answer is **yes, but only one simple version paid off reliably:
keep the two embedding matrices at 8 bits.** Cleverer per-layer schemes were hit and miss.

Everything below can be re-run, and the raw output of every run is in this folder.

## The setup

Two small transformers, both 3 layers with 20 weight matrices:

- **The sort model** (87,456 parameters): does one thing, sorts lists of three numbers. 99%
  right on 145 lists it has never seen, at full precision (32 bits).
- **The three-skill model** (90,336 parameters): writes poems, sorts, and attempts algebra.
  89% right on its own 145 unseen sort lists.

Each matrix belongs to one of these groups:

| group | matrices | share of weights |
|---|---|---|
| Attention (query, key, value, output), per layer | 4 per layer | ~11% per layer |
| MLP (in, out), per layer | 2 per layer | ~21% per layer |
| Token embedding | 1 | 1% (sort) / 4% (three-skill) |
| Position embedding | 1 | 3% |

In both models the **token embedding is also the output layer** (weight tying), so rounding it
damages both what the model reads and what it writes.

Two ways of rounding, as in the post: **evenly spaced** values (uniform) and values **placed
where the weights are** (non-uniform, fitted per matrix). Both get the same number of values at a
given bit width. LayerNorm and bias vectors always stay at 32 bits.

Score: exact-match sort accuracy on the 145 unseen lists. One list is 0.69 percentage points, so
differences of a point or two are noise. The models are deterministic, so there is no run-to-run
randomness.

## Finding 1: the parts break very differently

Round **one group** to 3 bits, evenly spaced, and leave everything else at full precision:

| group rounded alone to 3 bits (uniform) | sort model | three-skill model |
|---|---|---|
| none (baseline) | 99% | 89% |
| layer 1 attention | 85% | 44% |
| layer 1 MLP | 94% | 56% |
| layer 2 attention | 99% | 79% |
| layer 2 MLP | 99% | 68% |
| layer 3 attention | 98% | 82% |
| layer 3 MLP | 54% | 37% |
| token embedding (+ output) | 89% | 32% |
| position embedding | 77% | 8% |

Two different causes show up when the same thing is done at 2 bits with both schemes:

- **Outliers, which non-uniform spacing fixes.** The sort model's layer 3 MLP output matrix has
  one weight 14 standard deviations out. Rounded alone to 2 bits it falls to 14% evenly spaced and
  stays at 99% non-uniform.
- **Position in the network, which spacing does not fix.** The embeddings and the first layer stay
  fragile either way. The position embedding alone at 2 bits non-uniform: 33% (sort), 9%
  (three-skill). The later layers barely notice 2 bits.

## Finding 2: sparing one part does not rescue a broken model

Round everything to 3 bits evenly spaced (the sort model collapses to 3%, the three-skill model
to 0%), then keep one group at full precision. The best rescue on the sort model was 23%
(sparing layer 3's MLP). On the three-skill model nothing helped: every option stayed at 0%.
The damage is spread through the model, not concentrated in one place.

## Finding 3: at the same size, one simple mix wins in both models

The fair test of mixed precision is the same total size as spending the bits evenly. At an
average of 4 bits:

| | sort, uniform | sort, non-uniform | three-skill, uniform | three-skill, non-uniform |
|---|---|---|---|---|
| even (every matrix 4 bits) | 91% | 92% | 20% | 74% |
| **embeddings 8 bits, rest 4** | **99%** (+3% size) | 98% (+7%) | **71%** (+6%) | 76% (+10%) |
| capped greedy by measured fragility* | 86% | 99% | 16% | 51% |
| shaped by depth, by hand† | 47% | 99% | 12% | 52% |
| random allocations (3 seeds) | 0–13% | 85–95% | 0% | 6–28% |

\* Fragility measured in finding 1 on the same 145 lists it is then scored on, so it flatters
itself. † Embeddings 8, first layer 5, the rest 3.

What that says:

- **Keeping the two embedding matrices at 8 bits is the one mix that held up in both models.**
  They are only 4 to 7% of the weights. With evenly spaced rounding it lifts the sort model from
  91% to 99% and the three-skill model from 20% to 71%, for 3 to 6% more size.
- **With non-uniform spacing that gain mostly disappears** (92 to 98, 74 to 76), because good
  spacing has already fixed most of what was going wrong.
- **Cleverer allocations were inconsistent.** The same hand-made depth plan scored 99% on the sort
  model and 52% on the three-skill model. Where the fragile parts are is model-specific.
- **Done carelessly, mixed precision is worse than even bits.** Random allocations at the same
  size scored as low as 0%: pushing any fragile matrix down to 3 or 2 bits to pay for 8 bits
  elsewhere costs more than it buys.
- **At a 3-bit average, evenly spaced, nothing rescued either model** (best: 11% and 1%).

## Honest limits

- Two tiny models, one task, 145 test lists each.
- "Embeddings at 8" is not exactly budget-matched (+3 to 10% size). Bits per matrix are whole
  numbers, so there is no even allocation at exactly that size to compare against.
- Real deployments use tricks these experiments do not: per-block scales, calibration data,
  rotating weights to remove outliers before rounding. Those would likely shrink every gap here.
- One allocator in an earlier draft (round-robin) turned out to reproduce the even plan exactly
  and was dropped as a duplicate. The script's comments say so.

## Reproduce it

```bash
# ~10 minutes per model, single-threaded; writes JSON of every run
OUT=sort.json      node node_modules/vitest/node_modules/vite-node/vite-node.mjs scripts/measure-layer-quant.ts sort
OUT=multitask.json node node_modules/vitest/node_modules/vite-node/vite-node.mjs scripts/measure-layer-quant.ts multitask
```

- Script: [`scripts/measure-layer-quant.ts`](../../scripts/measure-layer-quant.ts)
- Quantiser: [`src/interp/quantization.ts`](../../src/interp/quantization.ts), including
  `quantiseByPlan`, which gives each matrix its own bit width. Its tests are in
  `src/interp/__tests__/quantization.test.ts`.
- Raw output: [`sort-model-results.txt`](sort-model-results.txt) and
  [`three-skill-model-results.txt`](three-skill-model-results.txt), with every run as JSON beside
  them.
