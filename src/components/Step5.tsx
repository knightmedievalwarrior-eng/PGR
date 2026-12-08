import { useState } from 'react'
import { FileDown, Copy, Save, History, Trash2, Check } from 'lucide-react'
import * as XLSX from 'xlsx'
import type { Kpis, PeriodSnapshot, ReconciledOrder } from '../lib/types'
import { formatBaht, skuStats } from '../lib/reconcile'
import { loadHistory, saveHistory } from '../lib/storage'

export default function Step5({
  orders,
  kpis,
  vaultPacking,
}: {
  orders: ReconciledOrder[]
  kpis: Kpis
  vaultPacking: number
}) {
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)
  const [periodName, setPeriodName] = useState('')
  const [history, setHistory] = useState<PeriodSnapshot[]>(() => loadHistory())

  const skuSummary = skuStats(orders, {})
  const anomalies = orders.filter(
    (o) => o.status === 'discrepancy' || (o.status !== 'cancelled' && o.netProfit !== null && o.netProfit < 0),
  )

  function exportExcel() {
    const wb = XLSX.utils.book_new()

    const summary = [
      ['สรุปภาพรวมงบ (ProfitGuard Reconcile)'],
      [`สร้างเมื่อ`, new Date().toLocaleString('th-TH')],
      [],
      ['ยอดขายรวม (Gross Sales)', kpis.grossSales],
      ['ค่าคอมมิชชั่น', kpis.totalCommission],
      ['ค่าธรรมเนียมการชำระเงิน', kpis.totalPaymentFee],
      ['ค่าบริการ/คูปอง', kpis.totalServiceFee],
      ['ค่าธรรมเนียมแพลตฟอร์มรวม', kpis.totalFees],
      ['ยอดเงินโอนสุทธิจริง', kpis.actualPayout],
      ['ยอดขายที่มีรายการโอนแล้ว', kpis.realizedGrossSales],
      ['ต้นทุนสินค้า (COGS) — ทุกออเดอร์', kpis.totalCogs],
      ['ค่าแพ็กรวม — ทุกออเดอร์', kpis.totalPacking],
      ['กำไรสุทธิที่รับรู้แล้ว', kpis.netProfit],
      ['กำไรคาดการณ์จากออเดอร์รอโอน', kpis.pendingProfitEstimate],
      ['Margin ของยอดขายที่มีรายการโอนแล้ว (%)', Number(kpis.netMargin.toFixed(2))],
      ['ส่วนต่างที่ถูกหักเกิน', kpis.discrepancyAmount],
      ['ยอดค้างโอน', kpis.pendingAmount],
      [],
      ['จำนวนออเดอร์'],
      ['กระทบยอดตรงกัน', kpis.matchedCount],
      ['ยอดโอนไม่ตรง', kpis.discrepancyCount],
      ['รอโอนเงิน', kpis.pendingCount],
      ['ยกเลิก/ตีกลับ', kpis.cancelledCount],
      ['ออเดอร์ที่ขาดทุน', kpis.lossCount],
    ]
    const wsSummary = XLSX.utils.aoa_to_sheet(summary)
    wsSummary['!cols'] = [{ wch: 32 }, { wch: 20 }]
    XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปภาพรวมงบ')

    const anomalyRows = anomalies.map((o) => ({
      'Order ID': o.orderId,
      SKU: o.sku,
      'SKU ทั้งหมดในออเดอร์': o.skus.join(', '),
      สถานะ:
        o.status === 'discrepancy'
          ? 'ยอดโอนไม่ตรง'
          : 'ขายแล้วขาดทุน',
      'ราคาขาย': o.productPrice,
      'ค่าธรรมเนียมรวม': o.totalFees,
      'คาดว่าจะได้รับ': o.expectedPayout,
      'โอนจริง': o.actualPayout,
      'ส่วนต่าง': o.discrepancy,
      'ต้นทุนรวม': o.totalCost,
      'กำไรที่รับรู้แล้ว': o.netProfit,
      'กำไรคาดการณ์': o.estimatedProfit,
    }))
    const wsAnom = XLSX.utils.json_to_sheet(
      anomalyRows.length
        ? anomalyRows
        : [{ 'Order ID': '-', หมายเหตุ: 'ไม่พบรายการมีปัญหา' }],
    )
    XLSX.utils.book_append_sheet(wb, wsAnom, 'รายการมีปัญหา-ต้องตามเงิน')

    const skuRows = skuSummary.items.map((s) => ({
      SKU: s.sku,
      'จำนวน (ชิ้น)': s.unitsSold,
      'รายได้จากออเดอร์ที่โอนแล้ว': s.grossRevenue,
      'ค่าธรรมเนียม': s.totalFees,
      'ต้นทุนรวม': s.totalCost,
      'กำไรที่รับรู้แล้ว': s.netProfit,
      'Margin %': Number(s.marginPct.toFixed(2)),
    }))
    const skuNote = skuSummary.excludedMultiSkuOrderCount > 0
      ? `รวมเฉพาะออเดอร์ที่มี SKU เดียว; ยกเว้น ${skuSummary.excludedMultiSkuOrderCount} ออเดอร์ที่โอนแล้วและมีหลาย SKU เพราะไม่มีการจัดสรรยอดโอน/ค่าธรรมเนียมระดับสินค้า`
      : 'รวมเฉพาะออเดอร์ที่มี SKU เดียวและโอนแล้ว; ไม่มีการจัดสรรยอดระดับออเดอร์ไปยัง SKU'
    const wsSku = XLSX.utils.aoa_to_sheet([
      ['หมายเหตุ', skuNote],
      [],
      ['SKU', 'จำนวน (ชิ้น)', 'รายได้จากออเดอร์ที่โอนแล้ว', 'ค่าธรรมเนียม', 'ต้นทุนรวม', 'กำไรที่รับรู้แล้ว', 'Margin %'],
      ...(skuRows.length
        ? skuRows.map((s) => [s.SKU, s['จำนวน (ชิ้น)'], s['รายได้จากออเดอร์ที่โอนแล้ว'], s['ค่าธรรมเนียม'], s['ต้นทุนรวม'], s['กำไรที่รับรู้แล้ว'], s['Margin %']])
        : [['-', '', '', '', '', '', 'ยังไม่มีข้อมูล']]),
    ])
    XLSX.utils.book_append_sheet(wb, wsSku, 'กำไรแยกตามสินค้า')

    const fullRows = orders.map((o) => ({
      'Order ID': o.orderId,
      สถานะกระทบยอด:
        o.status === 'matched'
          ? 'กระทบยอดตรงกัน'
          : o.status === 'discrepancy'
            ? 'ยอดโอนไม่ตรง'
            : o.status === 'pending'
              ? 'รอโอนเงิน'
              : 'ยกเลิก/ตีกลับ',
      SKU: o.sku,
      'SKU ทั้งหมดในออเดอร์': o.skus.join(', '),
      ชื่อสินค้า: o.productName,
      'จำนวน (ชิ้น)': o.quantity,
      'ราคาขาย': o.productPrice,
      'ค่าคอมมิชชั่น': o.commissionFee,
      'ค่าธรรมเนียมชำระเงิน': o.paymentFee,
      'ค่าบริการ/คูปอง': o.serviceFee,
      'ค่าธรรมเนียมรวม': o.totalFees,
      'คาดว่าจะได้รับ': o.expectedPayout,
      'โอนจริง': o.actualPayout,
      'ส่วนต่าง': o.discrepancy,
      'ต้นทุนสินค้า': o.unitCost,
      'ค่าแพ็ก': o.packingCost,
      'กำไรที่รับรู้แล้ว': o.netProfit,
      'กำไรคาดการณ์ (กรณีรอโอน)': o.estimatedProfit,
    }))
    const wsFull = XLSX.utils.json_to_sheet(fullRows)
    XLSX.utils.book_append_sheet(wb, wsFull, 'รายละเอียดรายออเดอร์')

    XLSX.writeFile(wb, `ProfitGuard-Report-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  function buildSummaryText(): string {
    const lines = [
      '📊 สรุปยอด ProfitGuard Reconcile',
      '━━━━━━━━━━━━━━━━━━',
      `💰 ยอดขายรวม: ${formatBaht(kpis.grossSales)} บาท`,
      `🏦 ค่าธรรมเนียมแพลตฟอร์มรวม: ${formatBaht(kpis.totalFees)} บาท (คอมฯ ${formatBaht(kpis.totalCommission)} / ชำระเงิน ${formatBaht(kpis.totalPaymentFee)} / บริการ ${formatBaht(kpis.totalServiceFee)})`,
      `💸 ยอดเงินโอนสุทธิจริง: ${formatBaht(kpis.actualPayout)} บาท`,
      `📦 ต้นทุนสินค้า+ค่าแพ็กทุกออเดอร์: ${formatBaht(kpis.totalCogs + kpis.totalPacking)} บาท`,
      `✅ กำไรสุทธิที่รับรู้แล้ว: ${formatBaht(kpis.netProfit)} บาท (Margin ${kpis.netMargin.toFixed(1)}% ของยอดขายที่มีรายการโอนแล้ว)`,
      `🔎 กำไรคาดการณ์จากออเดอร์รอโอน: ${formatBaht(kpis.pendingProfitEstimate)} บาท (ยังไม่ใช่ยอดรับเงินจริง)`,
      `🚨 ต้องตามเงิน: ${formatBaht(Math.abs(kpis.discrepancyAmount))} บาท (โดนหักเกิน ${kpis.discrepancyCount} ออเดอร์)`,
      `⏳ ค้างโอน: ${formatBaht(kpis.pendingAmount)} บาท (${kpis.pendingCount} ออเดอร์)`,
      `📦 ออเดอร์ยกเลิก/ตีกลับ: ${kpis.cancelledCount} ออเดอร์`,
      '━━━━━━━━━━━━━━━━━━',
      'คำนวณด้วย ProfitGuard Reconcile (ทำงานบนเครื่อง 100%)',
    ]
    return lines.join('\n')
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(buildSummaryText())
    } catch {
      const ta = document.createElement('textarea')
      ta.value = buildSummaryText()
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function saveSnapshot() {
    const name = periodName.trim() || `งวด ${new Date().toLocaleDateString('th-TH')}`
    const snap: PeriodSnapshot = {
      id: `${Date.now()}`,
      name,
      savedAt: new Date().toISOString(),
      grossSales: kpis.grossSales,
      totalFees: kpis.totalFees,
      actualPayout: kpis.actualPayout,
      totalCost: kpis.totalCogs + kpis.totalPacking,
      netProfit: kpis.netProfit,
      netMargin: kpis.netMargin,
      pendingProfitEstimate: kpis.pendingProfitEstimate,
      profitModelVersion: 2,
      discrepancyAmount: kpis.discrepancyAmount,
      pendingAmount: kpis.pendingAmount,
      orderCount: orders.length,
    }
    const next = [snap, ...history].slice(0, 50)
    setHistory(next)
    saveHistory(next)
    setPeriodName('')
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function deleteSnapshot(id: string) {
    const next = history.filter((h) => h.id !== id)
    setHistory(next)
    saveHistory(next)
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">ส่งออกรายงานพร้อมใช้</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          ไฟล์ Excel จะถูกสร้างบนเครื่องคุณทันที — ไม่มีการอัปโหลดไปเซิร์ฟเวอร์ใด ๆ
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <FileDown size={18} />
            ดาวน์โหลด Excel 4 แผ่นงาน (.xlsx)
          </button>
          <button
            type="button"
            onClick={copySummary}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-white px-5 py-2.5 text-sm font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
            {copied ? 'คัดลอกแล้ว!' : 'คัดลอกสรุปยอดส่งแชต/บัญชี'}
          </button>
        </div>
        <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          {buildSummaryText()}
        </pre>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <History size={18} className="text-emerald-600" />
          บันทึกประวัติงวดในเครื่อง
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          ตั้งชื่องวดนี้ (เช่น "Shopee รอบ 1-15 ธ.ค.") แล้วบันทึกเพื่อเปรียบเทียบยอดย้อนหลัง
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={periodName}
            onChange={(e) => setPeriodName(e.target.value)}
            placeholder="ชื่องวด เช่น Shopee รอบ 1-15 ธ.ค."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={saveSnapshot}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2 text-sm font-bold text-white shadow-sm transition ${
              saved ? 'bg-emerald-500' : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {saved ? <Check size={16} /> : <Save size={16} />}
            {saved ? 'บันทึกแล้ว!' : 'บันทึกงวดนี้'}
          </button>
        </div>

        {history.length > 0 && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">ชื่องวด</th>
                  <th className="px-3 py-2 font-semibold">บันทึกเมื่อ</th>
                  <th className="px-3 py-2 text-right font-semibold">ยอดขาย</th>
                  <th className="px-3 py-2 text-right font-semibold">กำไรที่รับรู้แล้ว</th>
                  <th className="px-3 py-2 text-right font-semibold">กำไรคาดการณ์จากออเดอร์ค้าง</th>
                  <th className="px-3 py-2 text-right font-semibold">Margin</th>
                  <th className="px-3 py-2 text-right font-semibold">ต้องตามเงิน</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2 font-semibold text-slate-800">{h.name}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {new Date(h.savedAt).toLocaleString('th-TH')}
                    </td>
                    <td className="px-3 py-2 text-right">{formatBaht(h.grossSales)}</td>
                    <td
                      className={`px-3 py-2 text-right font-bold ${
                        h.profitModelVersion === 2
                          ? h.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {h.profitModelVersion === 2 ? formatBaht(h.netProfit) : 'สูตรเดิม'}
                    </td>
                    <td className="px-3 py-2 text-right text-amber-700">
                      {h.profitModelVersion === 2 ? formatBaht(h.pendingProfitEstimate ?? 0) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {h.profitModelVersion === 2 ? `${h.netMargin.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-amber-600">
                      {formatBaht(Math.abs(h.discrepancyAmount) + h.pendingAmount)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => deleteSnapshot(h.id)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="ลบรายการ"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {history.length === 0 && (
          <p className="mt-3 text-center text-xs text-slate-400">ยังไม่มีประวัติงวดที่บันทึกไว้</p>
        )}
      </section>

      <p className="text-center text-xs text-slate-400">
        ข้อมูลทั้งหมดถูกประมวลผลและจัดเก็บในเครื่องของคุณเท่านั้น · ค่าแพ็กที่ใช้: {formatBaht(vaultPacking)} บาท/ออเดอร์
      </p>
    </div>
  )
}
