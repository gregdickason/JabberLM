import { describe, it, expect } from 'vitest'
import { arrivalTarget, spyMayWrite } from '../sectionRoute'

const IDS = ['prediction', 'randomness', 'cost'] as const

describe('arrivalTarget', () => {
  it('a bare URL lands nowhere (stays at the top of the page)', () => {
    expect(arrivalTarget('', '', IDS)).toBe('')
  })
  it('lands a ?section= deep link', () => {
    expect(arrivalTarget('?section=cost', '', IDS)).toBe('cost')
  })
  it('lands a legacy #hash, resolved through aliases', () => {
    expect(arrivalTarget('', '#old-cost-slug', IDS, (id) => (id === 'old-cost-slug' ? 'cost' : id))).toBe('cost')
  })
  it('ignores an unknown section rather than scrolling somewhere odd', () => {
    expect(arrivalTarget('?section=nope', '', IDS)).toBe('')
  })
  it('keeps prefill params out of the decision', () => {
    expect(arrivalTarget('?prompt=hello&section=randomness', '', IDS)).toBe('randomness')
  })
})

describe('spyMayWrite', () => {
  it('never records a section while the reader is at the very top', () => {
    expect(spyMayWrite(0)).toBe(false)
  })
  it('records once the reader has scrolled', () => {
    expect(spyMayWrite(1)).toBe(true)
  })
})
