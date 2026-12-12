import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { exchanges, readPreferences, type Preferences } from './markets.ts'
import { calendarThrough } from './sessions.ts'

type StorageBridge = Partial<Pick<EvenAppBridge, 'getLocalStorage' | 'setLocalStorage'>>
const KEY = 'prefs'

export async function loadPreferences(bridge?: StorageBridge): Promise<Preferences | undefined> {
  const value = typeof bridge?.getLocalStorage === 'function'
    ? await bridge.getLocalStorage(KEY)
    : window.localStorage.getItem(KEY)
  if (!value) return
  const prefs = readPreferences(JSON.parse(value))
  if (!prefs) throw new Error('Invalid preferences')
  return prefs
}

export async function savePreferences(prefs: Preferences, bridge?: StorageBridge): Promise<void> {
  const value = JSON.stringify(prefs)
  if (typeof bridge?.setLocalStorage === 'function') {
    if (!await bridge.setLocalStorage(KEY, value)) throw new Error('Bridge rejected the save')
    if (typeof bridge.getLocalStorage === 'function' && await bridge.getLocalStorage(KEY) !== value) {
      throw new Error('Saved preferences differ from the submitted preferences')
    }
  } else {
    window.localStorage.setItem(KEY, value)
    if (window.localStorage.getItem(KEY) !== value) throw new Error('Could not confirm saved preferences')
  }
}

export function mountSettings(commit: (prefs: Preferences) => Promise<void>) {
  const form = document.querySelector<HTMLFormElement>('#settings')!
  const fields = document.querySelector<HTMLFieldSetElement>('#preferences')!
  const markets = document.querySelector<HTMLElement>('#markets')!
  const calendars = document.querySelector<HTMLElement>('#calendars')!
  const status = document.querySelector<HTMLElement>('#status')!
  const time = document.querySelector<HTMLSelectElement>('#clock-format')!
  const table = document.querySelector<HTMLInputElement>('#table-view')!

  const checks = exchanges.map(exchange => {
    const label = document.createElement('label')
    const check = document.createElement('input')
    const name = document.createElement('span')
    check.type = 'checkbox'
    check.value = exchange.id
    name.textContent = exchange.name
    label.append(check, name)
    markets.append(label)

    const row = document.createElement('li')
    const date = document.createElement('time')
    date.dateTime = date.textContent = calendarThrough(exchange)
    row.append(exchange.id + ' · ', date)
    calendars.append(row)
    return check
  })

  function show(prefs: Preferences) {
    for (const check of checks) check.checked = prefs.selected.includes(check.value)
    time.value = prefs.hour12 ? '12' : '24'
    table.checked = prefs.tableView
  }

  form.oninput = () => { status.textContent = '' }
  form.onsubmit = async event => {
    event.preventDefault()
    if (fields.disabled) return
    fields.disabled = true
    status.textContent = 'Saving…'
    try {
      await commit({
        selected: checks.filter(check => check.checked).map(check => check.value),
        hour12: time.value === '12',
        tableView: table.checked,
      })
      status.textContent = 'Saved'
    } catch (error) {
      console.error('Could not save preferences', error)
      status.textContent = 'Could not save settings. Try again.'
    } finally {
      fields.disabled = false
    }
  }

  return {
    show,
    ready(message = '') {
      fields.disabled = false
      status.textContent = message
    },
  }
}
