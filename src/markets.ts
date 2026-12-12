import data from './data/exchanges.json' with { type: 'json' }
import { hasSessions, type Exchange } from './sessions.ts'

export const exchanges = (data.exchanges as Exchange[]).filter(hasSessions)
export const marketLabels: Record<string, string> = { EURONEXT_PARIS: 'Paris', NSE_INDIA: 'NSE India' }
const defaultIds = ['NYSE', 'LSE', 'XETRA', 'HKEX', 'ASX', 'JPX']
export type Preferences = { selected: string[]; hour12: boolean; tableView: boolean }
export const defaultPreferences: Preferences = {
  selected: defaultIds.filter(id => exchanges.some(exchange => exchange.id === id)),
  hour12: false,
  tableView: false,
}

export function readPreferences(value: unknown): Preferences | undefined {
  if (!value || typeof value !== 'object' || !('selected' in value) || !('hour12' in value)) return
  if (!Array.isArray(value.selected) || !value.selected.every(id => typeof id === 'string')) return
  if (typeof value.hour12 !== 'boolean') return
  return {
    selected: [...new Set(value.selected.filter(id => exchanges.some(exchange => exchange.id === id)))],
    hour12: value.hour12,
    tableView: 'tableView' in value && value.tableView === true,
  }
}
