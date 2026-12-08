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

export interface FieldMapping {
  field: MappedField
  column: string | null
}

export interface RawRow {
  [key: string]: unknown
}

export interface ParsedFile {
  headers: string[]
  rows: RawRow[]
  fileName: string
  detectedPlatform: string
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
}

export interface CleanIncomeRow {
  rowIndex: number
  orderId: string
  netPayout: number
}

export type ReconcileStatus =
  | 'matched'
  | 'discrepancy'
  | 'pending'
  | 'cancelled'

export interface ReconciledOrder {
  orderId: string
  status: ReconcileStatus
  sku: string
  skus: string[]
  productName: string
  quantity: number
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
  reviewed: boolean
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
}

export interface SkuStatsSummary {
  items: SkuStats[]
  excludedMultiSkuOrderCount: number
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
}

export interface SkuCostEntry {
  cost: number
}

export interface SkuVault {
  costs: Record<string, SkuCostEntry>
  packingCost: number
}
