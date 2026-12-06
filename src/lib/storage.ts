import type { PeriodSnapshot, SkuCostEntry, SkuVault } from './types'

const VAULT_KEY = 'profitguard_sku_vault_v1'
const HISTORY_KEY = 'profitguard_period_history_v1'
const REVIEWED_KEY = 'profitguard_reviewed_orders_v1'

function safeGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function safeSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or unavailable — non-fatal
  }
}

export function loadVault(): SkuVault {
  const v = safeGet<SkuVault>(VAULT_KEY)
  if (v && typeof v.packingCost === 'number' && typeof v.costs === 'object') return v
  return { costs: {}, packingCost: 0 }
}

export function saveVault(vault: SkuVault): void {
  safeSet(VAULT_KEY, vault)
}

export function setSkuCost(sku: string, entry: SkuCostEntry): SkuVault {
  const vault = loadVault()
  vault.costs[sku] = entry
  saveVault(vault)
  return vault
}

export function loadHistory(): PeriodSnapshot[] {
  return safeGet<PeriodSnapshot[]>(HISTORY_KEY) ?? []
}

export function saveHistory(list: PeriodSnapshot[]): void {
  safeSet(HISTORY_KEY, list)
}

export function loadReviewed(): string[] {
  return safeGet<string[]>(REVIEWED_KEY) ?? []
}

export function saveReviewed(ids: string[]): void {
  safeSet(REVIEWED_KEY, ids)
}
