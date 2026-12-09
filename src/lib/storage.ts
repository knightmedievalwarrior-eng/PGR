import type { AppBackup, PeriodSnapshot, ReviewState, SkuCostEntry, SkuVault } from './types'

const VAULT_KEY = 'profitguard_sku_vault_v1'
const HISTORY_KEY = 'profitguard_period_history_v1'
const REVIEWED_KEY = 'profitguard_review_orders_v2'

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

// Persistent review state + notes, keyed by order id
export function loadReviews(): Record<string, ReviewState> {
  return safeGet<Record<string, ReviewState>>(REVIEWED_KEY) ?? {}
}

export function saveReviews(map: Record<string, ReviewState>): void {
  safeSet(REVIEWED_KEY, map)
}

export function buildBackup(vault: SkuVault, reviews: Record<string, ReviewState>): AppBackup {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    vault,
    reviews,
    history: loadHistory(),
  }
}

export function applyBackup(raw: string, vault: SkuVault): { vault: SkuVault; reviews: Record<string, ReviewState> } | null {
  try {
    const parsed = JSON.parse(raw) as Partial<AppBackup> & { costs?: unknown }
    const costs = (parsed.vault?.costs ?? parsed.costs) as Record<string, SkuCostEntry> | undefined
    if (!costs || typeof costs !== 'object') return null
    const nextVault: SkuVault = {
      packingCost: Number(parsed.vault?.packingCost ?? vault.packingCost) || 0,
      costs: {},
    }
    for (const [k, v] of Object.entries(costs)) {
      const n = Number(typeof v === 'object' && v !== null ? (v as { cost?: number }).cost : v)
      if (Number.isFinite(n) && k) nextVault.costs[k] = { cost: n }
    }
    const reviews = (parsed.reviews ?? {}) as Record<string, ReviewState>
    if (parsed.history) safeSet(HISTORY_KEY, parsed.history)
    saveVault(nextVault)
    saveReviews(reviews)
    return { vault: nextVault, reviews }
  } catch {
    return null
  }
}

export function clearAllLocalData(): void {
  try {
    localStorage.removeItem(VAULT_KEY)
    localStorage.removeItem(HISTORY_KEY)
    localStorage.removeItem(REVIEWED_KEY)
    localStorage.removeItem('profitguard_sku_vault_v1')
    localStorage.removeItem('profitguard_period_history_v1')
    localStorage.removeItem('profitguard_reviewed_orders_v1')
  } catch {
    // ignore
  }
}

export function estimateStorageBytes(): number {
  try {
    let total = 0
    for (const key of [VAULT_KEY, HISTORY_KEY, REVIEWED_KEY]) {
      total += (localStorage.getItem(key) ?? '').length * 2
    }
    return total
  } catch {
    return 0
  }
}
