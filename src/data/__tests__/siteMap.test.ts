import { describe, it, expect } from 'vitest'
import { SPINE, nextStop, fromMap, stopOf } from '../siteMap'
import { TABS, slug } from '../../lab/tabRoute'
import { sectionUrl } from '../../lib/sectionRoute'

describe('site map', () => {
  it('runs simplest first and ends at the lab', () => {
    expect(SPINE.map((s) => s.key)).toEqual(['explain', 'learn', 'harness', 'capstone', 'playground', 'lab'])
  })
  it('points Next along the line and stops at the end', () => {
    expect(nextStop('explain')?.key).toBe('learn')
    expect(nextStop('capstone')?.key).toBe('playground')
    expect(nextStop('lab')).toBeNull()
    expect(nextStop('teachers')).toBeNull()
  })
  it('every lab branch names a tab that exists', () => {
    const slugs = TABS.map(slug)
    for (const b of stopOf('lab').branches) {
      const tab = new URL(b.href, 'https://x/').searchParams.get('tab')
      expect(slugs).toContain(tab)
    }
  })
  it('tags map clicks, appending to an existing query', () => {
    expect(fromMap('./learn.html')).toBe('./learn.html?from=map')
    expect(fromMap('./lab.html?tab=what-fits')).toBe('./lab.html?tab=what-fits&from=map')
    expect(fromMap('https://github.com/x')).toBe('https://github.com/x')
  })
  it('the scroll-spy drops the map tag so a copied link is clean', () => {
    expect(sectionUrl('/explain', 'cost', '?from=map&prompt=hi')).toBe('/explain?prompt=hi&section=cost')
  })
})
