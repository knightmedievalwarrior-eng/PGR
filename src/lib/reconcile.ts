import type {
  CleanIncomeRow,
  CleanOrderRow,
  Kpis,
  ReconciledOrder,
  SkuStats,
  SkuStatsSummary,
} from './types'
import { isCancelledStatus } from './mapper'

export function reconcile(
  orders: CleanOrderRow[],
  incomes: CleanIncomeRow[],
  costs: Record<string, number>,
  packingCost: number,
  hasIncomeFile: boolean,
): ReconciledOrder[] {
  const payoutByOrder = new Map<string, number>()
  for (const inc of incomes) {
    payoutByOrder.set(inc.orderId, (payoutByOrder.get(inc.orderId) ?? 0) + inc.netPayout)
  }

  // Group line items by Order ID so order-level payout is never double-counted
  const grouped = new Map<string, CleanOrderRow[]>()
  for (const o of orders) {
    const arr = grouped.get(o.orderId)
    if (arr) arr.push(o)
    else grouped.set(o.orderId, [o])
  }

  const results: ReconciledOrder[] = []

  for (const [orderId, items] of grouped) {
    const qty = items.reduce((s, i) => s + i.quantity, 0)
    const productPrice = items.reduce((s, i) => s + i.productPrice, 0)
    const commissionFee = items.reduce((s, i) => s + i.commissionFee, 0)
    const paymentFee = items.reduce((s, i) => s + i.paymentFee, 0)
    const serviceFee = items.reduce((s, i) => s + i.serviceFee, 0)
    const totalFees = commissionFee + paymentFee + serviceFee
    const statusText = items[0]?.orderStatus ?? ''
    const skus = [...new Set(items.map((item) => item.sku))]
    const sku = skus.length === 1 ? skus[0] : `หลาย SKU: ${skus.join(', ')}`
    const productName =
      items.length === 1
        ? items[0].productName
        : `${items[0].productName} (+${items.length - 1} รายการ)`

    const cancelled = isCancelledStatus(statusText)
    const inIncomeFile = payoutByOrder.has(orderId)
    const actualPayout = inIncomeFile ? payoutByOrder.get(orderId)! : null
    const expectedPayout = productPrice - totalFees

    let status: ReconciledOrder['status']
    if (cancelled) {
      status = 'cancelled'
    } else if (!hasIncomeFile) {
      status = 'pending'
    } else if (inIncomeFile) {
      const diff = (actualPayout ?? 0) - expectedPayout
      status = Math.abs(diff) < 0.01 ? 'matched' : 'discrepancy'
    } else {
      status = 'pending'
    }

    const unitCost = items.reduce((s, i) => s + (costs[i.sku] ?? 0) * i.quantity, 0)
    const orderPacking = cancelled ? 0 : packingCost
    const totalCost = unitCost + orderPacking

    // A profit is realized only after a payout row exists; pending/cancelled-without-settlement stays unknown.
    const netProfit = status === 'pending' || actualPayout === null
      ? null
      : cancelled
        ? -totalFees - unitCost + actualPayout
        : actualPayout - unitCost - orderPacking
    const estimatedProfit = status === 'pending' && !cancelled
      ? expectedPayout - unitCost - orderPacking
      : null

    results.push({
      orderId,
      status,
      sku,
      skus,
      productName,
      quantity: qty,
      productPrice,
      commissionFee,
      paymentFee,
      serviceFee,
      totalFees,
      grossRevenue: cancelled ? 0 : productPrice,
      actualPayout,
      expectedPayout,
      discrepancy: status === 'discrepancy' ? (actualPayout ?? 0) - expectedPayout : 0,
      unitCost,
      packingCost: orderPacking,
      totalCost,
      netProfit,
      estimatedProfit,
      reviewed: false,
    })
  }

  return results
}

export function computeKpis(orders: ReconciledOrder[]): Kpis {
  const active = orders.filter((o) => o.status !== 'cancelled')
  const cancelled = orders.filter((o) => o.status === 'cancelled')
  const settledActive = active.filter((o) => o.status !== 'pending' && o.netProfit !== null)
  const grossSales = active.reduce((s, o) => s + o.productPrice, 0)
  const realizedGrossSales = settledActive.reduce((s, o) => s + o.productPrice, 0)
  const totalCommission = orders.reduce((s, o) => s + o.commissionFee, 0)
  const totalPaymentFee = orders.reduce((s, o) => s + o.paymentFee, 0)
  const totalServiceFee = orders.reduce((s, o) => s + o.serviceFee, 0)
  const actualPayout = orders.reduce((s, o) => s + (o.actualPayout ?? 0), 0)
  const totalCogs = orders.reduce((s, o) => s + o.unitCost, 0)
  const totalPacking = orders.reduce((s, o) => s + o.packingCost, 0)
  const netProfit = orders
    .filter((o) => o.netProfit !== null)
    .reduce((s, o) => s + (o.netProfit ?? 0), 0)
  const pendingProfitEstimate = orders
    .filter((o) => o.status === 'pending')
    .reduce((s, o) => s + (o.estimatedProfit ?? 0), 0)

  const discrepancyAmount = orders
    .filter((o) => o.status === 'discrepancy')
    .reduce((s, o) => s + Math.min(0, o.discrepancy), 0)
  const pendingAmount = orders
    .filter((o) => o.status === 'pending')
    .reduce((s, o) => s + o.expectedPayout, 0)

  return {
    grossSales,
    totalCommission,
    totalPaymentFee,
    totalServiceFee,
    totalFees: totalCommission + totalPaymentFee + totalServiceFee,
    actualPayout,
    realizedGrossSales,
    totalCogs,
    totalPacking,
    netProfit,
    netMargin: realizedGrossSales > 0 ? (netProfit / realizedGrossSales) * 100 : 0,
    pendingProfitEstimate,
    discrepancyAmount,
    pendingAmount,
    matchedCount: orders.filter((o) => o.status === 'matched').length,
    discrepancyCount: orders.filter((o) => o.status === 'discrepancy').length,
    pendingCount: orders.filter((o) => o.status === 'pending').length,
    cancelledCount: cancelled.length,
    lossCount: settledActive.filter((o) => (o.netProfit ?? 0) < 0).length,
  }
}

export function skuStats(
  orders: ReconciledOrder[],
  costs: Record<string, number>,
): SkuStatsSummary {
  const map = new Map<string, SkuStats>()
  let excludedMultiSkuOrderCount = 0
  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'pending' || o.netProfit === null) continue
    if (o.skus.length !== 1) {
      excludedMultiSkuOrderCount++
      continue
    }
    const key = o.skus[0]
    let s = map.get(key)
    if (!s) {
      s = {
        sku: key,
        unitsSold: 0,
        grossRevenue: 0,
        totalFees: 0,
        totalCost: 0,
        netProfit: 0,
        marginPct: 0,
        unitCost: costs[key] ?? 0,
        orderCount: 0,
      }
      map.set(key, s)
    }
    s.unitsSold += o.quantity
    s.grossRevenue += o.productPrice
    s.totalFees += o.totalFees
    s.totalCost += o.totalCost
    s.netProfit += o.netProfit
    s.orderCount += 1
  }
  const list = Array.from(map.values())
  for (const s of list) {
    s.marginPct = s.grossRevenue > 0 ? (s.netProfit / s.grossRevenue) * 100 : 0
  }
  return {
    items: list.sort((a, b) => b.netProfit - a.netProfit),
    excludedMultiSkuOrderCount,
  }
}

export function formatBaht(n: number): string {
  return n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
