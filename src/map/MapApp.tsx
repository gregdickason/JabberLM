import SiteNav from '../components/SiteNav'
import { SPINE, REFERENCES, fromMap, type Stop } from '../data/siteMap'

// The front door: one line down the page, simplest stop at the top, each a little deeper
// than the last. Stops alternate sides on a wide screen (a zig-zag down one line) and
// collapse to a single line on the left on a phone. Each stop is a whole thing on its own,
// so a visitor can stop anywhere and have got something; its branches lead sideways into
// the deeper parts of that page.
//
// No demo above the line, deliberately: a live widget there pushed stop 1 below the fold on a
// laptop, which is the old "dashboard first" problem in miniature. Stop 1's strawberry branch
// is one click away.
//
// It replaces the old root, which was the training dashboard with a once-only welcome popup
// over it. See docs/ENTRY-FLOW-plan.md for why.

const TONES = [
  { ring: 'border-emerald-700/70', dot: 'bg-emerald-400', num: 'text-emerald-300', title: 'text-emerald-200' },
  { ring: 'border-sky-700/70', dot: 'bg-sky-400', num: 'text-sky-300', title: 'text-sky-200' },
  { ring: 'border-amber-700/70', dot: 'bg-amber-400', num: 'text-amber-300', title: 'text-amber-200' },
  { ring: 'border-fuchsia-700/70', dot: 'bg-fuchsia-400', num: 'text-fuchsia-300', title: 'text-fuchsia-200' },
  { ring: 'border-violet-700/70', dot: 'bg-violet-400', num: 'text-violet-300', title: 'text-violet-200' },
  { ring: 'border-slate-600', dot: 'bg-slate-300', num: 'text-slate-300', title: 'text-slate-100' },
]

function StopCard({ stop, i }: { stop: Stop; i: number }) {
  const t = TONES[i % TONES.length]
  const right = i % 2 === 1
  return (
    <li className={'relative pb-8 pl-10 md:grid md:grid-cols-2 md:gap-14 md:pb-10 md:pl-0' + (i > 0 ? ' md:-mt-32' : '')}>
      {/* the dot on the line, and a short tick across to the card on a wide screen */}
      <span
        aria-hidden
        className={'absolute left-4 top-6 h-3.5 w-3.5 -translate-x-1/2 rounded-full ring-4 ring-[#0b0f17] md:left-1/2 ' + t.dot}
      />
      <span
        aria-hidden
        className={
          'absolute top-[1.85rem] hidden h-px w-7 bg-slate-700 md:block ' + (right ? 'left-1/2' : 'right-1/2')
        }
      />
      <div
        className={
          'rounded-lg border bg-slate-900/70 p-4 md:row-start-1 ' + t.ring + (right ? ' md:col-start-2' : ' md:col-start-1')
        }
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className={'font-mono text-[11px] font-semibold ' + t.num}>{i + 1}</span>
          <span className="text-[11px] text-slate-400">{stop.minutes}</span>
        </div>
        <h2 className="mt-0.5 text-lg font-bold leading-snug">
          <a href={fromMap(stop.href)} className={t.title + ' hover:underline'}>
            {stop.title} →
          </a>
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-300">{stop.promise}</p>
        <p className="mt-1.5 text-[12px] text-slate-400">For {stop.forWho}.</p>
        <ul className="mt-3 space-y-1 border-t border-slate-800 pt-2">
          {stop.branches.map((b) => (
            <li key={b.href}>
              <a href={fromMap(b.href)} className="text-[12px] text-slate-300 hover:text-sky-200 hover:underline">
                <span className="text-slate-500">↳ </span>
                {b.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}

export default function MapApp() {
  return (
    <div className="min-h-screen font-sans text-sm text-slate-200">
      <SiteNav current="map" />

      <div className="mx-auto max-w-4xl px-4 pb-16 pt-10">
        <header className="mx-auto max-w-2xl text-center">
          <h1 className="text-2xl font-bold text-slate-100 sm:text-3xl">A real AI model you can see inside</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-300">
            Everything on this site runs on a small but real language model, right here in your browser.
            Start at the top. Each stop down the line goes a little deeper, and you can stop wherever you
            have what you came for.
          </p>
        </header>

        <div className="relative mt-10">
          {/* the line */}
          <div aria-hidden className="absolute bottom-8 left-4 top-2 w-px bg-slate-700 md:left-1/2" />
          <ol className="relative">
            {SPINE.map((s, i) => (
              <StopCard key={s.key} stop={s} i={i} />
            ))}
          </ol>
        </div>

        <footer className="mt-6 border-t border-slate-800 pt-5 text-center">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Off the line</div>
          <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1">
            {REFERENCES.map((r) => (
              <li key={r.key}>
                <a
                  href={fromMap(r.href)}
                  {...(r.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className="text-[13px] text-sky-400 hover:underline"
                >
                  {r.label}
                  {r.external ? ' ↗' : ''}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12px] text-slate-500">
            Free, no account, nothing uploaded. Built by{' '}
            <a
              href="https://www.linkedin.com/in/greg-dickason-633920/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-400 hover:underline"
            >
              Greg Dickason
            </a>
            .
          </p>
        </footer>
      </div>
    </div>
  )
}
