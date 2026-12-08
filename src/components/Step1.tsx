import { useMemo, useState } from 'react'
import { FileSpreadsheet, Sparkles, AlertTriangle } from 'lucide-react'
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
import { parseFile } from '../lib/parse'
import { generateMockData, mockToCsv } from '../lib/mock'
import type { FieldMapping, ParsedFile } from '../lib/types'

export interface Step1Output {
  orders: ReturnType<typeof cleanAndBuild>['orders']
  incomes: ReturnType<typeof cleanAndBuild>['incomes']
  hasIncomeFile: boolean
  orderFileName: string
  incomeFileName: string
  platform: string
}

export default function Step1({
  onDone,
}: {
  onDone: (d: Step1Output) => void
}) {
  const [orderFile, setOrderFile] = useState<ParsedFile | null>(null)
  const [incomeFile, setIncomeFile] = useState<ParsedFile | null>(null)
  const [orderMapping, setOrderMapping] = useState<FieldMapping[]>([])
  const [incomeMapping, setIncomeMapping] = useState<FieldMapping[]>([])
  const [parsing, setParsing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [acknowledgeSkippedRows, setAcknowledgeSkippedRows] = useState(false)

  async function handleFile(f: File, kind: 'order' | 'income') {
    setError(null)
    setParsing(true)
    setProgress(0)
    // Clear the previous file first so a failed replacement cannot be used by mistake.
    if (kind === 'order') {
      setOrderFile(null)
      setOrderMapping([])
    } else {
      setIncomeFile(null)
      setIncomeMapping([])
    }
    setAcknowledgeSkippedRows(false)
    try {
      const parsed = await parseFile(f, setProgress)
      if (parsed.rows.length === 0) {
        setError(`ไฟล์ "${f.name}" ไม่พบข้อมูล — ลองตรวจสอบว่าเป็นไฟล์รายงานจริงจากแพลตฟอร์ม`)
        setParsing(false)
        return
      }
      const mapping =
        kind === 'order'
          ? autoMap(parsed.headers, ORDER_FIELDS)
          : autoMap(parsed.headers, INCOME_FIELDS)
      if (kind === 'order') {
        setOrderFile(parsed)
        setOrderMapping(mapping)
      } else {
        setIncomeFile(parsed)
        setIncomeMapping(mapping)
      }
      setAcknowledgeSkippedRows(false)
    } catch {
      setError('ไม่สามารถอ่านไฟล์ได้ — รองรับเฉพาะ .xlsx และ .csv เท่านั้น')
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
  const canProceed = Boolean(
    orderFile &&
    orderMappingValidation?.valid &&
    orderResult &&
    orderResult.acceptedRows > 0 &&
    (!incomeFile || (incomeMappingValidation?.valid && incomeResult && incomeResult.acceptedRows > 0)) &&
    (!hasRejectedRows || acknowledgeSkippedRows) &&
    !parsing,
  )

  function proceed() {
    if (!orderFile || !canProceed || !orderResult) return
    onDone({
      orders: orderResult.orders,
      incomes: incomeResult?.incomes ?? [],
      hasIncomeFile: incomeFile !== null,
      orderFileName: orderFile.fileName,
      incomeFileName: incomeFile?.fileName ?? '',
      platform: orderFile.detectedPlatform,
    })
  }

  const previewRows = orderFile ? orderFile.rows.slice(0, 5) : []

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
              รองรับ .xlsx และ .csv จาก Shopee, TikTok Shop และ Lazada — ประมวลผลบนเครื่องคุณทั้งหมด
            </p>
          </div>
          <button
            type="button"
            onClick={loadMock}
            disabled={parsing}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
          >
            <Sparkles size={16} />
            โหลดข้อมูลตัวอย่าง (Load Realistic Mock Data)
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Dropzone
            label="ไฟล์คำสั่งซื้อ (Order Report / Order.all)"
            hint="วางไฟล์ที่นี่ หรือคลิกเพื่อเลือก — จำเป็น"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'order')}
            fileLabel={orderFile?.fileName ?? null}
            onClear={() => {
              setOrderFile(null)
              setOrderMapping([])
              setAcknowledgeSkippedRows(false)
            }}
            disabled={parsing}
          />
          <Dropzone
            label="ไฟล์สรุปรายได้/ยอดโอน (Income / Settlement)"
            hint="วางไฟล์ที่นี่ หรือคลิกเพื่อเลือก — ไม่บังคับ"
            accept=".xlsx,.xls,.csv"
            onFile={(f) => handleFile(f, 'income')}
            fileLabel={incomeFile?.fileName ?? null}
            onClear={() => {
              setIncomeFile(null)
              setIncomeMapping([])
              setAcknowledgeSkippedRows(false)
            }}
            disabled={parsing}
          />
        </div>

        {parsing && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-600">
              <span>กำลังประมวลผลไฟล์…</span>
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

      {orderFile && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            จับคู่คอลัมน์อัจฉริยะ — ไฟล์คำสั่งซื้อ
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              ตรวจพบ: {orderFile.detectedPlatform} · {orderFile.rows.length.toLocaleString('th-TH')} แถว
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            ระบบเดาหัวคอลัมน์อัตโนมัติ คุณสามารถเปลี่ยนได้หากแพลตฟอร์มเปลี่ยนเทมเพลต
          </p>
          <MappingTable
            headers={orderFile.headers}
            mapping={orderMapping}
            fields={ORDER_FIELDS}
            onChange={(field, col) => {
              setAcknowledgeSkippedRows(false)
              setOrderMapping((prev) =>
                prev.map((m) => (m.field === field ? { ...m, column: col } : m)),
              )
            }}
          />
          <MappingReadiness
            title="ไฟล์คำสั่งซื้อ"
            validation={orderMappingValidation}
            result={orderResult}
          />
          {previewRows.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    {orderMapping
                      .filter((m) => m.column)
                      .map((m) => (
                        <th key={m.field} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {ORDER_FIELDS.find((f) => f.field === m.field)?.label}
                        </th>
                      ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row, i) => (
                    <tr key={i}>
                      {orderMapping
                        .filter((m) => m.column)
                        .map((m) => (
                          <td key={m.field} className="whitespace-nowrap px-3 py-1.5 text-slate-700">
                            {String(row[m.column!] ?? '')}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {incomeFile && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">
            จับคู่คอลัมน์อัจฉริยะ — ไฟล์สรุปรายได้
            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
              {incomeFile.detectedPlatform} · {incomeFile.rows.length.toLocaleString('th-TH')} แถว
            </span>
          </h2>
          <MappingTable
            headers={incomeFile.headers}
            mapping={incomeMapping}
            fields={INCOME_FIELDS}
            onChange={(field, col) => {
              setAcknowledgeSkippedRows(false)
              setIncomeMapping((prev) =>
                prev.map((m) => (m.field === field ? { ...m, column: col } : m)),
              )
            }}
          />
          <MappingReadiness
            title="ไฟล์ยอดโอน"
            validation={incomeMappingValidation}
            result={incomeResult}
          />
        </section>
      )}

      {orderFile && !incomeFile && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">
          ยังไม่ได้เลือกไฟล์ยอดโอน ระบบจะคำนวณเฉพาะกำไรคาดการณ์และจัดออเดอร์เป็นรอโอน
        </div>
      )}

      {hasRejectedRows && (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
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

      {orderFile && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={proceed}
            disabled={!canProceed}
            className="rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ถัดไป: คลังต้นทุนสินค้า SKU →
          </button>
        </div>
      )}
      {orderFile && !canProceed && !parsing && (
        <p className="text-right text-xs text-rose-700">
          {orderMappingValidation && !orderMappingValidation.valid
            ? 'จับคู่คอลัมน์คำสั่งซื้อที่จำเป็นให้ครบก่อน'
            : !orderResult || orderResult.acceptedRows === 0
              ? 'ไม่พบแถวคำสั่งซื้อที่ใช้คำนวณได้ — ตรวจไฟล์หรือการจับคู่'
              : incomeFile && incomeMappingValidation && !incomeMappingValidation.valid
                ? 'จับคู่คอลัมน์ที่จำเป็นของไฟล์ยอดโอนให้ครบ หรือเอาไฟล์นี้ออก'
                : incomeFile && incomeResult?.acceptedRows === 0
                  ? 'ไม่พบแถว payout ที่ใช้ได้ — แก้ไฟล์หรือเอาไฟล์ยอดโอนออก'
                  : hasRejectedRows && !acknowledgeSkippedRows
                    ? 'ตรวจสรุปแถวและยืนยันก่อนดำเนินการต่อ'
                    : 'ตรวจสอบข้อมูลก่อนดำเนินการต่อ'}
        </p>
      )}
    </div>
  )
}

function MappingTable({
  headers,
  mapping,
  fields,
  onChange,
}: {
  headers: string[]
  mapping: FieldMapping[]
  fields: FieldDef[]
  onChange: (field: FieldMapping['field'], col: string | null) => void
}) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-600">
          <tr>
            <th className="px-3 py-2 font-semibold">ข้อมูลที่ระบบต้องใช้</th>
            <th className="px-3 py-2 font-semibold">คอลัมน์จากไฟล์</th>
            <th className="px-3 py-2 font-semibold">สถานะ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {fields.map((fd) => {
            const m = mapping.find((x) => x.field === fd.field)
            const required = fd.hint === 'จำเป็น'
            const ok = !!m?.column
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
                <td className="px-3 py-2">
                  {ok ? (
                    <span className="text-xs font-semibold text-emerald-600">พร้อมใช้</span>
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
          {result.rowIssues.length > 0 && (
            <details className="mt-3 text-xs text-slate-700">
              <summary className="cursor-pointer font-semibold">
                ดูตัวอย่างแถวที่ไม่ถูกนำเข้า ({Math.min(5, result.rowIssues.length)} จาก {result.rowIssues.length})
              </summary>
              <ul className="mt-2 space-y-1 pl-4">
                {result.rowIssues.slice(0, 5).map((item) => (
                  <li key={item.rowNumber}>
                    แถวข้อมูล {item.rowNumber}: {item.issues.join(' · ')}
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
