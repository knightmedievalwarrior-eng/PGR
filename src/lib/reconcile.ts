import type {
  CleanIncomeRow,
  CleanOrderRow,
  Kpis,
  ReconciledOrder,
  SkuStats,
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
    const sku = items.length === 1 ? items[0].sku : `${items[0].sku} +${items.length - 1}`
    const productName =
      items.length === 1
        ? items[0].productName
        : `${items[0].productName} (+${items.length - 1} รายการ)`

    const cancelled = isCancelledStatus(statusText)
    const inIncomeFile = payoutByOrder.has(orderId)
    const actualPayout = payoutByOrder.get(orderId) ?? 0
    const expectedPayout = productPrice - totalFees

    let status: ReconciledOrder['status']
    if (cancelled) {
      status = 'cancelled'
    } else if (!hasIncomeFile) {
      status = 'pending'
    } else if (inIncomeFile) {
      const diff = actualPayout - expectedPayout
      status = Math.abs(diff) < 0.01 ? 'matched' : 'discrepancy'
    } else {
      status = 'pending'
    }

    const unitCost = items.reduce((s, i) => s + (costs[i.sku] ?? 0) * i.quantity, 0)
    const orderPacking = cancelled ? 0 : packingCost
    const totalCost = unitCost + orderPacking

    // Cancelled orders: revenue returned, merchant eats fees + goods cost (if not recovered)
    const netProfit = cancelled
      ? -totalFees - unitCost + actualPayout
      : actualPayout - unitCost - orderPacking

    results.push({
      orderId,
      status,
      sku,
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
      discrepancy: status === 'discrepancy' ? actualPayout - expectedPayout : 0,
      unitCost,
      packingCost: orderPacking,
      totalCost,
      netProfit,
      reviewed: false,
    })
  }

  return results
}

export function computeKpis(orders: ReconciledOrder[]): Kpis {
  const active = orders.filter((o) => o.status !== 'cancelled')
  const cancelled = orders.filter((o) => o.status === 'cancelled')
  const grossSales = active.reduce((s, o) => s + o.productPrice, 0)
  const totalCommission = orders.reduce((s, o) => s + o.commissionFee, 0)
  const totalPaymentFee = orders.reduce((s, o) => s + o.paymentFee, 0)
  const totalServiceFee = orders.reduce((s, o) => s + o.serviceFee, 0)
  const actualPayout = orders.reduce((s, o) => s + o.actualPayout, 0)
  const totalCogs = orders.reduce((s, o) => s + o.unitCost, 0)
  const totalPacking = orders.reduce((s, o) => s + o.packingCost, 0)
  const cancelledLoss = cancelled.reduce(
    (s, o) => s + o.totalFees + o.unitCost,
    0,
  )
  const netProfit = active.reduce((s, o) => s + o.netProfit, 0) - cancelledLoss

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
    totalCogs,
    totalPacking,
    netProfit,
    netMargin: grossSales > 0 ? (netProfit / grossSales) * 100 : 0,
    discrepancyAmount,
    pendingAmount,
    matchedCount: orders.filter((o) => o.status === 'matched').length,
    discrepancyCount: orders.filter((o) => o.status === 'discrepancy').length,
    pendingCount: orders.filter((o) => o.status === 'pending').length,
    cancelledCount: cancelled.length,
    lossCount: active.filter((o) => o.netProfit < 0).length,
  }
}

export function skuStats(orders: ReconciledOrder[], costs: Record<string, number>): SkuStats[] {
  const map = new Map<string, SkuStats>()
  for (const o of orders) {
    if (o.status === 'cancelled') continue
    const key = o.sku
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
  return list.sort((a, b) => b.netProfit - a.netProfit)
}

export function formatBaht(n: number): string {
  return n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
