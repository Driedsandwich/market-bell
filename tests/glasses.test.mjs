import assert from 'node:assert/strict'
import test from 'node:test'
import { validateEvenHubPageContainer } from '@evenrealities/even_hub_sdk'
import { glassesPage, maxOffset } from '../src/glasses.ts'
import { defaultPreferences } from '../src/markets.ts'

const now = Date.parse('2026-12-14T15:00:00Z')
const glass = (layout, all = false, offset = 0) =>
  glassesPage(layout, defaultPreferences, { all, offset }, now, 'Asia/Tokyo')

test('A has a populated opening screen and all default markets', () => {
  const page = glass('A')
  assert.match(page.textObject[0].content, /^NEXT · /)
  assert.match(page.textObject.at(-1).content, /00:00 here · Mine 1–5 of 6 · Info only/)
  const rows = page.textObject.filter(text => text.containerName.startsWith('row'))
  assert.deepEqual(rows.map(text => text.content.split(' ')[0]), ['NYSE', 'LSE', 'XETRA', 'HKEX', 'ASX'])
})

test('C renders four columns and moves a bounded window through all markets', () => {
  const max = maxOffset(defaultPreferences, { all: true, offset: 0 })
  assert.equal(max, 7)
  const table = glass('C', true, max)
  assert.match(table.textObject[1].content, /KRX/)
  assert.match(table.textObject[2].content, /STATE/)
  assert.match(table.textObject[3].content, /NEXT EVENT/)
  assert.match(table.textObject[4].content, /MKT TIME/)
  assert.doesNotMatch(table.textObject[1].content, /JPX/)
})

test('A and C show long waits in the viewer’s local time on Saturday', () => {
  const saturday = Date.parse('2026-12-12T03:00:00Z')
  const prefs = { ...defaultPreferences, selected: ['NYSE'] }
  const view = { all: false, offset: 0 }
  const cards = glassesPage('A', prefs, view, saturday, 'Asia/Tokyo')
  assert.equal(cards.textObject[0].content, 'NEXT · NYSE opens Mon 23:30')
  assert.match(cards.textObject[1].content, /opens Mon 23:30$/)
  const table = glassesPage('C', prefs, view, saturday, 'Asia/Tokyo')
  assert.equal(table.textObject[3].content, 'NEXT EVENT\nopens Mon 23:30')
})

test('all layouts fit 576×288 and pass SDK validation with one event capture container', () => {
  for (const layout of ['A', 'C']) {
    const page = glass(layout, true)
    assert.equal(validateEvenHubPageContainer(page).valid, true)
    const containers = [...page.textObject, ...(page.listObject ?? [])]
    assert.equal(containers.length, page.containerTotalNum)
    assert.equal(containers.filter(item => item.isEventCapture === 1).length, 1)
    assert.ok(page.textObject.length <= 8)
    for (const item of containers) {
      assert.ok(item.xPosition >= 0 && item.xPosition + item.width <= 576)
      assert.ok(item.yPosition >= 0 && item.yPosition + item.height <= 288)
    }
  }
})
