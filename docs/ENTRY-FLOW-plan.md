# Proposal: one line down the page — rethinking how people enter JabberLM

**Status: phases 1–3 built 4 December 2026** (branch `entry-flow`); phase 4 waits on `?from=map` data, as
§8 says. One change from the plan: §5's inline token demo above the line was tried and dropped —
on a laptop it pushed stop 1 below the fold (question 3 below, answered). Written 4 December 2026. Written to be evaluated by
someone who has not seen the site. Section 9 lists the questions we most want challenged.

---

## 1. Context for the reviewer

JabberLM (jabberlm.com) is a free, browser-only teaching site built around a tiny transformer
language model (~90K parameters) that runs and trains in the visitor's browser. Every number on
screen comes from a real model. It is also the companion site to a blog series that will become a
book.

It has grown to ten pages:

| Page | Nav label today | What it actually is |
|---|---|---|
| `/` (index) | Playground | Live training + inference dashboard: config sidebar, loss charts, inspector tabs |
| `explain.html` | New to AI | No-maths overview of generative AI: prediction, randomness, context, hallucination, tokens, embeddings, RAG, cost, "what to ask" |
| `learn.html` | How it works | One example walked through a real transformer, then how it learns |
| `harness.html` | Tools & agents | Tool calls, agent loop, prompt injection, a reasoning loop |
| `lab.html` | Lab | 19 interpretability / fine-tuning / scaling / limits experiments in 5 groups |
| `capstone.html` | Capstone | Play tic-tac-toe against an agent, look inside it, then a warehouse agent, a policy gate, and a business classifier |
| `teachers.html` | For teachers | Session plans, embed reference, per-demo lessons |
| `glossary.html` | Glossary | One definition per term |
| `series.html` | Series | Blog post reading order |
| `embed.html` | (not in nav) | Single demos for other people's sites |

## 2. What a first-time visitor sees today (observed on the live site)

1. **The root URL is the Playground**: a dense, monospace training dashboard (dataset textarea,
   d_model/heads/layers fields, loss chart, "Rebuild", "JSON Save"). A welcome modal sits on top on
   first visit and offers three routes. Dismiss it, or come back a second time, and the dashboard
   is the site.
2. **The nav is nine equal-weight links** plus GitHub plus a "Next: … →" button, all in 12px
   monospace. Nothing says which one is for *me*. Four of the labels are our internal names
   ("Playground", "Lab", "Capstone", "Series") rather than what the visitor gets.
3. **"New to AI" does not land at the top of its page.** Measured: opening `explain.html` with no
   anchor rewrites the URL to `explain?section=prediction` and leaves the page scrolled 504px down,
   past the introduction and the "On this page" contents. Cause, in `src/lib/useSectionRoute.ts`:
   the scroll-spy (`IntersectionObserver` → `history.replaceState`) writes `?section=prediction`
   because section 1 is partly visible on load; when the model finishes loading, the deep-link
   effect re-runs on the `ready` change, reads the URL the spy just wrote, and treats it as a deep
   link. The same hook drives learn, harness and capstone, so they very likely do the same (only
   explain was measured).
4. **Time estimates disagree.** The modal says "New to AI ~10 min"; the nav's Next button says
   20 min for the same page.
5. **The recommended order puts the training dashboard third** (explain → learn → playground →
   harness → lab → capstone), between the conceptual pages and the agent pages, which is where a
   non-technical reader is most likely to leave.

## 3. Who actually visits

Roughly in order of volume (from where links are posted: LinkedIn, the blog, talks):

| Visitor | Arrives from | Wants | Time they'll give it |
|---|---|---|---|
| **A. Curious professional** — manager, lawyer, analyst, journalist | LinkedIn post, a colleague | "What is this thing I use at work, and where does it go wrong?" | 5–20 min |
| **B. Builder / PM** | blog post on agents, harnesses, policy | How agents, tools and guardrails work; what to ask vendors | 15–30 min |
| **C. Technical learner** — developer, student | blog Part I/II, GitHub | The actual mechanism: attention, training, inside the weights | 30 min to hours |
| **D. Presenter / teacher** | a talk, word of mouth | A demo to show and a plan to run | reference |
| **E. Blog reader with a "Try it →" link** | a specific post | One specific demo, then maybe more | 2–5 min, then decides |

E is already served well by deep links and should not be broken. A, B and C are the people the
entry point is failing: the site's front door is built for C-after-an-hour.

## 4. Where we are being too clever, or too proud of what we built

Said plainly, because this is the part worth a second opinion.

1. **The front door is our proudest artifact, not the visitor's best first step.** Training a
   transformer in a browser tab is the technically impressive part. It is the least useful first
   screen for A and B, and even C needs the "How it works" page before the dashboard means anything.
2. **Labels name our structure, not the visitor's need.** "Capstone" is a course-design term.
   "Lab" and "Playground" say nothing about what is inside. "Harness" is jargon on first contact.
3. **Page openings lead with rigour before payoff.** The harness hero's third paragraph is the
   fixed-compute-per-pass argument. The learn hero explains parameters vs activations before
   anything moves. The explain hero offers "how the 89% was measured". The honesty is the site's
   strength and should stay, but it belongs one click below the first demo, not above it.
4. **The capstone is four destinations wearing one name.** A game, an interpretability inspector,
   a warehouse agent with live RL training, a policy gate, a commercial classifier argument, and a
   "whole book in one page" recap. Each is good. Together they are a 20–30 minute page with no
   single promise.
5. **The lab is a shelf of 19 tabs.** Correct for C after the learn page. Wrong as a nav peer of
   "New to AI".
6. **Everything is equally prominent.** Nine links at one weight is a menu, not a path. The welcome
   modal is the only place a path is drawn, and it is shown once.
7. **Research references and measurement provenance in user-facing copy** (named papers in heroes,
   seed-variance caveats, 4dp figures) signal "this is careful" to C and "this is not for me" to A.

## 5. The proposal: a landing page that is a single line

Replace the root with a **map page**: one vertical line down the page, stops alternating left and
right (zig-zag), simplest at the top. Each stop is a card with:

- a plain-language title (what you get, not what we call it),
- one sentence promise,
- an honest time,
- "for you if …" (one line, names the visitor),
- **2–4 small branch links** leading off the card sideways into the deeper parts of that stop
  (the "tree").

Going down the line = going deeper. A visitor can stop at any stop and have got something whole.

### The spine

```
                     JabberLM — a real AI model you can see inside, in your browser
                     [ one live 20-second demo inline: type a word, see it split into tokens ]
                                            │
  ① Quick genAI overview ────────────────── ●     5–20 min · for anyone who uses AI at work
     branches: Why it makes things up · Tokens (strawberry) · RAG · Cost & what to ask vendors
                                            │
                                            ● ──────── ② What a transformer is
                                            │          15 min · for the curious, no code needed
                                            │          branches: Step-through of one prediction ·
                                            │          Watch it learn (grokking) · Glossary
                                            │
  ③ Tools, agents and guardrails ────────── ●     12 min · for anyone building with AI
     branches: Agent loop · Prompt injection · Reasoning loop (adder) · Policy gate
                                            │
                                            ● ──────── ④ Play an AI agent, then look inside it
                                            │          10 min · tic-tac-toe
                                            │          branches: Weak vs well-trained · Inside its head ·
                                            │          Warehouse agent · AI in a business process
                                            │
  ⑤ Train your own model ───────────────── ●     10 min+ · for the hands-on
     branches: Guided tour · Sorting / poems / equations datasets
                                            │
                                            ● ──────── ⑥ Research lab
                                                       explore · for the technical
                                                       branches: the 5 groups (Observe, Intervene,
                                                       Adapt, Scale & serve, Limits)

  ─────────────────────────────────────────────────────────────────────────────
  Off the line (footer row): For teachers & presenters · Read the series · Glossary · GitHub
```

On a phone the zig-zag collapses to a single line on the left with cards to the right.

### Why this order

- ①→② is concept before mechanism; the existing pages already assume it.
- **Agents (③, ④) move above the training dashboard (⑤).** For A and B, agents are the payoff and
  the reason they came; training your own model is a hobbyist activity. C loses nothing — the
  dashboard is one stop further down and still linked from ②'s grokking branch.
- ④ is the most universal hook on the site (anyone can play tic-tac-toe). It is fourth because it
  only teaches if you know the model was never told the rules, which ①–③ set up. **This is the
  call we are least sure of** (see §9).
- ⑥ last: it is the shelf for people who have walked the line.

### Renames

| Today | Proposed | Why |
|---|---|---|
| New to AI | **Quick genAI overview** | Says what it is; "New to AI" excludes people who use AI daily but want the overview |
| How it works | **What a transformer is** | Names the thing; pairs with ① |
| Tools & agents | **Tools, agents & guardrails** | The page now covers injection and the policy gate |
| Capstone | **Play an AI agent** | The promise, not the course term |
| Playground | **Train your own** | The verb the visitor does |
| Lab | **Research lab** | Signals depth, sets expectation |
| Series | **Read the series** | Fine as-is, moved off the spine |

## 6. Page-level changes that go with it

1. **Fix the landing bug (§2.3)** in `useSectionRoute`: capture the arrival URL once at mount,
   before the scroll-spy can write to it, and land only that; do not let the spy run until after
   the first landing attempt (or until the user scrolls). Add a test: a bare URL arrival never
   scrolls. Check learn, harness and capstone after the fix.
2. **Each page opens with its first demo inside the first screen.** Hero = one sentence + the
   demo. Provenance ("how the 89% was measured"), the fixed-compute argument, parameters vs
   activations: move below the first demo or into a collapsed "how we know" block. Keep every word.
3. **Nav: the six spine stops in spine order, plus "Map"** (back to the landing) and an overflow
   for Teachers / Series / Glossary / GitHub. "Next →" follows the spine. One source for time
   estimates (`MINUTES`), used by the nav, the map and anywhere else (removes the 10-vs-20 clash).
4. **Retire the welcome modal.** The map page does its job permanently, not once.
5. **Capstone: split it, in a second phase.** Keep tic-tac-toe + "look inside" as ④. The
   policy-gate section moves to ③ (it is a guardrail, and the harness injection demo already uses
   the same gate). Warehouse and the classifier become ④'s branches, either as anchors on the same
   page or a separate "AI in a business process" page — decide after watching where people stop.
6. **Lab: open on a short "start here" tab** that says what each group is for and which tab to try
   first, instead of opening cold on the hardest tab (neurons/superposition).

## 7. Constraints — what must not break

- **Every published link keeps working**: `?section=`, legacy `#hash` and heading-slug aliases,
  `lab.html?tab=`, `teachers.html?lesson=`, all `embed.html?demo=` URLs (embeds are on other
  people's sites).
- **The playground moves off `/`** to `playground.html`. The blog's existing `/?tour=1` and
  `/?dataset=…` links must forward there (the new index detects those params and redirects).
  Returning visitors who used `/` as the playground land on the map, one click away.
- **Analytics**: Cloudflare counts `pathname + search`. The map's links should be real hrefs so
  branch clicks show as pageviews on the destination; consider a `?from=map` param to measure which
  stop people pick (cheap, no cookies).
- Teachers, Glossary and Series stay out of the learning path (as today).
- `embed.html` is untouched.
- No change to the engine, models or measured figures.

## 8. Phasing

1. **Now, small:** fix the landing bug; reconcile time estimates; rename nav labels.
2. **The map:** new `index.html` landing, playground to `playground.html` with redirects, nav
   reordered to the spine, modal retired.
3. **Openings:** first-demo-first rewrite of the heroes of ①–④, provenance moved below.
4. **Restructure:** policy gate to ③, capstone trimmed, lab "start here" tab. Use a few weeks of
   `?from=map` data first.

## 9. Questions for the reviewer

1. Is the **spine order** right? In particular: should "Play an AI agent" (④) come *first* as the
   hook, since it needs no reading, and the overview follow? Or does the game only land once the
   reader knows the model was never told the rules?
2. Is **one line with branches** better than **three doors** ("I use AI" / "I build with AI" /
   "I want the mechanism") for this audience mix? The line implies a single path; the doors imply
   personas. We chose the line because people misjudge which persona they are, but we are not sure.
3. Should the root **lead with a live demo** (token split) above the line, or would that recreate
   the "dashboard first" problem in miniature?
4. Is moving the playground off `/` worth the redirect risk and the loss for returning users?
5. Which of the "too clever" items in §4 would you **not** change — where is the rigour or the
   density actually what makes the site worth visiting?
6. What are we missing about these visitors? Anything on the site a curious professional would
   need that is not on this line at all?
7. Are the proposed labels clearer to someone outside the field, or have we swapped our jargon for
   different jargon ("genAI", "transformer", "guardrails")?
