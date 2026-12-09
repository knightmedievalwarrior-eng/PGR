import { useMemo, useState } from 'react'
import { FileSpreadsheet, AlertTriangle, ScanLine, FileWarning } from 'lucide-react'
import { Dropzone } from './Dropzone'
import {
  ORDER_FIELDS,
  INCOME_FIELDS,
  autoMap,
  cleanAndBuild,
  validateMapping,
  type CleanResult,
  type FieldDef,
} from '../lib/mapper'
import { parseFile, reparseWithSheet } from '../lib/parse'
import { generateMockData, mockToCsv } from '../lib/mock'
import type { FieldMapping, ParsedFile } from '../lib/types'

export interface Step1Output {
  orders: CleanResult['orders']
  incomes: CleanResult['incomes']
  hasIncomeFile: boolean
  orderFileName: string
  incomeFileName: string
  platform: string
  orderResult: CleanResult
  incomeResult: CleanResult | null
  orderFile: ParsedFile
  incomeFile: ParsedFile | null
  orderMapping: FieldMapping[]
  incomeMapping: FieldMapping[]
}

export default function Step1({
  onDone,
}: {
  onDone: (d: Step1Output) => void
}) {
  const [orderFile, setOrderFile] = useState<ParsedFile | null>(null)
  const [incomeFile, setIncomeFile] = useState<ParsedFile | null>(null)
  const [orderRaw, setOrderRaw] = useState<File | null>(null)
  const [incomeRaw, setIncomeRaw] = useState<File | null>(null)
  const [orderMapping, setOrderMapping] = useState<FieldMapping[]>([])
  const [incomeMapping, setIncomeMapping] = useState<FieldMapping[]>([])
  const [orderLowConf, setOrderLowConf] = useState(false)
  const [incomeLowConf, setIncomeLowConf] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [acknowledgeSkippedRows, setAcknowledgeSkippedRows] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  async function applyParsed(f: File, parsed: ParsedFile, kind: 'order' | 'income') {
    if (parsed.rows.length === 0) {
      setError(`ไฟล์ "${f.name}" ไม่พบข้อมูล — ลองตรวจสอบว่าเป็นไฟล์รายงานจริงจากแพลตฟอร์ม`)
      return
    }
    const { mapping, lowConfidenceFields } =
      kind === 'order'
        ? autoMap(parsed.headers, ORDER_FIELDS)
        : autoMap(parsed.headers, INCOME_FIELDS)
    if (kind === 'order') {
      setOrderFile(parsed)
      setOrderRaw(f)
      setOrderMapping(mapping)
      setOrderLowConf(lowConfidenceFields.length > 0)
    } else {
      setIncomeFile(parsed)
      setIncomeRaw(f)
      setIncomeMapping(mapping)
      setIncomeLowConf(lowConfidenceFields.length > 0)
    }
    setAcknowledgeSkippedRows(false)
    setConfirmed(false)
  }

  async function handleFile(f: File, kind: 'order' | 'income') {
    setError(null)
    setParsing(true)
    setProgress(0)
    if (kind === 'order') {
      setOrderFile(null)
      setOrderMapping([])
    } else {
      setIncomeFile(null)
      setIncomeMapping([])
    }
    setAcknowledgeSkippedRows(false)
    setConfirmed(false)
    try {
      const parsed = await parseFile(f, setProgress)
      await applyParsed(f, parsed, kind)
    } catch {
      setError('ไม่สามารถอ่านไฟล์ได้ — รองรับเฉพาะ .xlsx และ .csv เท่านั้น')
    }
    setParsing(false)
  }

  async function changeSheet(kind: 'order' | 'income', sheetName: string) {
    const f = kind === 'order' ? orderRaw : incomeRaw
    if (!f) return
    setParsing(true)
    setProgress(0)
    try {
      const parsed = await reparseWithSheet(f, sheetName)
      await applyParsed(f, parsed, kind)
    } catch {
      setError('ไม่สามารถอ่าน Sheet นี้ได้')
    }
    setParsing(false)
  }

  function loadMock() {
    setError(null)
    const mock = generateMockData()
    const orderCsv = mockToCsv(mock.orderRows, Object.keys(mock.orderRows[0]))
    const incomeCsv = mockToCsv(mock.incomeRows, Object.keys(mock.incomeRows[0]))
    const of = new File([orderCsv], 'ตัวอย่าง-Shopee-Order.all.csv', { type: 'text/csv' })
    const inf = new File([incomeCsv], 'ตัวอย่าง-Shopee-Income.csv', { type: 'text/csv' })
    handleFile(of, 'order').then(() => handleFile(inf, 'income'))
  }

  const orderMappingValidation = orderFile
    ? validateMapping(ORDER_FIELDS, orderMapping, orderFile.headers)
    : null
  const incomeMappingValidation = incomeFile
    ? validateMapping(INCOME_FIELDS, incomeMapping, incomeFile.headers)
    : null
  const orderResult = useMemo(
    () => orderFile && orderMappingValidation?.valid
      ? cleanAndBuild(orderFile, orderMapping, 'order')
      : null,
    [orderFile, orderMapping, orderMappingValidation?.valid],
  )
  const incomeResult = useMemo(
    () => incomeFile && incomeMappingValidation?.valid
      ? cleanAndBuild(incomeFile, incomeMapping, 'income')
      : null,
    [incomeFile, incomeMapping, incomeMappingValidation?.valid],
  )
  const hasRejectedRows = Boolean(
    (orderResult && orderResult.skippedRows + orderResult.invalidRows > 0) ||
    (incomeResult && incomeResult.skippedRows + incomeResult.invalidRows > 0),
  )
  const canConfirm = Boolean(
    orderFile &&
    orderMappingValidation?.valid &&
    orderResult &&
    orderResult.acceptedRows > 0 &&
    (!incomeFile || (incomeMappingValidation?.valid && incomeResult && incomeResult.acceptedRows > 0)) &&
    (!hasRejectedRows || acknowledgeSkippedRows) &&
    !parsing,
  )

  function proceed() {
    if (!orderFile || !canConfirm || !orderResult) return
    onDone({
      orders: orderResult.orders,
      incomes: incomeResult?.incomes ?? [],
      hasIncomeFile: incomeFile !== null,
      orderFileName: orderFile.fileName,
      incomeFileName: incomeFile?.fileName ?? '',
      platform: orderFile.detectedPlatform,
      orderResult,
      incomeResult,
      orderFile,
      incomeFile,
      orderMapping,
      incomeMapping,
    })
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileSpreadsheet size={18} className="text-emerald-600" />
              นำเข้าไฟล์รายงานจากแพลตฟอร์ม
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              รองรับ .xlsx และ .csv — ไฟล์ถูกประมวลผลใน Browser ของคุณ และไม่ถูกส่งไปเซิร์ฟเวอร์
            </p>
          </div>
          <button
            type="button"
            onClick={loadMock}
            disabled={parsing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
          >
            โหลดข้อมูลตัวอย่าง
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Dropzone
            label="ไฟล์คำสั่งซื้อ (Order Report / Order.all)"
            hint="จำเป็น — ไฟล์รายการคำสั่งซื้อจากแพลตฟอร์ม"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'order')}
            fileLabel={orderFile?.fileName ?? null}
            onClear={() => {
              setOrderFile(null)
              setOrderRaw(null)
              setOrderMapping([])
              setConfirmed(false)
            }}
            disabled={parsing}
          />
          <Dropzone
            label="ไฟล์สรุปรายได้/ยอดโอน (Income / Settlement)"
            hint="ไม่บังคับ — ถ้ามี ระบบจะกระทบยอดกับยอดโอนจริงให้"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'income')}
            fileLabel={incomeFile?.fileName ?? null}
            onClear={() => {
              setIncomeFile(null)
              setIncomeRaw(null)
              setIncomeMapping([])
              setConfirmed(false)
            }}
            disabled={parsing}
          />
        </div>

        <p className="mt-3 text-xs text-slate-500">
          ไฟล์เสริม: Bank Statement / ไฟล์ต้นทุน SKU ยังไม่จำเป็นในขั้นตอนนี้ — ต้นทุน SKU จะให้กรอกในขั้นถัดไป
        </p>

        {parsing && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-600">
              <span>กำลังอ่านและสแกนไฟล์…</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}
      </section>

      {orderFile && orderMappingValidation && (
        <FileScanPanel
          title="ผลสแกนไฟล์ — คำสั่งซื้อ"
          file={orderFile}
          sheetNames={orderFile.sheetNames}
          activeSheet={orderFile.sheetName}
          onSheetChange={(s) => changeSheet('order', s)}
        />
      )}

      {orderFile && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            จับคู่คอลัมน์ — ไฟล์คำสั่งซื้อ
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              {orderFile.detectedPlatform} · {orderFile.rows.length.toLocaleString('th-TH')} แถวข้อมูล
            </span>
          </h2>
          {orderLowConf && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <FileWarning size={14} className="mt-0.5 flex-shrink-0" />
              มีการจับคู่ที่ความมั่นใจไม่สูง — ตรวจคอลัมน์ที่ระบุ "ความมั่นใจกลาง/ต่ำ" ให้แน่ใจก่อนใช้คำนวณ
            </div>
          )}
          <MappingTable
            headers={orderFile.headers}
            rows={orderFile.rows}
            mapping={orderMapping}
            fields={ORDER_FIELDS}
            onChange={(field, col) => {
              setAcknowledgeSkippedRows(false)
              setConfirmed(false)
              setOrderMapping((prev) =>
                prev.map((m) => (m.field === field ? { ...m, column: col, confidence: col ? 'medium' : 'none' } : m)),
              )
            }}
          />
          <MappingReadiness
            title="ไฟล์คำสั่งซื้อ"
            validation={orderMappingValidation}
            result={orderResult}
          />
        </section>
      )}

      {incomeFile && incomeMappingValidation && (
        <>
          <FileScanPanel
            title="ผลสแกนไฟล์ — ยอดโอน"
            file={incomeFile}
            sheetNames={incomeFile.sheetNames}
            activeSheet={incomeFile.sheetName}
            onSheetChange={(s) => changeSheet('income', s)}
          />
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
            <h2 className="text-base font-bold text-slate-900">
              จับคู่คอลัมน์ — ไฟล์ยอดโอน
              <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                {incomeFile.detectedPlatform} · {incomeFile.rows.length.toLocaleString('th-TH')} แถวข้อมูล
              </span>
            </h2>
            {incomeLowConf && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <FileWarning size={14} className="mt-0.5 flex-shrink-0" />
                มีการจับคู่ที่ความมั่นใจไม่สูง — ตรวจคอลัมน์ที่ระบุให้แน่ใจก่อนใช้คำนวณ
              </div>
            )}
            <MappingTable
              headers={incomeFile.headers}
              rows={incomeFile.rows}
              mapping={incomeMapping}
              fields={INCOME_FIELDS}
              onChange={(field, col) => {
                setAcknowledgeSkippedRows(false)
                setConfirmed(false)
                setIncomeMapping((prev) =>
                  prev.map((m) => (m.field === field ? { ...m, column: col, confidence: col ? 'medium' : 'none' } : m)),
                )
              }}
            />
            <MappingReadiness
              title="ไฟล์ยอดโอน"
              validation={incomeMappingValidation}
              result={incomeResult}
            />
          </section>
        </>
      )}

      {orderFile && !incomeFile && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          ยังไม่ได้เลือกไฟล์ยอดโอน — ระบบจะแสดงเฉพาะ "กำไรคาดการณ์" และจัดออเดอร์เป็นรอเข้ารอบ Settlement จนกว่าจะมีไฟล์นี้
        </div>
      )}

      {orderFile && orderResult && canConfirm && (
        <section className="rounded-xl border-2 border-emerald-300 bg-emerald-50/50 p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">ตรวจก่อนคำนวณ</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
            <PreviewStat label="Order ที่จะนำเข้า" value={orderResult.acceptedRows.toLocaleString('th-TH')} />
            <PreviewStat label="Order ID ไม่ซ้ำ" value={orderResult.uniqueOrderIds.toLocaleString('th-TH')} />
            <PreviewStat label="แถวที่จะถูกข้าม" value={(orderResult.skippedRows + (incomeResult?.skippedRows ?? 0)).toLocaleString('th-TH')} tone={orderResult.skippedRows ? 'warn' : undefined} />
            <PreviewStat label="แถว invalid" value={(orderResult.invalidRows + (incomeResult?.invalidRows ?? 0)).toLocaleString('th-TH')} tone={orderResult.invalidRows ? 'bad' : undefined} />
            <PreviewStat label="ยอดขายรวมก่อนคำนวณ" value={`${orderResult.totalSales.toLocaleString('th-TH', { maximumFractionDigits: 2 })} ฿`} />
            <PreviewStat label="ยอด payout รวมก่อนคำนวณ" value={`${(incomeResult?.totalPayout ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })} ฿`} />
            {(incomeResult?.duplicateOrderIds.length ?? 0) > 0 && (
              <PreviewStat label="ID ที่มีรายการโอนซ้ำ" value={incomeResult!.duplicateOrderIds.length.toLocaleString('th-TH')} tone="warn" />
            )}
          </div>

          {hasRejectedRows && (
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <input
                type="checkbox"
                checked={acknowledgeSkippedRows}
                onChange={(e) => setAcknowledgeSkippedRows(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-600"
              />
              <span>
                ฉันตรวจสอบสรุปแล้ว และยอมรับว่าแถวที่ข้ามหรือข้อมูลไม่ครบจะไม่ถูกรวมในการคำนวณ
              </span>
            </label>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setConfirmed(true)
                proceed()
              }}
              disabled={confirmed}
              className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {confirmed ? 'ยืนยันแล้ว — กำลังไปขั้นตอนถัดไป…' : 'ใช้ข้อมูลชุดนี้คำนวณ →'}
            </button>
          </div>
        </section>
      )}

      {orderFile && !canConfirm && !parsing && (
        <p className="text-right text-xs text-rose-700">
          {orderMappingValidation && !orderMappingValidation.valid
            ? 'จับคู่คอลัมน์คำสั่งซื้อที่จำเป็นให้ครบก่อน'
            : !orderResult || orderResult.acceptedRows === 0
              ? 'ไม่พบแถวคำสั่งซื้อที่ใช้คำนวณได้ — ตรวจไฟล์หรือการจับคู่'
              : incomeFile && incomeMappingValidation && !incomeMappingValidation.valid
                ? 'จับคู่คอลัมน์ที่จำเป็นของไฟล์ยอดโอนให้ครบ หรือเอาไฟล์นี้ออก'
                : incomeFile && incomeResult?.acceptedRows === 0
                  ? 'ไม่พบแถว payout ที่ใช้ได้ — แก้ไฟล์หรือเอาไฟล์ยอดโอนออก'
                  : 'ตรวจสอบข้อมูลก่อนดำเนินการต่อ'}
        </p>
      )}
    </div>
  )
}

function FileScanPanel({
  title,
  file,
  sheetNames,
  activeSheet,
  onSheetChange,
}: {
  title: string
  file: ParsedFile
  sheetNames: string[]
  activeSheet: string
  onSheetChange: (s: string) => void
}) {
  const scan = file.scan
  const confLabel = { high: 'สูง', medium: 'กลาง', low: 'ต่ำ' }[scan.headerConfidence]
  const confCls = {
    high: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    medium: 'bg-amber-50 text-amber-700 ring-amber-200',
    low: 'bg-rose-50 text-rose-700 ring-rose-200',
  }[scan.headerConfidence]
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <ScanLine size={18} className="text-emerald-600" />
        {title}
      </h2>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <ScanStat label="ชื่อไฟล์" value={file.fileName} />
        <ScanStat label="ชนิดไฟล์" value={file.fileName.toLowerCase().endsWith('.csv') ? 'CSV' : 'Excel (XLSX)'} />
        <ScanStat label="จำนวน Sheet" value={String(scan.sheetCount)} />
        <ScanStat
          label="Sheet ที่ใช้"
          value={
            sheetNames.length > 1 ? (
              <select
                value={activeSheet}
                onChange={(e) => onSheetChange(e.target.value)}
                className="mt-1 w-full max-w-[180px] rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {sheetNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            ) : (
              activeSheet
            )
          }
        />
        <ScanStat label="แถวที่คิดว่าเป็น Header" value={`แถวที่ ${scan.headerRowNumber}`} />
        <ScanStat
          label="ความมั่นใจของ Header"
          value={<span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${confCls}`}>{confLabel}</span>}
        />
        <ScanStat label="แถวข้อมูล" value={scan.dataRowCount.toLocaleString('th-TH')} />
        <ScanStat label="แถวว่าง/ถูกข้าม" value={scan.emptySkippedRows.toLocaleString('th-TH')} />
      </div>

      {scan.duplicateColumns.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          คอลัมน์ชื่อซ้ำ: {scan.duplicateColumns.join(', ')} — ระบบตั้งชื่อใหม่ให้ไม่ซ้ำแล้ว แต่ตรวจว่าหมายถึงข้อมูลเดียวกันหรือไม่
        </div>
      )}
      {scan.suspiciousColumns.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-semibold">คอลัมน์ที่มีปัญหาอาจส่งผลต่อการคำนวณ:</p>
          <ul className="mt-1 list-inside list-disc">
            {scan.suspiciousColumns.map((s) => (
              <li key={s.column}>
                “{s.column}”: {s.issues.join(' · ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {scan.warnings.length > 0 && (
        <ul className="mt-2 list-inside list-disc text-xs text-slate-600">
          {scan.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {scan.headerConfidence !== 'high' && (
        <p className="mt-3 text-xs text-amber-700">
          ระบบไม่มั่นใจว่าแถว Header ถูกต้อง — เปิดไฟล์ต้นฉบับเทียบก่อนกดใช้ข้อมูลชุดนี้คำนวณ
        </p>
      )}
    </section>
  )
}

function ScanStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-sm font-semibold text-slate-800">{value}</div>
    </div>
  )
}

function PreviewStat({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'bad' }) {
  const color =
    tone === 'bad' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-emerald-800'
  return (
    <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-base font-bold ${color}`}>{value}</div>
    </div>
  )
}

function MappingTable({
  headers,
  rows,
  mapping,
  fields,
  onChange,
}: {
  headers: string[]
  rows: ParsedFile['rows']
  mapping: FieldMapping[]
  fields: FieldDef[]
  onChange: (field: FieldMapping['field'], col: string | null) => void
}) {
  const confBadge = {
    high: { label: 'ความมั่นใจสูง', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    medium: { label: 'ความมั่นใจกลาง', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    low: { label: 'ความมั่นใจต่ำ', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
    none: { label: 'ยังไม่จับคู่', cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-semibold">ข้อมูลที่ระบบต้องใช้</th>
            <th className="px-3 py-2 font-semibold">คอลัมน์จากไฟล์</th>
            <th className="px-3 py-2 font-semibold">เหตุผลการจับคู่</th>
            <th className="px-3 py-2 font-semibold">ตัวอย่างค่า</th>
            <th className="px-3 py-2 font-semibold">ความมั่นใจ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {fields.map((fd) => {
            const m = mapping.find((x) => x.field === fd.field)
            const required = fd.hint === 'จำเป็น'
            const ok = !!m?.column
            const samples = m?.column
              ? rows.slice(0, 4).map((r) => String(r[m.column!] ?? '').trim()).filter(Boolean)
              : []
            const badge = confBadge[m?.confidence ?? 'none']
            return (
              <tr key={fd.field}>
                <td className="px-3 py-2">
                  <span className="font-medium text-slate-800">{fd.label}</span>
                  <span
                    className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      required ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {fd.hint}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <select
                    value={m?.column ?? ''}
                    onChange={(e) => onChange(fd.field, e.target.value || null)}
                    className="w-full max-w-xs rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="">— ไม่ใช้ —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 text-xs text-slate-500">
                  {ok ? `จับกับคำว่า “${m?.matchedKeyword ?? 'ที่ผู้ใช้เลือก'}”` : '—'}
                </td>
                <td className="px-3 py-2 text-xs text-slate-600">
                  {samples.length > 0 ? samples.join(' · ') : '—'}
                </td>
                <td className="px-3 py-2">
                  {ok ? (
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  ) : required ? (
                    <span className="text-xs font-semibold text-rose-600">ต้องระบุ</span>
                  ) : (
                    <span className="text-xs text-slate-400">ข้ามได้</span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function MappingReadiness({
  title,
  validation,
  result,
}: {
  title: string
  validation: ReturnType<typeof validateMapping> | null
  result: CleanResult | null
}) {
  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      {!validation?.valid ? (
        <div role="alert" className="text-rose-800">
          <p className="font-semibold">{title}: ยังไม่พร้อมคำนวณ</p>
          <ul className="mt-1 list-inside list-disc text-xs">
            {(validation?.issues ?? ['ยังไม่มีผลตรวจสอบคอลัมน์']).map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : !result ? (
        <p className="text-xs text-slate-600">จับคู่คอลัมน์ครบแล้ว กำลังตรวจข้อมูลแถว…</p>
      ) : (
        <>
          <p className={`font-semibold ${result.acceptedRows > 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
            {title}: {result.acceptedRows > 0 ? 'ตรวจข้อมูลแล้ว' : 'ไม่มีแถวที่พร้อมใช้'}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <SummaryCount label="แถวทั้งหมด" value={result.totalRows} />
            <SummaryCount label="ใช้ได้" value={result.acceptedRows} tone="good" />
            <SummaryCount label="ข้าม: ไม่มี Order ID" value={result.skippedRows} tone={result.skippedRows ? 'warn' : 'neutral'} />
            <SummaryCount label="ไม่ผ่าน: ค่าจำเป็นผิดรูปแบบ" value={result.invalidRows} tone={result.invalidRows ? 'bad' : 'neutral'} />
          </div>
          {result.duplicateOrderIds.length > 0 && (
            <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
              พบ Order ID ปรากฏซ้ำ {result.duplicateOrderIds.length.toLocaleString('th-TH')} รายการ —
              ระบบจะรวมเป็นออเดอร์เดียว ตรวจว่าไม่ใช่การนำเข้าไฟล์ซ้ำ
            </p>
          )}
          {result.rowIssues.length > 0 && (
            <details className="mt-3 text-xs text-slate-700">
              <summary className="cursor-pointer font-semibold">
                ดูตัวอย่างแถวที่ไม่ถูกนำเข้า ({Math.min(5, result.rowIssues.length)} จาก {result.rowIssues.length})
              </summary>
              <ul className="mt-2 space-y-1 pl-4">
                {result.rowIssues.slice(0, 5).map((item) => (
                  <li key={item.rowNumber}>
                    แถวที่ {item.rowNumber} ของ Sheet: {item.issues.join(' · ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {result.acceptedRows === 0 && (
            <p className="mt-2 text-xs text-rose-700">
              แก้การจับคู่หรือเลือกไฟล์ที่มีข้อมูลใช้ได้ก่อนคำนวณ
            </p>
          )}
        </>
      )}
    </div>
  )
}

function SummaryCount({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: number
  tone?: 'neutral' | 'good' | 'warn' | 'bad'
}) {
  const color = {
    neutral: 'text-slate-800',
    good: 'text-emerald-700',
    warn: 'text-amber-700',
    bad: 'text-rose-700',
  }[tone]
  return (
    <div className="rounded-md bg-white px-2.5 py-2">
      <div className={`text-lg font-bold ${color}`}>{value.toLocaleString('th-TH')}</div>
      <div className="text-slate-500">{label}</div>
    </div>
  )
}
