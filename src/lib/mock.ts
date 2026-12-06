import type { CleanOrderRow, CleanIncomeRow } from './types'

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function pickWeighted<T>(arr: [T, number][]): T {
  const total = arr.reduce((s, [, w]) => s + w, 0)
  let r = Math.random() * total
  for (const [v, w] of arr) {
    r -= w
    if (r <= 0) return v
  }
  return arr[arr.length - 1][0]
}

const PRODUCTS: [string, string, number][] = [
  ['เสื้อยืดลายการ์ตูนแขนสั้น', 'TS-CARTOON-01', 199],
  ['กางเกงยีนส์เอวสูงผู้หญิง', 'JEANS-HW-02', 349],
  ['กระเป๋าสะพายข้างผ้าแคนวาส', 'BAG-CNV-03', 259],
  ['หมวกแคปยิดปรับระดับ', 'CAP-ADJ-04', 149],
  ['รองเท้าผ้าใบผู้ชายผสมผัง', 'SHOES-M-05', 499],
  ['เดรสสายเดี่ยวลายจุด', 'DRESS-DOT-06', 329],
  ['เสื้อเชิ้ตเกาหลีแขนยาว', 'SHIRT-KR-07', 429],
  ['สร้อยคอเงินแท้จิ้วเก๋', 'NECK-SLV-08', 129],
  ['นาฬิกาข้อมือสไตล์มินิมอล', 'WATCH-MIN-09', 649],
  ['แก้วน้ำสแตนเลสเคลือบสี', 'TUMBLR-10', 189],
]

const STATUSES = [
  ['จัดส่งสำเร็จ', 60],
  ['รอจัดส่ง', 15],
  ['กำลังจัดส่ง', 10],
  ['ยกเลิก', 8],
  ['ตีกลับ/คืนเงิน', 7],
] as [string, number][]

function randOrderId(seq: number, prefix: string): string {
  return `${prefix}${(240000000000000 + seq * 7919 + Math.floor(Math.random() * 5000)).toString()}`
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function generateMockData(): {
  orderRows: Record<string, string | number>[]
  incomeRows: Record<string, string | number>[]
  orderHeaders: string[]
  incomeHeaders: string[]
} {
  const orderRows: Record<string, string | number>[] = []
  const incomeRows: Record<string, string | number>[] = []
  const orderHeaders = [
    'หมายเลขคำสั่งซื้อ',
    'เลขอ้างอิง SKU',
    'ชื่อสินค้า',
    'จำนวน',
    'สถานะการสั่งซื้อ',
    'ราคาขาย (บาท)',
    'ค่าคอมมิชชั่นสินค้า',
    'ค่าธรรมเนียมการชำระเงิน',
    'ค่าบริการ/คูปอง',
  ]
  const incomeHeaders = ['หมายเลขคำสั่งซื้อ', 'ยอดเงินโอนสุทธิ (บาท)']

  const orderIds: { id: string; netExpected: number; status: string; price: number }[] = []
  let seq = 1

  const nOrders = 120
  for (let i = 0; i < nOrders; i++) {
    const [name, sku, basePrice] = pick(PRODUCTS)
    const qty = pickWeighted([[1, 70], [2, 20], [3, 10]])
    const status = pickWeighted(STATUSES)
    const price = round2(basePrice * qty * (0.9 + Math.random() * 0.25))
    const commission = round2(price * 0.05)
    const payment = round2(price * 0.023)
    const cancelled = /ยกเลิก|ตีกลับ|คืน/.test(status)
    const service = !cancelled && Math.random() < 0.3 ? round2(Math.random() * 25) : 0
    const id = randOrderId(seq++, pick(['SP', 'TT', 'LZ']))
    const netExpected = cancelled ? 0 : round2(price - commission - payment - service)

    orderRows.push({
      'รายการแรกของแพลตฟอร์ม - ไม่ต้องสนใจ': 'header junk',
      'รายการที่ 2': '',
      [orderHeaders[0]]: `='${id}`,
      [orderHeaders[1]]: sku,
      [orderHeaders[2]]: name,
      [orderHeaders[3]]: qty,
      [orderHeaders[4]]: status,
      [orderHeaders[5]]: `฿${price.toLocaleString('th-TH', { minimumFractionDigits: 2 })}`,
      [orderHeaders[6]]: commission.toFixed(2),
      [orderHeaders[7]]: payment.toFixed(2),
      [orderHeaders[8]]: service ? `(${service.toFixed(2)})` : '',
      'หมายเหตุ': '',
    })
    orderIds.push({ id, netExpected, status, price })

    if (!cancelled) {
      // 85% settled, 15% pending; some underpaid
      if (Math.random() < 0.85) {
        const underpaid = Math.random() < 0.12
        const payout = underpaid
          ? round2(netExpected - (5 + Math.random() * 40))
          : netExpected
        incomeRows.push({
          [incomeHeaders[0]]: id,
          [incomeHeaders[1]]: payout.toFixed(2),
        })
      } else {
        // pending — no income row
      }
    } else if (Math.random() < 0.3) {
      // cancelled but charged return shipping penalty
      incomeRows.push({
        [incomeHeaders[0]]: id,
        [incomeHeaders[1]]: `-${(20 + Math.random() * 40).toFixed(2)}`,
      })
    }
  }

  void orderIds
  return { orderRows, incomeRows, orderHeaders, incomeHeaders }
}

export function mockToCsv(rows: Record<string, string | number>[], headers: string[]): string {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [headers.map(esc).join(',')]
  for (const r of rows) {
    lines.push(headers.map((h) => esc(r[h] ?? '')).join(','))
  }
  return '\ufeff' + lines.join('\n')
}

export type { CleanOrderRow, CleanIncomeRow }
