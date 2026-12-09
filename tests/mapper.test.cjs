const test = require('node:test')
const assert = require('node:assert/strict')
const { ORDER_FIELDS, INCOME_FIELDS, autoMap, validateMapping, cleanAndBuild } = require('../.test-build/src/lib/mapper.js')

const orderHeaders = [
  'Order ID',
  'SKU',
  'Name',
  'Quantity',
  'Status',
  'Price',
  'Commission',
  'Payment Fee',
  'Service Fee',
]
const orderMapping = [
  { field: 'orderId', column: 'Order ID' },
  { field: 'sku', column: 'SKU' },
  { field: 'productName', column: 'Name' },
  { field: 'quantity', column: 'Quantity' },
  { field: 'orderStatus', column: 'Status' },
  { field: 'productPrice', column: 'Price' },
  { field: 'commissionFee', column: 'Commission' },
  { field: 'paymentFee', column: 'Payment Fee' },
  { field: 'serviceFee', column: 'Service Fee' },
]

test('auto-mapping keeps Product Name separate from Product Price', () => {
  const { mapping } = autoMap(
    ['Order ID', 'SKU', 'Product Name', 'Quantity', 'Status', 'Product Price', 'Commission', 'Payment Fee'],
    ORDER_FIELDS,
  )
  assert.equal(mapping.find((item) => item.field === 'productName').column, 'Product Name')
  assert.equal(mapping.find((item) => item.field === 'productPrice').column, 'Product Price')
})

function parsed(headers, rows) {
  return {
    headers,
    rows,
    fileName: 'fixture.csv',
    detectedPlatform: 'Shopee',
    sheetName: 'CSV',
    sheetNames: ['CSV'],
    scan: {
      sheetCount: 1,
      rowsPerSheet: { CSV: rows.length + 1 },
      headerRowNumber: 1,
      headerConfidence: 'high',
      emptySkippedRows: 0,
      dataRowCount: rows.length,
      duplicateColumns: [],
      suspiciousColumns: [],
      warnings: [],
    },
  }
}

test('required order and income columns must be mapped before processing', () => {
  const orderCheck = validateMapping(
    ORDER_FIELDS,
    orderMapping.filter((item) => item.field !== 'paymentFee'),
    orderHeaders,
  )
  assert.equal(orderCheck.valid, false)
  assert.ok(orderCheck.issues.some((issue) => issue.includes('ค่าธรรมเนียมการชำระเงิน')))

  const incomeCheck = validateMapping(
    INCOME_FIELDS,
    [{ field: 'orderId', column: 'Order ID' }],
    ['Order ID', 'Payout'],
  )
  assert.equal(incomeCheck.valid, false)
  assert.ok(incomeCheck.issues.some((issue) => issue.includes('ยอดเงินโอนสุทธิ')))
})

test('required mappings reject duplicate or stale source columns', () => {
  const duplicate = orderMapping.map((item) =>
    item.field === 'paymentFee' ? { ...item, column: 'Commission' } : item,
  )
  const check = validateMapping(ORDER_FIELDS, duplicate, orderHeaders)
  assert.equal(check.valid, false)
  assert.ok(check.issues.some((issue) => issue.includes('ถูกใช้ซ้ำ')))

  const stale = validateMapping(ORDER_FIELDS, orderMapping, orderHeaders.filter((header) => header !== 'SKU'))
  assert.equal(stale.valid, false)
  assert.ok(stale.issues.some((issue) => issue.includes('ไม่อยู่ในไฟล์นี้แล้ว')))
})

test('order import reports accepted, missing-ID and invalid rows without silently zeroing bad values', () => {
  const result = cleanAndBuild(
    parsed(orderHeaders, [
      {
        'Order ID': 'A-1',
        SKU: 'SKU-1',
        Name: 'Item',
        Quantity: '2',
        Status: 'จัดส่งสำเร็จ',
        Price: '฿1,200.50',
        Commission: '(50.25)',
        'Payment Fee': '',
        'Service Fee': '0',
      },
      {
        'Order ID': 'A-2',
        SKU: 'SKU-2',
        Name: 'Bad price',
        Quantity: '1',
        Status: 'จัดส่งสำเร็จ',
        Price: '12baht',
        Commission: '0',
        'Payment Fee': '0',
        'Service Fee': '',
      },
      {
        'Order ID': '',
        SKU: 'SKU-3',
        Name: 'No ID',
        Quantity: '1',
        Status: 'จัดส่งสำเร็จ',
        Price: '20',
        Commission: '0',
        'Payment Fee': '0',
        'Service Fee': '',
      },
      {
        'Order ID': 'A-4',
        SKU: '',
        Name: 'No SKU',
        Quantity: '1.5',
        Status: 'จัดส่งสำเร็จ',
        Price: '20',
        Commission: '0',
        'Payment Fee': '0',
        'Service Fee': '',
      },
    ]),
    orderMapping,
    'order',
  )

  assert.equal(result.totalRows, 4)
  assert.equal(result.acceptedRows, 1)
  assert.equal(result.orders.length, 1)
  assert.equal(result.orders[0].productPrice, 1200.5)
  assert.equal(result.orders[0].commissionFee, 50.25)
  assert.equal(result.orders[0].paymentFee, 0)
  assert.equal(result.skippedRows, 1)
  assert.equal(result.invalidRows, 2)
  assert.deepEqual(result.rowIssues.map((item) => item.rowNumber), [2, 3, 4])
  assert.ok(result.rowIssues[0].issues.some((issue) => issue.includes('ราคาขาย')))
  assert.ok(result.rowIssues[2].issues.some((issue) => issue.includes('จำนวนเต็มบวก')))
})

test('income import accepts zero payout but reports blank and unparseable payout rows', () => {
  const headers = ['Order ID', 'Payout']
  const mapping = [
    { field: 'orderId', column: 'Order ID' },
    { field: 'netPayout', column: 'Payout' },
  ]
  const result = cleanAndBuild(
    parsed(headers, [
      { 'Order ID': 'I-1', Payout: '0' },
      { 'Order ID': 'I-2', Payout: '' },
      { 'Order ID': 'I-3', Payout: 'unknown' },
    ]),
    mapping,
    'income',
  )

  assert.equal(result.totalRows, 3)
  assert.equal(result.acceptedRows, 1)
  assert.equal(result.incomes[0].netPayout, 0)
  assert.equal(result.skippedRows, 0)
  assert.equal(result.invalidRows, 2)
})

test('currency parsing accepts grouped and parenthesized values but rejects malformed grouping', () => {
  const result = cleanAndBuild(
    parsed(orderHeaders, [
      {
        'Order ID': 'N-1', SKU: 'SKU-1', Name: 'Grouped', Quantity: '1',
        Status: 'จัดส่งสำเร็จ', Price: '1,200.50', Commission: '0',
        'Payment Fee': '0', 'Service Fee': '',
      },
      {
        'Order ID': 'N-2', SKU: 'SKU-2', Name: 'Parenthesized', Quantity: '1',
        Status: 'จัดส่งสำเร็จ', Price: '(฿1,200.50)', Commission: '0',
        'Payment Fee': '0', 'Service Fee': '',
      },
      {
        'Order ID': 'N-3', SKU: 'SKU-3', Name: 'Malformed', Quantity: '1',
        Status: 'จัดส่งสำเร็จ', Price: '12,00', Commission: '0',
        'Payment Fee': '0', 'Service Fee': '',
      },
    ]),
    orderMapping,
    'order',
  )

  assert.equal(result.acceptedRows, 2)
  assert.equal(result.orders[0].productPrice, 1200.5)
  assert.equal(result.orders[1].productPrice, -1200.5)
  assert.equal(result.invalidRows, 1)
  assert.ok(result.rowIssues[0].issues.some((issue) => issue.includes('ราคาขาย')))
})
