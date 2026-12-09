const test = require('node:test')
const assert = require('node:assert/strict')
const { reconcile, computeKpis, skuStats } = require('../.test-build/src/lib/reconcile.js')

function order(orderId, overrides = {}) {
  return {
    rowIndex: 0,
    orderId,
    sku: 'SKU-1',
    productName: 'Sample item',
    quantity: 1,
    orderStatus: 'จัดส่งสำเร็จ',
    productPrice: 100,
    commissionFee: 10,
    paymentFee: 5,
    serviceFee: 0,
    ...overrides,
  }
}

test('unpaid orders have no realized profit and expose a separate estimate', () => {
  const { orders: [result] } = reconcile([order('PENDING-1')], [], { 'SKU-1': 40 }, 5, false)

  assert.equal(result.status, 'pending')
  assert.equal(result.actualPayout, null)
  assert.equal(result.netProfit, null)
  assert.equal(result.estimatedProfit, 40)

  const kpis = computeKpis([result])
  assert.equal(kpis.netProfit, 0)
  assert.equal(kpis.realizedGrossSales, 0)
  assert.equal(kpis.netMargin, 0)
  assert.equal(kpis.pendingProfitEstimate, 40)
  assert.equal(kpis.pendingAmount, 85)
  assert.equal(kpis.lossCount, 0)
})

test('an order absent from an attached income file remains pending, not a realized loss', () => {
  const { orders: [result] } = reconcile([order('PENDING-2')], [], { 'SKU-1': 110 }, 5, true)

  assert.equal(result.status, 'pending')
  assert.equal(result.actualPayout, null)
  assert.equal(result.netProfit, null)
  assert.equal(result.estimatedProfit, -30)

  const kpis = computeKpis([result])
  assert.equal(kpis.netProfit, 0)
  assert.equal(kpis.pendingProfitEstimate, -30)
  assert.equal(kpis.lossCount, 0)
})

test('a cancelled order without a settlement row has unknown, not realized, profit', () => {
  const { orders: [result] } = reconcile(
    [order('CANCELLED-1', { orderStatus: 'ยกเลิก' })],
    [],
    { 'SKU-1': 40 },
    5,
    true,
  )

  assert.equal(result.status, 'cancelled')
  assert.equal(result.actualPayout, null)
  assert.equal(result.netProfit, null)
  assert.equal(result.estimatedProfit, null)

  const kpis = computeKpis([result])
  assert.equal(kpis.netProfit, 0)
  assert.equal(kpis.cancelledCount, 1)
})

test('a paid discrepancy is realized using the actual payout, not the expected payout', () => {
  const { orders: [result] } = reconcile(
    [order('PAID-1')],
    [{ rowIndex: 0, orderId: 'PAID-1', netPayout: 80 }],
    { 'SKU-1': 40 },
    5,
    true,
  )

  assert.equal(result.status, 'discrepancy')
  assert.equal(result.actualPayout, 80)
  assert.equal(result.netProfit, 35)
  assert.equal(result.estimatedProfit, null)

  const kpis = computeKpis([result])
  assert.equal(kpis.actualPayout, 80)
  assert.equal(kpis.netProfit, 35)
  assert.equal(kpis.realizedGrossSales, 100)
  assert.equal(kpis.pendingProfitEstimate, 0)
})

test('a real zero-payout row is settled data, not a missing payout', () => {
  const { orders: [result] } = reconcile(
    [order('ZERO-PAYOUT-1')],
    [{ rowIndex: 0, orderId: 'ZERO-PAYOUT-1', netPayout: 0 }],
    { 'SKU-1': 40 },
    5,
    true,
  )

  assert.equal(result.status, 'discrepancy')
  assert.equal(result.actualPayout, 0)
  assert.equal(result.netProfit, -45)
  assert.equal(result.estimatedProfit, null)
})

test('realized KPIs and SKU profit exclude pending orders while estimates remain separate', () => {
  const { orders: results } = reconcile(
    [order('PAID-2'), order('PENDING-3', { rowIndex: 1 })],
    [{ rowIndex: 0, orderId: 'PAID-2', netPayout: 85 }],
    { 'SKU-1': 40 },
    5,
    true,
  )

  const kpis = computeKpis(results)
  assert.equal(kpis.netProfit, 40)
  assert.equal(kpis.realizedGrossSales, 100)
  assert.equal(kpis.pendingProfitEstimate, 40)
  assert.equal(kpis.pendingCount, 1)

  const stats = skuStats(results, { 'SKU-1': 40 })
  assert.equal(stats.items.length, 1)
  assert.equal(stats.items[0].unitsSold, 1)
  assert.equal(stats.items[0].grossRevenue, 100)
  assert.equal(stats.items[0].netProfit, 40)
  assert.equal(stats.excludedMultiSkuOrderCount, 0)
})

test('multi-SKU orders remain correct at order level and are excluded from SKU profitability', () => {
  const items = [
    order('MULTI-1', {
      sku: 'SKU-A',
      quantity: 1,
      productPrice: 100,
      commissionFee: 10,
      paymentFee: 5,
    }),
    order('MULTI-1', {
      rowIndex: 1,
      sku: 'SKU-B',
      quantity: 2,
      productPrice: 200,
      commissionFee: 20,
      paymentFee: 10,
    }),
  ]
  const { orders: [result] } = reconcile(
    items,
    [{ rowIndex: 0, orderId: 'MULTI-1', netPayout: 260 }],
    { 'SKU-A': 40, 'SKU-B': 50 },
    5,
    true,
  )

  assert.equal(result.status, 'discrepancy')
  assert.equal(result.sku, 'หลาย SKU: SKU-A, SKU-B')
  assert.deepEqual(result.skus, ['SKU-A', 'SKU-B'])
  assert.equal(result.productPrice, 300)
  assert.equal(result.actualPayout, 260)
  assert.equal(result.unitCost, 140)
  assert.equal(result.netProfit, 115)

  const summary = skuStats([result], { 'SKU-A': 40, 'SKU-B': 50 })
  assert.deepEqual(summary.items, [])
  assert.equal(summary.excludedMultiSkuOrderCount, 1)
})

test('multiple line items with the same SKU are consolidated into that SKU', () => {
  const items = [
    order('SAME-SKU-1', { sku: 'SKU-A', quantity: 1, productPrice: 100, commissionFee: 10, paymentFee: 5 }),
    order('SAME-SKU-1', { rowIndex: 1, sku: 'SKU-A', quantity: 1, productPrice: 50, commissionFee: 5, paymentFee: 2.5 }),
  ]
  const { orders: [result] } = reconcile(
    items,
    [{ rowIndex: 0, orderId: 'SAME-SKU-1', netPayout: 127.5 }],
    { 'SKU-A': 30 },
    5,
    true,
  )

  const summary = skuStats([result], { 'SKU-A': 30 })
  assert.equal(result.sku, 'SKU-A')
  assert.deepEqual(result.skus, ['SKU-A'])
  assert.equal(summary.excludedMultiSkuOrderCount, 0)
  assert.equal(summary.items.length, 1)
  assert.equal(summary.items[0].unitsSold, 2)
  assert.equal(summary.items[0].grossRevenue, 150)
  assert.equal(summary.items[0].totalFees, 22.5)
  assert.equal(summary.items[0].totalCost, 65)
  assert.equal(summary.items[0].netProfit, 62.5)
})
