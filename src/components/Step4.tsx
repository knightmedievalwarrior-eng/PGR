import { useMemo, useState } from 'react'
import { Search, CheckCircle2 } from 'lucide-react'
import type { ReconciledOrder, SkuStats } from '../lib/types'
import { formatBaht, skuStats } from '../lib/reconcile'

type TabId = 'loss' | 'mismatch' | 'pending' | 'sku' | 'all'

const ROWS_PER_PAGE = 25

export default function Step4({
  orders,
  onToggleReviewed,
}: {
  orders: ReconciledOrder[]
  onToggleReviewed: (orderId: string, reviewed: boolean) => void
}) {
  const [tab, setTab] = useState<TabId>('loss')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const skuSummary = useMemo(() => {
    const costs: Record<string, number> = {}
    return skuStats(orders, costs)
  }, [orders])

  const lossOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled' && o.netProfit !== null && o.netProfit < 0)
        .sort((a, b) => (a.netProfit ?? 0) - (b.netProfit ?? 0)),
    [orders],
  )
  const mismatchOrders = useMemo(
    () => orders.filter((o) => o.status === 'discrepancy').sort((a, b) => a.discrepancy - b.discrepancy),
    [orders],
  )
  const pendingOrders = useMemo(() => orders.filter((o) => o.status === 'pending'), [orders])

  const tabs: { id: TabId; label: string; count: number; tone: string }[] = [
    { id: 'loss', label: '🚨 ขายแล้วขาดทุน', count: lossOrders.length, tone: 'text-rose-600' },
    { id: 'mismatch', label: '⚠️ เงินโอนไม่ตรง / โดนหักเกิน', count: mismatchOrders.length, tone: 'text-amber-600' },
    { id: 'pending', label: '⏳ ค้างโอน', count: pendingOrders.length, tone: 'text-sky-600' },
    { id: 'sku', label: '📦 กำไรราย SKU (โอนแล้ว)', count: skuSummary.items.length, tone: 'text-emerald-600' },
    { id: 'all', label: '📋 ออเดอร์ทั้งหมด', count: orders.length, tone: 'text-slate-600' },
  ]

  const filteredRows = useMemo(() => {
    let list: ReconciledOrder[]
    switch (tab) {
      case 'loss':
        list = lossOrders
        break
      case 'mismatch':
        list = mismatchOrders
        break
      case 'pending':
        list = pendingOrders
        break
      default:
        list = orders
    }
    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (o) => o.orderId.toLowerCase().includes(q) || o.sku.toLowerCase().includes(q),
      )
    }
    return list
  }, [tab, query, lossOrders, mismatchOrders, pendingOrders, orders])

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / ROWS_PER_PAGE))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filteredRows.slice(safePage * ROWS_PER_PAGE, (safePage + 1) * ROWS_PER_PAGE)

  function changeTab(id: TabId) {
    setTab(id)
    setPage(0)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => changeTab(t.id)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              tab === t.id
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
            <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
              tab === t.id ? 'bg-white/20 text-white' : `bg-slate-100 ${t.tone}`
            }`}>
              {t.count.toLocaleString('th-TH')}
            </span>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(0)
          }}
          placeholder="ค้นหาด้วย Order ID หรือ SKU…"
          className="w-full max-w-md rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
        />
      </div>

      {tab === 'sku' ? (
        <SkuTable
          stats={skuSummary.items}
          excludedMultiSkuOrderCount={skuSummary.excludedMultiSkuOrderCount}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">Order ID</th>
                <th className="px-3 py-2 font-semibold">SKU</th>
                <th className="px-3 py-2 text-right font-semibold">ราคาขาย</th>
                {tab === 'mismatch' ? (
                  <>
                    <th className="px-3 py-2 text-right font-semibold">คาดว่าจะได้รับ</th>
                    <th className="px-3 py-2 text-right font-semibold">โอนจริง</th>
                    <th className="px-3 py-2 text-right font-semibold">ส่วนต่าง</th>
                  </>
                ) : (
                  <>
                    <th className="px-3 py-2 text-right font-semibold">ค่าธรรมเนียม</th>
                    <th className="px-3 py-2 text-right font-semibold">โอนจริง</th>
                <th className="px-3 py-2 text-right font-semibold">กำไรจริง / คาดการณ์</th>
                  </>
                )}
                <th className="px-3 py-2 text-center font-semibold">สถานะ</th>
                <th className="px-3 py-2 text-center font-semibold">ตรวจสอบแล้ว</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.map((o) => (
                <tr
                  key={o.orderId}
                  className={
                    o.netProfit !== null && o.netProfit < 0 && o.status !== 'cancelled' ? 'bg-rose-50/50' : ''
                  }
                >
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-700">
                    {o.orderId}
                  </td>
                  <td className="max-w-[180px] truncate px-3 py-2 text-slate-600">{o.sku}</td>
                  <td className="px-3 py-2 text-right">{formatBaht(o.productPrice)}</td>
                  {tab === 'mismatch' ? (
                    <>
                      <td className="px-3 py-2 text-right">{formatBaht(o.expectedPayout)}</td>
                      <td className="px-3 py-2 text-right">{o.actualPayout === null ? '—' : formatBaht(o.actualPayout)}</td>
                      <td
                        className={`px-3 py-2 text-right font-bold ${
                          o.discrepancy < 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {o.discrepancy > 0 ? '+' : ''}
                        {formatBaht(o.discrepancy)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-3 py-2 text-right">{formatBaht(o.totalFees)}</td>
                      <td className="px-3 py-2 text-right">{o.actualPayout === null ? '—' : formatBaht(o.actualPayout)}</td>
                      <td
                        className={`px-3 py-2 text-right font-bold ${
                          o.netProfit !== null && o.netProfit < 0
                            ? 'text-rose-600'
                            : o.status === 'cancelled'
                              ? 'text-slate-500'
                              : o.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-emerald-600'
                        }`}
                      >
                        {o.status === 'pending'
                          ? `คาดการณ์ ${formatBaht(o.estimatedProfit ?? 0)}`
                          : o.netProfit === null
                            ? '—'
                            : formatBaht(o.netProfit)}
                      </td>
                    </>
                  )}
                  <td className="px-3 py-2 text-center">
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={o.reviewed}
                      onChange={(e) => onToggleReviewed(o.orderId, e.target.checked)}
                      className="h-4 w-4 cursor-pointer accent-emerald-600"
                      title="ติ๊กตรวจสอบแล้ว"
                    />
                  </td>
                </tr>
              ))}
              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                    {query
                      ? 'ไม่พบรายการที่ค้นหา'
                      : 'ไม่มีรายการในหมวดนี้ — ยอดเยี่ยม! 🎉'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab !== 'sku' && filteredRows.length > ROWS_PER_PAGE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-xs text-slate-500">
            แสดง {safePage * ROWS_PER_PAGE + 1}–{Math.min((safePage + 1) * ROWS_PER_PAGE, filteredRows.length)} จาก{' '}
            {filteredRows.length.toLocaleString('th-TH')} รายการ
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage(safePage - 1)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              ← ก่อนหน้า
            </button>
            <span className="px-2 text-xs text-slate-600">
              หน้า {safePage + 1}/{pageCount}
            </span>
            <button
              type="button"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage(safePage + 1)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              ถัดไป →
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
        <CheckCircle2 size={14} className="text-emerald-600" />
        ติ๊กช่อง "ตรวจสอบแล้ว" ในแต่ละแถวเพื่อบันทึกความคืบหน้า (เก็บในเครื่องอัตโนมัติ)
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: ReconciledOrder['status'] }) {
  const map = {
    matched: { label: 'ตรงกัน', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    discrepancy: { label: 'ไม่ตรง', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
    pending: { label: 'รอโอน', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    cancelled: { label: 'ยกเลิก', cls: 'bg-slate-100 text-slate-600 ring-slate-300' },
  }
  const s = map[status]
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${s.cls}`}>
      {s.label}
    </span>
  )
}

function SkuTable({
  stats,
  excludedMultiSkuOrderCount,
}: {
  stats: SkuStats[]
  excludedMultiSkuOrderCount: number
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          รายงานนี้รวมเฉพาะออเดอร์ที่มี SKU เดียวและโอนแล้ว ไม่กระจายยอดโอน/ค่าธรรมเนียมระดับออเดอร์ไปยังสินค้าแต่ละ SKU
        {excludedMultiSkuOrderCount > 0 && (
          <span className="mt-1 block font-semibold">
            ไม่รวม {excludedMultiSkuOrderCount.toLocaleString('th-TH')} ออเดอร์ที่โอนแล้วและมีหลาย SKU — ตรวจยอดกำไรได้ในระดับออเดอร์แทน
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-xs sm:text-sm">
        <thead className="bg-slate-50 text-left text-slate-600">
          <tr>
            <th className="px-3 py-2 font-semibold">SKU</th>
            <th className="px-3 py-2 text-right font-semibold">จำนวน (ชิ้น)</th>
            <th className="px-3 py-2 text-right font-semibold">รายได้จากออเดอร์ที่โอนแล้ว</th>
            <th className="px-3 py-2 text-right font-semibold">ค่าธรรมเนียม</th>
            <th className="px-3 py-2 text-right font-semibold">ต้นทุนรวม</th>
            <th className="px-3 py-2 text-right font-semibold">กำไรสุทธิ</th>
            <th className="px-3 py-2 text-right font-semibold">Margin %</th>
            <th className="px-3 py-2 text-center font-semibold">จัดระดับ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {stats.map((s) => (
            <tr key={s.sku}>
              <td className="px-3 py-2 font-medium text-slate-800">{s.sku}</td>
              <td className="px-3 py-2 text-right">{s.unitsSold}</td>
              <td className="px-3 py-2 text-right">{formatBaht(s.grossRevenue)}</td>
              <td className="px-3 py-2 text-right">{formatBaht(s.totalFees)}</td>
              <td className="px-3 py-2 text-right">{formatBaht(s.totalCost)}</td>
              <td
                className={`px-3 py-2 text-right font-bold ${
                  s.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatBaht(s.netProfit)}
              </td>
              <td className="px-3 py-2 text-right">{s.marginPct.toFixed(1)}%</td>
              <td className="px-3 py-2 text-center">
                {s.netProfit >= 0 ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                    SKU ทำเงิน
                  </span>
                ) : (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
                    SKU ตัวถ่วง
                  </span>
                )}
              </td>
            </tr>
          ))}
          {stats.length === 0 && (
            <tr>
              <td colSpan={8} className="px-3 py-8 text-center text-slate-400">
                ยังไม่มีข้อมูล
              </td>
            </tr>
          )}
        </tbody>
        </table>
      </div>
    </div>
  )
}
