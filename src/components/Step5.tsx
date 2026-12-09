import { useState } from 'react'
import { FileDown, Copy, Save, History, Trash2, Check, DatabaseBackup } from 'lucide-react'
import * as XLSX from 'xlsx'
import type { Kpis, PeriodSnapshot, ReconciledOrder } from '../lib/types'
import { FORMULA_VERSION, type SkuAllocation } from '../lib/types'
import { formatBaht, skuStats, differenceTypeLabel } from '../lib/reconcile'
import { loadHistory, saveHistory, buildBackup, applyBackup, clearAllLocalData, estimateStorageBytes } from '../lib/storage'
import type { Step1Output } from './Step1'

interface Step5Session {
  orders: ReconciledOrder[]
  kpis: Kpis
  orphanIncomes: Array<{ orderId: string; total: number; sourceRefs: { fileName: string; sheetName: string; rowNumber: number }[] }>
  invalidRows: Array<{ rowNumber: number; issues: string[] }>
  step1: Step1Output
}

export default function Step5({
  session,
  vaultPacking,
}: {
  session: Step5Session
  vaultPacking: number
}) {
  const { orders, kpis, orphanIncomes, invalidRows, step1 } = session
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(false)
  const [periodName, setPeriodName] = useState('')
  const [history, setHistory] = useState<PeriodSnapshot[]>(() => loadHistory())
  const [backupDone, setBackupDone] = useState(false)

  const allocation: SkuAllocation = 'none'
  const skuSummary = skuStats(orders, costMapFrom(orders), allocation)
  const anomalies = orders.filter(
    (o) =>
      o.status === 'discrepancy' ||
      o.status === 'pending' ||
      (o.status !== 'cancelled' && o.netProfit !== null && o.netProfit < 0),
  )

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }

  function csvBlob(lines: string[]): Blob {
    return new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
  }

  function csvEscape(v: unknown): string {
    const s = String(v ?? '')
    return `"${s.replace(/"/g, '""')}"`
  }

  const EXPORT_NOTE = [
    `เวอร์ชันสูตร: ${FORMULA_VERSION}`,
    `ไฟล์ต้นทาง: ${step1.orderFileName}${step1.incomeFileName ? ` + ${step1.incomeFileName}` : ''}`,
    'ข้อจำกัด: ไม่รวมภาษี ค่าแรง ค่าโฆษณนอกไฟล์ และค่าใช้จ่ายอื่น — ตัวเลขคือกำไรจากข้อมูลที่นำเข้าเท่านั้น',
    'สถานะข้อมูล: Fact = พบจากไฟล์, Estimate = คาดการณ์, Missing = ข้อมูลไม่ครบ, Invalid = อ่านไม่ได้',
  ].join('\n')

  function exportExcel() {
    const wb = XLSX.utils.book_new()
    const createdAt = new Date().toLocaleString('th-TH')

    const summary = [
      ['สรุปผลกระทบยอด (ProfitGuard Reconcile)'],
      ['สร้างเมื่อ', createdAt],
      ['เวอร์ชันสูตร', FORMULA_VERSION],
      ['ไฟล์ต้นทาง', step1.orderFileName + (step1.incomeFileName ? ` + ${step1.incomeFileName}` : '')],
      [],
      ['ข้อจำกัดของรายงาน'],
      ['รายงานนี้ไม่รวมภาษี ค่าแรง ค่าโฆษณา และค่าใช้จ่ายอื่นนอกไฟล์ที่นำเข้า'],
      ['กำไรที่แสดงคือ "กำไรจากข้อมูลที่นำเข้า" ไม่ใช่กำไรจริงของธุรกิจทั้งหมด'],
      [],
      ['ยอดขายรวม (จากไฟล์ Order)', kpis.grossSales, 'Fact'],
      ['ค่าธรรมเนียมแพลตฟอร์มรวม', kpis.totalFees, 'Fact'],
      ['ยอดเงินโอนสุทธิจริง (จากไฟล์ Settlement)', kpis.actualPayout, step1.hasIncomeFile ? 'Fact' : 'Missing'],
      ['กำไรจากข้อมูลที่นำเข้า (ต้นทุนครบ)', kpis.realizedProfitCompleteCost, kpis.missingCostOrderCount > 0 ? 'Fact (บางส่วน)' : 'Fact'],
      ['กำไรจากรายการที่ต้นทุนหาย (นับต้นทุน 0 — อย่าใช้ตัดสินใจ)', kpis.realizedProfitMissingCost, kpis.realizedProfitMissingCost ? 'Missing' : '-'],
      ['กำไรคาดการณ์จากออเดอร์รอโอน', kpis.pendingProfitEstimate, 'Estimate'],
      ['Margin (%) ของยอดขายที่โอนแล้ว', Number(kpis.netMargin.toFixed(2))],
      ['เงินที่ต้องตาม (ถูกหักเกิน)', kpis.discrepancyAmount, 'Fact'],
      ['ยอดค้างโอน', kpis.pendingAmount, 'Estimate'],
      [],
      ['จำนวนออเดอร์'],
      ['กระทบยอดตรงกัน', kpis.matchedCount],
      ['ยอดโอนไม่ตรง', kpis.discrepancyCount],
      ['รอโอนเงิน', kpis.pendingCount],
      ['ยกเลิก/ตีกลับ', kpis.cancelledCount],
      ['ขาดทุน (ที่รับรู้แล้ว)', kpis.lossCount],
      ['รายการตรวจแล้ว', `${kpis.reviewedCount}/${orders.length}`],
      [],
      ['หมายเหตุ'],
      [EXPORT_NOTE],
    ]
    const wsSummary = XLSX.utils.aoa_to_sheet(summary)
    wsSummary['!cols'] = [{ wch: 48 }, { wch: 22 }, { wch: 18 }]
    XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปผล')

    const resultRows = orders.map((o) => ({
      'Order ID': o.orderId,
      สถานะ: o.status,
      สาเหตุ: differenceTypeLabel(o.differenceType),
      'ราคาขาย': o.productPrice,
      'ค่าธรรมเนียมรวม': o.totalFees,
      'คาดว่าจะได้รับ': o.expectedPayout,
      โอนจริง: o.actualPayout,
      ส่วนต่าง: o.discrepancy,
      'ต้นทุนรวม': o.totalCost,
      'กำไรที่รับรู้แล้ว': o.netProfit,
      'กำไรคาดการณ์': o.estimatedProfit,
      'ความครบถ้วนของข้อมูล': o.dataCompleteness === 'complete' ? 'ครบ' : 'ต้นทุนไม่ครบ',
      'ตรวจแล้ว': o.reviewState.reviewed ? 'ใช่' : 'ไม่',
      'หมายเหตุผู้ใช้': o.reviewState.note,
    }))
    const wsResults = XLSX.utils.json_to_sheet(
      resultRows.length ? resultRows : [{ 'Order ID': '-', สาเหตุ: 'ไม่มีข้อมูล' }],
    )
    XLSX.utils.book_append_sheet(wb, wsResults, 'ผลกระทบยอด')

    const exceptionRows = anomalies.map((o) => ({
      'Order ID': o.orderId,
      'จำนวนเงินที่ต่าง': o.discrepancy || o.expectedPayout,
      สาเหตุ: differenceTypeLabel(o.differenceType),
      'ตรวจแล้ว': o.reviewState.reviewed ? 'ใช่' : 'ไม่',
      'หมายเหตุ': o.reviewState.note,
    }))
    for (const o of orphanIncomes) {
      exceptionRows.push({
        'Order ID': o.orderId,
        'จำนวนเงินที่ต่าง': o.total,
        สาเหตุ: 'ไม่พบในไฟล์ Order',
        'ตรวจแล้ว': 'ไม่',
        'หมายเหตุ': '',
      })
    }
    const wsExceptions = XLSX.utils.json_to_sheet(
      exceptionRows.length ? exceptionRows : [{ 'Order ID': '-', สาเหตุ: 'ไม่พบรายการที่ต้องตรวจ' }],
    )
    XLSX.utils.book_append_sheet(wb, wsExceptions, 'รายการต้องตรวจ')

    const traceRows = orders.flatMap((o) => {
      const rows: Record<string, string | number>[] = []
      for (const r of o.sourceRefs) {
        rows.push({
          'Order ID': o.orderId,
          'ไฟล์ต้นทาง': r.fileName,
          Sheet: r.sheetName,
          'แถวต้นทาง': r.rowNumber,
          ชนิด: 'Order',
        })
      }
      for (const r of o.matchedIncomeRows) {
        rows.push({
          'Order ID': o.orderId,
          'ไฟล์ต้นทาง': r.fileName,
          Sheet: r.sheetName,
          'แถวต้นทาง': r.rowNumber,
          ชนิด: 'Settlement/Payout',
        })
      }
      return rows
    })
    const wsTrace = XLSX.utils.json_to_sheet(
      traceRows.length ? traceRows : [{ 'Order ID': '-', 'ไฟล์ต้นทาง': 'ไม่มีข้อมูล' }],
    )
    XLSX.utils.book_append_sheet(wb, wsTrace, 'Source Trace')

    const qualityRows: Array<Record<string, string | number>> = invalidRows.map((r) => ({
      ปัญหา: 'แถวอ่านไม่ได้',
      'แถวที่': r.rowNumber,
      รายละเอียด: r.issues.join(' · '),
    }))
    for (const o of orphanIncomes) {
      qualityRows.push({
        ปัญหา: 'รายการโอนไม่พบในไฟล์ Order',
        'แถวที่': o.sourceRefs.map((r) => r.rowNumber).join(', '),
        รายละเอียด: `Order ID ${o.orderId} ยอดรวม ${o.total}`,
      })
    }
    if (kpis.missingCostOrderCount > 0) {
      qualityRows.push({
        ปัญหา: 'ออเดอร์ที่ต้นทุนไม่ครบ',
        'แถวที่': kpis.missingCostOrderCount,
        รายละเอียด: `จำนวน ${kpis.missingCostOrderCount} ออเดอร์ ${kpis.missingCostSkuCount} SKU — กำไรรายการเหล่านี้นับต้นทุน 0 อย่าใช้ตัดสินใจ`,
      })
    }
    const wsQuality = XLSX.utils.json_to_sheet(
      qualityRows.length ? qualityRows : [{ ปัญหา: 'ไม่พบปัญหาคุณภาพข้อมูล' }],
    )
    XLSX.utils.book_append_sheet(wb, wsQuality, 'Data Quality')

    // SKU Profitability — only complete-cost orders
    const completeOrders = orders.filter((o) => o.dataCompleteness === 'complete')
    const skuComplete = skuStats(completeOrders, costMapFrom(orders), allocation)
    const wsSku = XLSX.utils.aoa_to_sheet([
      ['กำไรราย SKU — เฉพาะรายการที่มีข้อมูลต้นทุนครบ'],
      ['วิธีจัดสรร', allocation === 'none' ? 'ไม่จัดสรร — ออเดอร์หลาย SKU ถูกยกเว้น' : allocation === 'byPrice' ? 'จัดสรรตามราคาสินค้า' : 'จัดสรรตามจำนวนชิ้น'],
      ['เวอร์ชันสูตร', FORMULA_VERSION],
      [],
      ['SKU', 'จำนวน (ชิ้น)', 'รายได้', 'ค่าธรรมเนียม', 'ต้นทุนรวม', 'กำไร', 'Margin %'],
      ...(skuComplete.items.length
        ? skuComplete.items.map((s) => [s.sku, s.unitsSold, s.grossRevenue, s.totalFees, s.totalCost, Number(s.netProfit.toFixed(2)), Number(s.marginPct.toFixed(2))])
        : [['-', '', '', '', '', '', 'ยังไม่มีข้อมูลต้นทุนครบ']]),
    ])
    XLSX.utils.book_append_sheet(wb, wsSku, 'กำไรราย SKU (ต้นทุนครบ)')

    XLSX.writeFile(wb, `ProfitGuard-Report-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  function exportFollowUpCsv() {
    const lines = ['Order ID,จำนวนเงินที่ต่าง,สาเหตุ,ตรวจแล้ว,หมายเหตุ,ไฟล์ต้นทาง,แถวต้นทาง']
    for (const o of anomalies) {
      const refs = [...o.sourceRefs, ...o.matchedIncomeRows]
      lines.push(
        [
          csvEscape(o.orderId),
          o.status === 'pending' ? o.expectedPayout : o.discrepancy,
          csvEscape(differenceTypeLabel(o.differenceType)),
          o.reviewState.reviewed ? 'ใช่' : 'ไม่',
          csvEscape(o.reviewState.note),
          csvEscape(refs.map((r) => r.fileName).join('; ')),
          csvEscape(refs.map((r) => `${r.sheetName}:${r.rowNumber}`).join('; ')),
        ].join(','),
      )
    }
    for (const o of orphanIncomes) {
      lines.push(
        [
          csvEscape(o.orderId),
          o.total,
          csvEscape('ไม่พบในไฟล์ Order'),
          'ไม่',
          '""',
          csvEscape(o.sourceRefs.map((r) => r.fileName).join('; ')),
          csvEscape(o.sourceRefs.map((r) => `${r.sheetName}:${r.rowNumber}`).join('; ')),
        ].join(','),
      )
    }
    download(csvBlob(lines), `ต้องตามเงิน-${new Date().toISOString().slice(0, 10)}.csv`)
  }

  function exportInvalidCsv() {
    const lines = ['ประเภท,แถวที่,รายละเอียด']
    for (const r of invalidRows) {
      lines.push(`${csvEscape('แถวอ่านไม่ได้')},${r.rowNumber},${csvEscape(r.issues.join(' · '))}`)
    }
    for (const o of orphanIncomes) {
      lines.push(
        [
          csvEscape('รายการโอนไม่พบในไฟล์ Order'),
          csvEscape(o.sourceRefs.map((r) => r.rowNumber).join('; ')),
          csvEscape(`Order ID ${o.orderId} ยอดรวม ${o.total}`),
        ].join(','),
      )
    }
    download(csvBlob(lines), `invalid-รายการ-${new Date().toISOString().slice(0, 10)}.csv`)
  }

  function exportCleanOrdersCsv() {
    const lines = [
      'Order ID,SKU,ชื่อสินค้า,จำนวน,สถานะ,ราคาขาย,ค่าคอมมิชชั่น,ค่าธรรมเนียมชำระเงิน,ค่าบริการ,ไฟล์ต้นทาง,Sheet,แถวต้นทาง',
    ]
    for (const item of step1.orderResult.orders) {
      lines.push(
        [
          csvEscape(item.orderId),
          csvEscape(item.sku),
          csvEscape(item.productName),
          item.quantity,
          item.productPrice,
          item.commissionFee,
          item.paymentFee,
          item.serviceFee,
          csvEscape(item.sourceRef.fileName),
          csvEscape(item.sourceRef.sheetName),
          item.sourceRef.rowNumber,
        ].join(','),
      )
    }
    download(csvBlob(lines), 'cleaned-orders.csv')
  }

  function exportBackupJson() {
    const backup = buildBackup(vaultRef(), reviewsRef())
    download(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      `profitguard-backup-${new Date().toISOString().slice(0, 10)}.json`,
    )
    setBackupDone(true)
    setTimeout(() => setBackupDone(false), 2000)
  }

  // Reviews come from parent state through the reconciled orders
  function reviewsRef() {
    const map: Record<string, { reviewed: boolean; note: string }> = {}
    for (const o of orders) map[o.orderId] = o.reviewState
    return map
  }
  function vaultRef() {
    try {
      const raw = localStorage.getItem('profitguard_sku_vault_v1')
      return raw ? JSON.parse(raw) : { costs: {}, packingCost: vaultPacking }
    } catch {
      return { costs: {}, packingCost: vaultPacking }
    }
  }

  async function importBackupFile(file: File) {
    const text = await file.text()
    const ok = applyBackup(text, vaultRef())
    if (ok) {
      window.location.reload()
    } else {
      alert('ไม่สามารถอ่านไฟล์สำรองได้ — ตรวจว่าเป็นไฟล์ที่ส่งออกจากระบบนี้')
    }
  }

  function buildSummaryText(): string {
    const lines = [
      'สรุปผลตรวจยอด ProfitGuard Reconcile',
      `ยอดขายรวม: ${formatBaht(kpis.grossSales)} บาท`,
      `ค่าธรรมเนียมแพลตฟอร์มรวม: ${formatBaht(kpis.totalFees)} บาท`,
      `ยอดเงินโอนสุทธิจริง: ${formatBaht(kpis.actualPayout)} บาท`,
      `กำไรจากข้อมูลที่นำเข้า (ต้นทุนครบ): ${formatBaht(kpis.realizedProfitCompleteCost)} บาท`,
      kpis.realizedProfitMissingCost !== 0
        ? `กำไรจากรายการที่ต้นทุนหาย: ${formatBaht(kpis.realizedProfitMissingCost)} บาท (นับต้นทุน 0 — อย่าใช้ตัดสินใจ)`
        : '',
      `กำไรคาดการณ์จากออเดอร์รอโอน: ${formatBaht(kpis.pendingProfitEstimate)} บาท (ยังไม่ใช่ยอดรับเงินจริง)`,
      `เงินที่ต้องตาม: ${formatBaht(Math.abs(kpis.discrepancyAmount))} บาท (${kpis.discrepancyCount} ออเดอร์)`,
      `ค้างโอน: ${formatBaht(kpis.pendingAmount)} บาท (${kpis.pendingCount} ออเดอร์)`,
      `ตรวจแล้ว: ${kpis.reviewedCount}/${orders.length} รายการ`,
      `เวอร์ชันสูตร: ${FORMULA_VERSION}`,
      'ข้อจำกัด: ไม่รวมภาษี ค่าแรง ค่าโฆษณา และค่าใช้จ่ายนอกไฟล์',
    ]
    return lines.filter(Boolean).join('\n')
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
    const hasMissingCost = kpis.missingCostOrderCount > 0
    const snap: PeriodSnapshot = {
      id: `${Date.now()}`,
      name,
      savedAt: new Date().toISOString(),
      grossSales: kpis.grossSales,
      totalFees: kpis.totalFees,
      actualPayout: kpis.actualPayout,
      totalCost: kpis.totalCogs + kpis.totalPacking,
      netProfit: kpis.realizedProfitCompleteCost,
      netMargin: kpis.netMargin,
      pendingProfitEstimate: kpis.pendingProfitEstimate,
      profitModelVersion: 3,
      discrepancyAmount: kpis.discrepancyAmount,
      pendingAmount: kpis.pendingAmount,
      orderCount: orders.length,
      completeness: hasMissingCost ? 'incomplete' : 'complete',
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

  const storageKb = Math.round(estimateStorageBytes() / 1024)

  return (
    <div className="space-y-6">
      {kpis.missingCostOrderCount > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          มีออเดอร์ {kpis.missingCostOrderCount.toLocaleString('th-TH')} รายการที่ยังไม่ได้กรอกต้นทุน —
          กำไรรายการเหล่านี้ถูกแยกไว้ต่างหากและไม่นับเป็น "กำไรจากข้อมูลที่นำเข้า"
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">ส่งออกรายงานพร้อมใช้</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          ไฟล์ถูกสร้างบนเครื่องคุณทันที — ไม่มีการอัปโหลดไปเซิร์ฟเวอร์ใด ๆ
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <FileDown size={18} />
            ดาวน์โหลด Excel (6 แผ่นงาน)
          </button>
          <button
            type="button"
            onClick={exportFollowUpCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-white px-5 py-2.5 text-sm font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
          >
            <FileDown size={18} /> CSV รายการต้องตามเงิน
          </button>
          <button
            type="button"
            onClick={exportInvalidCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <FileDown size={18} /> CSV รายการ invalid/unmatched
          </button>
          <button
            type="button"
            onClick={exportCleanOrdersCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            <FileDown size={18} /> CSV cleaned orders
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
          <DatabaseBackup size={18} className="text-emerald-600" />
          ข้อมูลในเครื่องของคุณ
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          ต้นทุน SKU, สถานะตรวจสอบ, หมายเหตุ และประวัติงวดถูกเก็บในเครื่อง (~{storageKb.toLocaleString('th-TH')} KB)
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportBackupJson}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {backupDone ? <Check size={16} /> : <DatabaseBackup size={16} />}
            {backupDone ? 'สำรองแล้ว' : 'สำรองข้อมูลทั้งหมด (.json)'}
          </button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            นำเข้าไฟล์สำรอง
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importBackupFile(f)
                e.target.value = ''
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('ลบข้อมูลทั้งหมดที่เก็บในเครื่อง? ต้นทุน สถานะตรวจสอบ หมายเหตุ และประวัติงวดจะหายถาวร')) {
                clearAllLocalData()
                window.location.reload()
              }
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
          >
            <Trash2 size={16} /> ล้างข้อมูลทั้งหมดจากเครื่อง
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <History size={18} className="text-emerald-600" />
          บันทึกประวัติงวดในเครื่อง
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          ตั้งชื่องวดนี้แล้วบันทึกเพื่อเปรียบเทียบยอดย้อนหลัง — งวดที่ต้นทุนไม่ครบจะถูกติดป้ายไว้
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
                  <th className="px-3 py-2 text-right font-semibold">กำไร (ต้นทุนครบ)</th>
                  <th className="px-3 py-2 text-right font-semibold">ความครบถ้วน</th>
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
                        h.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {h.profitModelVersion === 3 ? formatBaht(h.netProfit) : 'สูตรเดิม'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {h.completeness === 'incomplete' ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                          ต้นทุนไม่ครบ
                        </span>
                      ) : (
                        <span className="text-emerald-600">ครบ</span>
                      )}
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

function costMapFrom(orders: ReconciledOrder[]): Record<string, number> {
  // Reconstruct the cost map used at reconcile time from per-order data
  const map: Record<string, number> = {}
  for (const o of orders) {
    if (o.unitCost > 0 && o.quantity > 0) {
      // unitCost includes packing? No — unitCost is SKU cost only; approximate per-SKU cost
      const perUnit = o.unitCost / o.quantity
      for (const sku of o.skus) {
        if (map[sku] === undefined) map[sku] = perUnit
      }
    }
  }
  return map
}
