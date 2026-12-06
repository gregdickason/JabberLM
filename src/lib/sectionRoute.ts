// Section deep-linking for the long scrolling pages (explain / learn / harness / capstone).
//
// Same reasoning as the lab's tabRoute, for the same reason: Cloudflare Web Analytics builds
// the URL it reports from `pathname + search` and patches `history.pushState`, so
// `?section=cost` is a countable pageview while `#cost` is invisible to it. A blog post's
// "Try it →" therefore links to `?section=`, and every `#hash` link already in the wild
// keeps working.
//
// Pure (strings in, strings out) so it tests under vitest's node environment — no DOM.

/** `?section=` wins; a legacy `#hash` still resolves. '' when neither is present. */
export const sectionFromUrl = (search: string, hash: string): string =>
  (new URLSearchParams(search).get('section') || hash.replace(/^#/, '') || '').toLowerCase()

/**
 * Absolute path (a relative URL resolves to the bare origin in the beacon, collapsing every
 * section into one entry), preserving any prefill params so `?prompt=…&section=…` survives.
 */
export const sectionUrl = (pathname: string, id: string, search = '') => {
  const q = new URLSearchParams(search)
  // `from=map` tags the ARRIVAL for analytics; it must not ride along into a link the reader
  // copies from the address bar, or every share would count as a landing-page click.
  q.delete('from')
  q.set('section', id)
  return `${pathname}?${q.toString()}`
}

/** True when the id is one this page actually renders (guards a typo'd deep link). */
export const knownSection = (ids: readonly string[], id: string) => ids.includes(id)

/**
 * Where a page should land, decided ONCE from the URL the reader arrived with.
 *
 * The scroll-spy rewrites the URL as sections scroll past. Reading the *current* URL when the
 * model finishes loading therefore re-lands on whatever the spy wrote, not on what the reader
 * asked for — which is how a bare `explain.html` used to jump past its own introduction to
 * `?section=prediction` (section 1 was partly visible on load, the spy wrote it, the model
 * loaded, the "deep link" re-ran). Capture the arrival, land on that, and nothing else.
 */
export const arrivalTarget = (
  search: string,
  hash: string,
  ids: readonly string[],
  resolve: (id: string) => string = (id) => id,
): string => {
  const raw = sectionFromUrl(search, hash)
  if (!raw) return ''
  const id = resolve(raw)
  return knownSection(ids, id) ? id : ''
}

/**
 * Should the scroll-spy record a section in the URL? Not while the page is at the very top:
 * a reader who has not scrolled is reading the introduction, not section 1, and writing
 * `?section=<first>` there both mislabels the page and (before `arrivalTarget`) caused the jump.
 */
export const spyMayWrite = (scrollY: number): boolean => scrollY > 0
