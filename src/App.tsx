import { useEffect, useState } from 'react'
import Header from './components/Header'
import Stepper from './components/Stepper'
import Step1, { type Step1Output } from './components/Step1'
import Step2 from './components/Step2'
import Step3 from './components/Step3'
import Step4, { type ReviewRecord } from './components/Step4'
import Step5 from './components/Step5'
import { reconcile, computeKpis } from './lib/reconcile'
import { loadReviews, saveReviews, loadVault } from './lib/storage'
import type { Kpis, ReconciledOrder, ReviewState, SkuVault } from './lib/types'

const STEPS = [
  { id: 1, title: 'นำเข้าไฟล์ & จับคู่คอลัมน์' },
  { id: 2, title: 'ต้นทุนสินค้า SKU' },
  { id: 3, title: 'ผลการกระทบยอด' },
  { id: 4, title: 'ต้องตรวจอะไรบ้าง' },
  { id: 5, title: 'ส่งออกรายงาน' },
]

interface Session {
  step1: Step1Output
  reconciled: ReconciledOrder[]
  kpis: Kpis
  orphanIncomes: ReturnType<typeof reconcile>['orphanIncomes']
  invalidRows: Array<{ rowNumber: number; issues: string[] }>
}

export default function App() {
  const [current, setCurrent] = useState(1)
  const [step1Data, setStep1Data] = useState<Step1Output | null>(null)
  const [vault, setVault] = useState<SkuVault>(() => loadVault())
  const [reviews, setReviews] = useState<Record<string, ReviewState>>(() => loadReviews())
  const [session, setSession] = useState<Session | null>(null)

  // Rebuild the session when reviews change so Step4/5 stay in sync after refresh
  useEffect(() => {
    if (step1Data) {
      setSession(buildSession(step1Data, vault, reviews))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviews])

  const maxReached = session ? 5 : step1Data ? 2 : 1

  function buildSession(
    data: Step1Output,
    v: SkuVault,
    reviewMap: Record<string, ReviewState>,
  ): Session {
    const c: Record<string, number> = {}
    for (const [sku, e] of Object.entries(v.costs)) c[sku] = (e as { cost: number }).cost
    const result = reconcile(
      data.orders,
      data.incomes,
      c,
      v.packingCost,
      data.hasIncomeFile,
    )
    const reconciled = result.orders.map((o) => ({
      ...o,
      reviewState: reviewMap[o.orderId] ?? { reviewed: false, note: '' },
    }))
    const invalidRows = [
      ...(data.orderResult?.rowIssues ?? []),
      ...(data.incomeResult?.rowIssues ?? []),
    ]
    return {
      step1: data,
      reconciled,
      kpis: computeKpis(reconciled, {
        orphanCount: result.orphanIncomes.length,
        invalidRowCount: invalidRows.length,
      }),
      orphanIncomes: result.orphanIncomes,
      invalidRows,
    }
  }

  function handleStep1Done(data: Step1Output) {
    setStep1Data(data)
    setSession(buildSession(data, vault, reviews))
    setCurrent(2)
  }

  function handleVaultChange(v: SkuVault) {
    setVault(v)
    if (step1Data) setSession(buildSession(step1Data, v, reviews))
  }

  function handleStep2Done() {
    if (step1Data) setSession(buildSession(step1Data, vault, reviews))
    setCurrent(3)
  }

  function handleSetReview(orderId: string, state: ReviewRecord) {
    const next = { ...reviews, [orderId]: state }
    setReviews(next)
    saveReviews(next)
    setSession((s) =>
      s
        ? {
            ...s,
            reconciled: s.reconciled.map((o) =>
              o.orderId === orderId ? { ...o, reviewState: state } : o,
            ),
            kpis: computeKpis(
              s.reconciled.map((o) => (o.orderId === orderId ? { ...o, reviewState: state } : o)),
              {
                orphanCount: s.orphanIncomes.length,
                invalidRowCount: s.invalidRows.length,
              },
            ),
          }
        : s,
    )
  }

  const steps = STEPS.map((s) => ({
    ...s,
    enabled: s.id <= maxReached,
  }))

  return (
    <div className="min-h-screen">
      <Header />
      <Stepper steps={steps} current={current} onSelect={setCurrent} />
      <main className="mx-auto max-w-7xl px-4 py-6">
        {current === 1 && <Step1 onDone={handleStep1Done} />}
        {current === 2 && (
          <Step2
            orders={step1Data?.orders ?? []}
            vault={vault}
            onChange={handleVaultChange}
            onDone={handleStep2Done}
          />
        )}
        {current === 3 && session && (
          <Step3
            orders={session.reconciled}
            kpis={session.kpis}
            onDone={() => setCurrent(4)}
          />
        )}
        {current === 4 && session && (
          <Step4
            orders={session.reconciled}
            orphanIncomes={session.orphanIncomes}
            invalidRows={session.invalidRows}
            onSetReview={handleSetReview}
          />
        )}
        {current === 5 && session && (
          <Step5
            session={{
              orders: session.reconciled,
              kpis: session.kpis,
              orphanIncomes: session.orphanIncomes,
              invalidRows: session.invalidRows,
              step1: session.step1,
            }}
            vaultPacking={vault.packingCost}
          />
        )}
      </main>
    </div>
  )
}
