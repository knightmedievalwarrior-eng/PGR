export type MappedField =
  | 'orderId'
  | 'sku'
  | 'productName'
  | 'quantity'
  | 'orderStatus'
  | 'productPrice'
  | 'commissionFee'
  | 'paymentFee'
  | 'serviceFee'
  | 'netPayout'

export type MapConfidence = 'high' | 'medium' | 'low' | 'none'

export interface FieldMapping {
  field: MappedField
  column: string | null
  confidence?: MapConfidence
  matchedKeyword?: string
}

export interface RawRow {
  [key: string]: unknown
}

export type DataCompleteness = 'complete' | 'incomplete'

export interface SourceRef {
  fileName: string
  sheetName: string
  rowNumber: number
}

export interface ParsedFile {
  headers: string[]
  rows: RawRow[]
  fileName: string
  detectedPlatform: string
  sheetName: string
  sheetNames: string[]
  scan: FileScan
}

export type ScanConfidence = 'high' | 'medium' | 'low'

export interface FileScan {
  sheetCount: number
  rowsPerSheet: Record<string, number>
  headerRowNumber: number
  headerConfidence: ScanConfidence
  emptySkippedRows: number
  dataRowCount: number
  duplicateColumns: string[]
  suspiciousColumns: Array<{ column: string; issues: string[] }>
  warnings: string[]
}

export interface CleanOrderRow {
  rowIndex: number
  orderId: string
  sku: string
  productName: string
  quantity: number
  orderStatus: string
  productPrice: number
  commissionFee: number
  paymentFee: number
  serviceFee: number
  sourceRef: SourceRef
  parseWarnings: string[]
}

export interface CleanIncomeRow {
  rowIndex: number
  orderId: string
  netPayout: number
  sourceRef: SourceRef
  parseWarnings: string[]
}

export type ReconcileStatus =
  | 'matched'
  | 'discrepancy'
  | 'pending'
  | 'cancelled'

export type DifferenceType =
  | 'matched'
  | 'missing_payout'
  | 'missing_order'
  | 'duplicate_order'
  | 'duplicate_payout'
  | 'fee_difference'
  | 'refund_or_return'
  | 'cancelled_with_payout'
  | 'pending_settlement'
  | 'invalid_source_row'
  | 'unknown_difference'

export type EvidenceConfidence = 'proven' | 'unproven'

export interface ReviewState {
  reviewed: boolean
  note: string
}

export interface ReconciledOrder {
  orderId: string
  status: ReconcileStatus
  differenceType: DifferenceType
  sku: string
  skus: string[]
  skuShares?: SkuLineShare[]
  productName: string
  quantity: number
  orderStatus: string
  productPrice: number
  commissionFee: number
  paymentFee: number
  serviceFee: number
  totalFees: number
  grossRevenue: number
  actualPayout: number | null
  expectedPayout: number
  discrepancy: number
  unitCost: number
  packingCost: number
  totalCost: number
  netProfit: number | null
  estimatedProfit: number | null
  dataCompleteness: DataCompleteness
  sourceRefs: SourceRef[]
  matchedIncomeRows: SourceRef[]
  unmatchedIncomeRows: SourceRef[]
  confidence: EvidenceConfidence
  evidence: EvidenceNote[]
  reviewState: ReviewState
}

export interface EvidenceNote {
  label: string
  detail: string
}

export interface Kpis {
  grossSales: number
  totalCommission: number
  totalPaymentFee: number
  totalServiceFee: number
  totalFees: number
  actualPayout: number
  realizedGrossSales: number
  totalCogs: number
  totalPacking: number
  netProfit: number
  netMargin: number
  pendingProfitEstimate: number
  discrepancyAmount: number
  pendingAmount: number
  matchedCount: number
  discrepancyCount: number
  pendingCount: number
  cancelledCount: number
  lossCount: number
  // Profit split by cost data completeness (missing cost must never count as realized profit)
  realizedProfitCompleteCost: number
  realizedProfitMissingCost: number
  missingCostOrderCount: number
  missingCostSkuCount: number
  reviewedCount: number
  duplicateOrderCount: number
  duplicatePayoutCount: number
  invalidRowCount: number
  unmatchedOrderCount: number
}

export interface SkuStats {
  sku: string
  unitsSold: number
  grossRevenue: number
  totalFees: number
  totalCost: number
  netProfit: number
  marginPct: number
  unitCost: number
  orderCount: number
  hasCost: boolean
}

export interface SkuLineShare {
  sku: string
  quantity: number
  price: number
}

export type SkuAllocation = 'none' | 'byPrice' | 'byQuantity'

export interface SkuStatsSummary {
  items: SkuStats[]
  excludedMultiSkuOrderCount: number
  allocation: SkuAllocation
}

export interface PeriodSnapshot {
  id: string
  name: string
  savedAt: string
  grossSales: number
  totalFees: number
  actualPayout: number
  totalCost: number
  netProfit: number
  netMargin: number
  pendingProfitEstimate?: number
  profitModelVersion?: number
  discrepancyAmount: number
  pendingAmount: number
  orderCount: number
  completeness?: DataCompleteness
}

export interface SkuCostEntry {
  cost: number
}

export interface SkuVault {
  costs: Record<string, SkuCostEntry>
  packingCost: number
}

export interface AppBackup {
  version: number
  exportedAt: string
  vault: SkuVault
  reviews: Record<string, ReviewState>
  history: PeriodSnapshot[]
}

export const FORMULA_VERSION = 'reconcile-v3'
