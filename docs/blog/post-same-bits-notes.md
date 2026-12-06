# Notes: "Same bits, different spacing" (dispatch, drafted 5 Dec 2026)

## What was built for it

- **`src/interp/quantization.ts`**: `lloydMaxLevels` / `quantiseMatrixNonUniform` (1-D k-means per
  matrix, two starts so it never loses to uniform), `effectiveBits`, `quantiseModel(…, scheme)`,
  and the codebook charged in `modelBytes`. Tests are in `src/interp/__tests__/quantization.test.ts`.
  They include the textbook 3-level Gaussian answer (0, ±1.224) as an anchor.
- **`explain.html?section=quantisation`**: the quantisation demo now sweeps both schemes, draws a
  histogram of one real matrix with both grids, and computes effective precision live. It is also
  the `quantisation` embed.
- **Measurement script:** `scripts/measure-quantisation.ts`. Its figures are recorded in
  `MEASURED.quantisation`.
- **Images:**
  - `img/same-bits/cover-1920x1080.png` (article cover)
  - `img/same-bits/linkedin/1-4.png` (1200×1200 cards)
  - `img/same-bits/site/*.png` (real screenshots of the demo after a full run, 2×)
  - The cards are rendered from `linkedin/cards-source.html`, served by the Vite dev server so it
    loads the shipped weights and imports the site's own code: the histogram, the grids and every
    JabberLM figure are computed, not typed. Only AWS's three figures are constants, and they are
    labelled as AWS's.

## Every number, and where it came from

| claim | value | source |
|---|---|---|
| ~87,000 parameters | 87,456 | `BUNDLES.sort.params` |
| 99% at full precision | 99%, n = 145 | `scripts/measure-quantisation.ts` (see check 4) |
| 145 unseen lists | 145 | `sortHeldOut()` |
| 8-bit: no change either way | 99 / 99 | `MEASURED.quantisation` |
| 4-bit: 91% / 92% | | same |
| 3-bit: 3% / 85% | | same |
| 4-bit effective: 50% / 75% | 2.01 / 2.99 bits | same |
| one weight 14 standard deviations out | 14.1σ (L2.W2) | computed in the demo and the cards |
| 1 of 7 values where 99% of the weights are; fitted grid 5 | values within ±3σ; 99% of weights within ±3σ | computed in `cards-source.html` |
| half a kilobyte on a 37 KB model | 37.0 → 37.5 KB at 3 bits | `modelBytes`, measure script |
| 8-bit tables add 20 KB to a 90 KB model | 89.5 → 109.4 KB | same |
| about 0.7 of a point per list | 1/145 | arithmetic |
| "most 4-bit formats give about three bits" | paraphrase | Amazon Science, Ron Diamant, 3 Dec 2026 |
| 78% / 84% / 98% effective precision | AWS's figures | same |
| up to 256 weights together, 1-6 bits, in hardware | | same |
| KV cache 3.5x, "practically no impact" | AWS's figure | same (links arXiv 2612.02036, not read) |
| ships second half of next year | "second half of next year" | same; the year is inferred as 2027 |
| two multiplications and a 64-byte table | | arXiv 2611.22019 abstract (Balın, 17 Nov 2026) |
| earlier trellis codes: big table or restrictive hash | | same |
| round cloud vs square grid | AWS's own illustration | Amazon Science post |

Sources:
- https://www.amazon.science/blog/aws-trainium4-delivers-the-full-value-of-4-bit-ai-with-almost-nothing-wasted
- https://arxiv.org/abs/2611.22019

## Things to check

1. **[YOUR STORY]** is optional. A measurement that looked precise but used the wrong scale would fit
   the ruler image. Delete the placeholder if you don't use it.
2. **AWS's two definitions.** The article defines effective precision as the share of the 4 bits
   carrying useful information. Its subtitle says 98% "of the theoretical precision limit". The post
   uses the first. Card 3 says AWS's formula isn't published.
3. **"I haven't seen independent benchmarks yet."** That was true when this was drafted. Re-check
   before posting.
4. **99% vs 97%.** `MEASURED.sortOnly` says 97% for the same model; this sweep's full-precision row
   measures 99% by `sortAccuracy`. They are probably different measurement paths or an older
   figure. The post uses 99% because it is the baseline the sweep compares against. Worth
   reconciling `MEASURED.sortOnly` separately.
5. **"16 or 32 bits"** is general background (fp16/bf16 at scale, fp32 here), not sourced.
6. **Disclosure.** If you work with AWS, or sell anything in inference or hardware, add a line.
7. **The trellis paper is single-author on arXiv** and thanks the team for integrating it into
   Trainium4. The post calls it "AWS's version (paper by …)". If you want to be stricter, say "the
   paper behind it".

## First comment

> Run both sweeps: https://jabberlm.com/explain?section=quantisation
> Switch the histogram to 3-bit and pick a different matrix to see when the effect shrinks.
> AWS's write-up: https://www.amazon.science/blog/aws-trainium4-delivers-the-full-value-of-4-bit-ai-with-almost-nothing-wasted
