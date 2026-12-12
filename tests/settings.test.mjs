import assert from 'node:assert/strict'
import test from 'node:test'
import { backgroundState } from '../src/background.ts'
import { loadPreferences, savePreferences } from '../src/settings.ts'

const prefs = { selected: ['SSE'], hour12: true, tableView: true }

test('preferences round-trip through the bridge with Table view on and off', async () => {
  const values = new Map()
  const bridge = {
    async setLocalStorage(key, value) { values.set(key, value); return true },
    async getLocalStorage(key) { return values.get(key) },
  }
  await savePreferences(prefs, bridge)
  assert.equal(values.get('prefs'), JSON.stringify(prefs))
  assert.deepEqual(await loadPreferences(bridge), prefs)
  const disabled = { ...prefs, tableView: false }
  await savePreferences(disabled, bridge)
  assert.equal(values.get('prefs'), JSON.stringify(disabled))
  assert.deepEqual(await loadPreferences(bridge), disabled)
})

test('older stored preferences default Table view to off', async () => {
  const legacy = { selected: prefs.selected, hour12: prefs.hour12 }
  const bridge = { async getLocalStorage() { return JSON.stringify(legacy) } }
  assert.deepEqual(await loadPreferences(bridge), { ...legacy, tableView: false })
})

test('a rejected save or mismatched readback fails even when browser storage would be available', async () => {
  await assert.rejects(savePreferences(prefs, { async setLocalStorage() { return false } }), /rejected/)
  await assert.rejects(savePreferences(prefs, {
    async setLocalStorage() { return true },
    async getLocalStorage() { return '' },
  }), /differ/)
})

test('WebView hooks round-trip view and preferences with the prefs key', () => {
  const host = {}
  const { setBackgroundState, onBackgroundRestore } = backgroundState(host)
  const snapshot = { ...prefs, all: true, offset: 3 }
  let restored
  setBackgroundState('prefs', () => snapshot)
  onBackgroundRestore('prefs', saved => { restored = saved })
  const json = host.__getStateSnapshot()
  host.__restoreState(json)
  assert.deepEqual(JSON.parse(json), { prefs: snapshot })
  assert.deepEqual(restored, snapshot)
})
