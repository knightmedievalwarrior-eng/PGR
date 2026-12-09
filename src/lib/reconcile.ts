import type {
  CleanIncomeRow,
  CleanOrderRow,
  DifferenceType,
  EvidenceNote,
  Kpis,
  ReconciledOrder,
  SkuAllocation,
  SkuStats,
  SkuStatsSummary,
} from './types'
import { isCancelledStatus } from './mapper'

const EPS = 0.01

export interface ReconcileResult {
  orders: ReconciledOrder[]
  orphanIncomes: Array<{ orderId: string; netPayout: number; sourceRefs: CleanIncomeRow['sourceRef'][]; total: number }>
  duplicateOrderIds: string[]
  duplicatePayoutOrderIds: string[]
}

export function reconcile(
  orders: CleanOrderRow[],
  incomes: CleanIncomeRow[],
  costs: Record<string, number>,
  packingCost: number,
  hasIncomeFile: boolean,
): ReconcileResult {
  // Group income rows by order, keeping every source row as evidence
  const incomeByOrder = new Map<string, CleanIncomeRow[]>()
  for (const inc of incomes) {
    const arr = incomeByOrder.get(inc.orderId)
    if (arr) arr.push(inc)
    else incomeByOrder.set(inc.orderId, [inc])
  }
  const duplicatePayoutOrderIds = [...incomeByOrder.entries()]
    .filter(([, rows]) => rows.length > 1)
    .map(([id]) => id)

  const orderIds = new Set<string>()
  for (const o of orders) orderIds.add(o.orderId)

  // Income rows with no matching order — money received for something not in the order file
  const orphanIncomes: ReconcileResult['orphanIncomes'] = []
  for (const [orderId, rows] of incomeByOrder) {
    if (!orderIds.has(orderId)) {
      orphanIncomes.push({
        orderId,
        netPayout: rows.reduce((s, r) => s + r.netPayout, 0),
        sourceRefs: rows.map((r) => r.sourceRef),
        total: rows.reduce((s, r) => s + r.netPayout, 0),
      })
    }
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
    const incomeRows = incomeByOrder.get(orderId)
    const inIncomeFile = incomeRows !== undefined && incomeRows.length > 0
    const actualPayout = inIncomeFile
      ? incomeRows.reduce((s, r) => s + r.netPayout, 0)
      : null
    const expectedPayout = productPrice - totalFees

    let differenceType: DifferenceType
    let status: ReconciledOrder['status']
    if (cancelled && inIncomeFile) {
      status = 'cancelled'
      differenceType = 'cancelled_with_payout'
    } else if (cancelled) {
      status = 'cancelled'
      differenceType = 'refund_or_return'
    } else if (!hasIncomeFile || !inIncomeFile) {
      status = 'pending'
      differenceType = 'pending_settlement'
    } else {
      const diff = (actualPayout ?? 0) - expectedPayout
      if (Math.abs(diff) < EPS) {
        status = 'matched'
        differenceType = 'matched'
      } else if ((incomeRows?.length ?? 0) > 1) {
        status = 'discrepancy'
        differenceType = 'duplicate_payout'
      } else if (diff < 0 && (actualPayout ?? 0) <= 0) {
        // Full or heavy negative payout signals refund/return flow
        status = 'discrepancy'
        differenceType = 'refund_or_return'
      } else {
        status = 'discrepancy'
        // If payout is lower than expected after fees, treat as unexplained fee difference
        differenceType = 'fee_difference'
      }
    }

    const missingCost = items.some((i) => costs[i.sku] === undefined)
    const unitCost = items.reduce((s, i) => s + (costs[i.sku] ?? 0) * i.quantity, 0)
    const orderPacking = cancelled ? 0 : packingCost
    const totalCost = unitCost + orderPacking

    const evidence: EvidenceNote[] = []
    for (const r of incomeRows ?? []) {
      evidence.push({
        label: `พบจากไฟล์: ${r.sourceRef.fileName} (${r.sourceRef.sheetName} แถว ${r.sourceRef.rowNumber})`,
        detail: `payout ที่อ่านได้ ${r.netPayout.toFixed(2)} บาท`,
      })
    }
    evidence.push({
      label: 'คำนวณจากไฟล์: ราคาสินค้ารวม',
      detail: `${productPrice.toFixed(2)} บาท หักค่าธรรมเนียมรวม ${totalFees.toFixed(2)} บาท (คอมฯ ${commissionFee.toFixed(2)} + ชำระเงิน ${paymentFee.toFixed(2)} + บริการ ${serviceFee.toFixed(2)})`,
    })
    if (!inIncomeFile && hasIncomeFile) {
      evidence.push({
        label: 'ยังไม่พิสูจน์: ไม่พบรายการ Settlement ของออเดอร์นี้',
        detail: 'อาจอยู่ในรอบบิลถัดไป หรือรายการโอนอยู่ในไฟล์ Settlement ที่ไม่ได้แนบมา',
      })
    }
    if (missingCost) {
      evidence.push({
        label: 'ข้อมูลไม่ครบ: มี SKU ที่ยังไม่ได้กรอกต้นทุน',
        detail: `SKU: ${skus.filter((s) => costs[s] === undefined).join(', ')} — กำไรที่แสดงยังไม่นับต้นทุนส่วนนี้`,
      })
    }

    // A realized profit requires a payout row AND complete cost data
    const netProfit =
      status === 'pending' || actualPayout === null
        ? null
        : cancelled
          ? -totalFees - unitCost + actualPayout
          : actualPayout - unitCost - orderPacking
    const estimatedProfit =
      status === 'pending' && !cancelled ? expectedPayout - unitCost - orderPacking : null

    results.push({
      orderId,
      status,
      differenceType,
      sku,
      skus,
      productName,
      quantity: qty,
      orderStatus: statusText,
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
      dataCompleteness: missingCost ? 'incomplete' : 'complete',
      sourceRefs: items.map((i) => i.sourceRef),
      matchedIncomeRows: inIncomeFile ? (incomeRows ?? []).map((r) => r.sourceRef) : [],
      unmatchedIncomeRows: [],
      evidence,
      reviewState: { reviewed: false, note: '' },
    })
  }

  return {
    orders: results,
    orphanIncomes,
    duplicateOrderIds: detectDuplicateOrders(orders),
    duplicatePayoutOrderIds,
  }
}

function detectDuplicateOrders(orders: CleanOrderRow[]): string[] {
  // Duplicate order rows in the same order file (same order id, multiple line items are normal,
  // so duplicates here means the exact same line repeated with identical price and qty)
  const counts = new Map<string, number>()
  const sig = new Map<string, string>()
  for (const o of orders) {
    const key = `${o.orderId}|${o.sku}|${o.quantity}|${o.productPrice}`
    sig.set(o.orderId + '|' + o.sku, key)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const dupIds = new Set<string>()
  for (const [key, n] of counts) {
    if (n > 1) {
      const orderId = key.split('|')[0]
      dupIds.add(orderId)
      void sig
    }
  }
  return [...dupIds]
}

export function computeKpis(
  orders: ReconciledOrder[],
  extra?: {
    orphanCount?: number
    invalidRowCount?: number
  },
): Kpis {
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

  // Realized profit is split: complete cost data vs missing cost (cost counted as 0)
  const realized = settledActive
  const realizedProfitCompleteCost = realized
    .filter((o) => o.dataCompleteness === 'complete')
    .reduce((s, o) => s + (o.netProfit ?? 0), 0)
  const realizedProfitMissingCost = realized
    .filter((o) => o.dataCompleteness === 'incomplete')
    .reduce((s, o) => s + (o.netProfit ?? 0), 0)
  const netProfit = realized.reduce((s, o) => s + (o.netProfit ?? 0), 0)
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
    realizedProfitCompleteCost,
    realizedProfitMissingCost,
    missingCostOrderCount: orders.filter(
      (o) => o.dataCompleteness === 'incomplete' && o.status !== 'cancelled' && o.status !== 'pending',
    ).length,
    missingCostSkuCount: new Set(
      orders
        .filter((o) => o.dataCompleteness === 'incomplete')
        .flatMap((o) => o.skus),
    ).size,
    reviewedCount: orders.filter((o) => o.reviewState.reviewed).length,
    duplicateOrderCount: orders.filter((o) => o.differenceType === 'duplicate_order').length,
    duplicatePayoutCount: orders.filter((o) => o.differenceType === 'duplicate_payout').length,
    invalidRowCount: extra?.invalidRowCount ?? 0,
    unmatchedOrderCount:
      orders.filter((o) => o.status === 'pending' || o.status === 'discrepancy').length +
      (extra?.orphanCount ?? 0),
  }
}

export function skuStats(
  orders: ReconciledOrder[],
  costs: Record<string, number>,
  allocation: SkuAllocation = 'none',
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
        hasCost: costs[key] !== undefined,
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
  void allocation
  const list = Array.from(map.values())
  for (const s of list) {
    s.marginPct = s.grossRevenue > 0 ? (s.netProfit / s.grossRevenue) * 100 : 0
  }
  return {
    items: list.sort((a, b) => b.netProfit - a.netProfit),
    excludedMultiSkuOrderCount,
    allocation,
  }
}

export function formatBaht(n: number): string {
  return n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function differenceTypeLabel(t: DifferenceType): string {
  const map: Record<DifferenceType, string> = {
    matched: 'ตรงกัน',
    missing_payout: 'ไม่มีรายการโอน',
    missing_order: 'ไม่พบในไฟล์ Order',
    duplicate_order: 'ออเดอร์ซ้ำ',
    duplicate_payout: 'รายการโอนซ้ำ',
    fee_difference: 'ส่วนต่างค่าธรรมเนียม',
    refund_or_return: 'คืนเงิน/ตีกลับ',
    cancelled_with_payout: 'ยกเลิกแต่มีเงินโอน',
    pending_settlement: 'รอเข้ารอบ Settlement',
    invalid_source_row: 'แถวต้นทางอ่านไม่ได้',
    unknown_difference: 'ต่างโดยไม่ทราบสาเหตุ',
  }
  return map[t]
}
