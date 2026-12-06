// One shared top nav for every page (except the embed frame). The six learning stops come
// from `src/data/siteMap.ts` in the order of the landing page's line, so the nav, the map and
// "Next →" can never disagree; the references (teachers, series, glossary, guide, GitHub) sit
// under "More", off the path, and are never anyone's "Next".

import { SPINE, REFERENCES, nextStop, type SpineKey, type RefKey } from '../data/siteMap'

export type NavKey = 'map' | SpineKey | RefKey

/**
 * `current` highlights the active page; `children` holds page-specific controls
 * (rendered between the brand and the right-aligned nav) — e.g. the playground's
 * Config/Guide buttons and model badge, or a page's descriptive subtitle.
 */
export default function SiteNav({ current, children }: { current: NavKey; children?: React.ReactNode }) {
  const next = nextStop(current)
  const link = 'rounded px-1.5 py-1 sm:py-0.5 text-slate-300 hover:bg-slate-800 hover:text-sky-200'
  const here =
    'rounded bg-slate-800 px-1.5 py-1 sm:py-0.5 font-semibold text-sky-200 ring-1 ring-slate-600'
  const refHere = REFERENCES.some((r) => r.key === current)
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 bg-slate-900/60 px-4 py-2 font-mono">
      <a href="./" className="text-base font-bold text-sky-300 hover:text-sky-200" title="The map of the site">
        JabberLM
      </a>
      {children}
      <nav aria-label="Primary" className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs sm:ml-auto">
        {current === 'map' ? (
          <span aria-current="page" className={here}>
            Map
          </span>
        ) : (
          <a href="./" className={link}>
            ← Map
          </a>
        )}
        {SPINE.map((s) =>
          s.key === current ? (
            <span key={s.key} aria-current="page" className={here}>
              {s.nav}
            </span>
          ) : (
            <a key={s.key} href={s.href} className={link}>
              {s.nav}
            </a>
          ),
        )}
        <details className="relative">
          <summary
            className={
              (refHere ? here : link) + ' cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden'
            }
          >
            More ▾
          </summary>
          <ul className="absolute right-0 z-30 mt-1 w-56 rounded border border-slate-700 bg-slate-900 p-1 shadow-xl">
            {REFERENCES.map((r) => (
              <li key={r.key}>
                <a
                  href={r.href}
                  aria-current={r.key === current ? 'page' : undefined}
                  {...(r.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className={
                    'block rounded px-2 py-1 hover:bg-slate-800 hover:text-sky-200 ' +
                    (r.key === current ? 'text-sky-200' : 'text-slate-300')
                  }
                >
                  {r.label}
                  {r.external ? ' ↗' : ''}
                </a>
              </li>
            ))}
          </ul>
        </details>
        {next && (
          <a
            href={next.href}
            className="rounded border border-sky-800 bg-sky-950/40 px-1.5 py-1 text-sky-300 hover:bg-sky-900/50 sm:py-0.5"
            title="The next stop along the line"
          >
            Next: {next.nav} · {next.minutes} →
          </a>
        )}
      </nav>
    </header>
  )
}
