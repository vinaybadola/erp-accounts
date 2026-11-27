'use client'
import React, { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, Pencil, FileText, ArrowLeft, CheckCheck, Info, RefreshCw, Loader2 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { enrichOutstandingLedger } from '../helpers/buildOutstandingLedger'
import AggregatedMonthsModal from './AggregatedMonthsModal'
import AdjustmentAmountModal from './OpeningAdjustmentModal'
import { roundUp } from '../../shared/constants'
import { ROUTES } from '@/constants/routes'
import { API_BACKEND_URL } from '@/config/getEnvVariables'
import { usePermissions } from '@/context/PermissionContext'

const fmt = (n) =>
  (n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const normalizeRow = (item) => {
  const monthYear =
    item.monthYear ??
    (item.billingMonth && item.billingYear
      ? `${MONTH_NAMES[(item.billingMonth ?? 1) - 1]}-${item.billingYear}`
      : item.month ?? '–')

  const fmtDate = (iso) => {
    if (!iso) return '–'
    const d = new Date(iso)
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
  }

  return {
    ...item,
    monthYear,
    startDate: item.startDate ?? fmtDate(item.billingStartDate),
    endDate: item.endDate ?? fmtDate(item.billingEndDate),
    basicBill: item.basicAmount ?? item.monthlyBilling ?? item.basicBill ?? 0,
    cgst: item.cgst ?? 0,
    sgst: item.sgst ?? 0,
    igst: item.igst ?? 0,
    basicGst: item.totalPlusGst ?? item.totalWithGst ?? item.basicGst ?? 0,
    miscBill: item.miscPlusGst ?? item.miscSell ?? item.miscBill ?? 0,
    netBilling: item.netBilling ?? 0,
    receiptAmount: item.receiptAmount ?? 0,
    received: item.received ?? item.totalReceived ?? 0,
    creditNotes: item.creditNote ?? item.creditNotes ?? item.totalCreditNotes ?? 0,
    tdsConfirm: item.tdsConf ?? item.tdsConfirm ?? item.tdsConfirmed ?? 0,
    tdsProvision: item.tdsProvision ?? 0,
    totalBalance: item.totalBalance ?? item.balance ?? 0,
    remainingAdj: item.remainingAdjustment ?? item.remainingAdj ?? item.remaining ?? item.totalBalance ?? 0,
    billingDays: item.billingDays ?? item.days ?? '–',
    billIds: item.billIds ?? [],
    aggregatedMonths: item.aggregatedMonths ?? [],
    runningOutstanding: item.runningOutstanding ?? 0,
    outstandingAfterAdjustment: item.outstandingAfterAdjustment ?? 0,
  }
}

const DaysCell = ({ item }) => {
  const [open, setOpen] = useState(false)
  const hasAggregated = item.aggregatedMonths && item.aggregatedMonths.length > 1

  return (
    <td className="px-3 py-3 text-center font-bold text-slate-700">
      <div className="inline-flex items-center justify-center gap-1">
        <span>{item.billingDays}</span>
        {hasAggregated && (
          <>
            <button
              type="button"
              title="View aggregated months breakdown"
              onClick={() => setOpen(true)}
              className="p-0.5 text-orange-400 hover:text-orange-600 transition-colors"
            >
              <Info className="w-3.5 h-3.5" />
            </button>


            {open && (
              <AggregatedMonthsModal
                aggregatedMonths={item.aggregatedMonths}
                monthYear={item.monthYear}
                totalDays={item.billingDays}
                onClose={() => setOpen(false)}
              />
            )}
          </>
        )}
      </div>
    </td>
  )
}

export const LEDGER_COLUMNS = [
  { id: 'month', label: <> Billing <br /> Month </>, align: 'left', order: 1 },
  { id: 'days', label: 'Days', align: 'center', order: 2 },
  { id: 'period', label: 'Period', align: 'left', order: 3 },
  { id: 'basicBill', label: 'Basic Bill', align: 'right', order: 4 },
  { id: 'cgst', label: 'CGST (9%)', align: 'right', order: 5 },
  { id: 'sgst', label: 'SGST (9%)', align: 'right', order: 6 },
  { id: 'igst', label: 'IGST (18%)', align: 'right', order: 7 },
  { id: 'basicGst', label: 'Basic + GST', align: 'right', order: 8 },
  { id: 'miscBill', label: 'Misc+GST Bill', align: 'right', order: 9 },
  { id: 'netBilling', label: 'Net Billing', align: 'right', order: 18 },
  { id: 'receiptAmount', label: 'Receipt Amount', align: 'right', order: 19 },
  { id: 'received', label: 'Received', align: 'right', order: 10 },
  { id: 'creditNotes', label: 'Credit Notes', align: 'right', order: 11 },
  { id: 'tdsConfirm', label: 'TDS Conf', align: 'right', order: 12 },
  { id: 'tdsProvision', label: 'TDS Prov', align: 'right', order: 13 },
  { id: 'runningOutstanding', label: <> Running <br /> Outstanding </>, align: 'right', order: 15 },
  { id: 'outstandingAfterAdjustment', label: <> Outstanding <br /> After Adjustment </>, align: 'right', order: 16 },
  { id: 'actions', label: 'Actions', align: 'center', order: 20 },
]

const renderRowCell = (id, item, router, userData) => {
  const currentLoginEmployee = userData?.employeeCode;

  const EMPLOYEES_EXCLUDED_FROM_EDIT_LEDGER = [
    "GTEL271",
    "HWIBRO177"
  ]

  const isEmployeeExcluded = EMPLOYEES_EXCLUDED_FROM_EDIT_LEDGER.includes(currentLoginEmployee);

  switch (id) {
    case 'month':
      return (
        <td key={id} className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">
          {item.monthYear}
        </td>
      )

    case 'days':
      return null // handled separately by DaysCell

    case 'period':
      return (
        <td key={id} className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">
          <div>{item.startDate}</div>
          <div>{item.endDate}</div>
        </td>
      )

    case 'basicBill':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-slate-800">
          ₹{fmt(item.basicBill)}
        </td>
      )

    case 'cgst':
      return (
        <td key={id} className="px-3 py-3 text-right text-slate-600">
          {item.cgst > 0 ? `₹${fmt(item.cgst)}` : <span className="text-slate-300">₹0.00</span>}
        </td>
      )

    case 'sgst':
      return (
        <td key={id} className="px-3 py-3 text-right text-slate-600">
          {item.sgst > 0 ? `₹${fmt(item.sgst)}` : <span className="text-slate-300">₹0.00</span>}
        </td>
      )

    case 'igst':
      return (
        <td key={id} className="px-3 py-3 text-right text-slate-600">
          {item.igst > 0 ? `₹${fmt(item.igst)}` : <span className="text-slate-300">₹0.00</span>}
        </td>
      )

    case 'basicGst':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-indigo-600">
          ₹{fmt(item.basicGst)}
        </td>
      )

    case 'miscBill':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-purple-600 bg-purple-50/30">
          ₹{fmt(item.miscBill)}
        </td>
      )

    case 'netBilling':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-teal-700 bg-teal-50/30">
          ₹{fmt(item.netBilling)}
        </td>
      )

    case 'receiptAmount':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-emerald-700 bg-emerald-50/20">
          ₹{fmt(item.receiptAmount)}
        </td>
      )

    case 'received':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-emerald-600 bg-emerald-50/30">
          ₹{fmt(item.received)}
        </td>
      )

    case 'creditNotes':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-cyan-700 bg-cyan-50/30">
          ₹{fmt(item.creditNotes)}
        </td>
      )

    case 'tdsConfirm':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-indigo-500 bg-indigo-50/30">
          ₹{fmt(item.tdsConfirm)}
        </td>
      )

    case 'tdsProvision':
      return (
        <td key={id} className="px-3 py-3 text-right font-bold text-orange-500 bg-orange-50/30">
          ₹{fmt(item.tdsProvision)}
        </td>
      )

    case 'totalBalance':
      return (
        <td key={id} className="px-3 py-3 text-right font-extrabold text-rose-600 bg-rose-50/40">
          ₹{fmt(item.totalBalance)}
        </td>
      )

    case 'runningOutstanding':
      return (
        <td key={id} className="px-3 py-3 text-right font-extrabold text-rose-600 bg-rose-50/40">
          {/* ₹{fmt(item.runningOutstanding)} */}
          ₹{fmt(roundUp(item.totalBalance ?? 0))}
        </td>
      )

    case 'outstandingAfterAdjustment':
      return (
        <td key={id} className="px-3 py-3 text-right bg-yellow-50/40">
          {/* {item.outstandingAfterAdjustment <= 0 ? ( */}
          {item.remainingAdj <= 0 ? (
            <span className="inline-flex items-center gap-1 font-extrabold text-emerald-600">
              <CheckCheck className="w-4 h-4 stroke-[3]" />
              ₹0.00
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-extrabold text-rose-600">
              <span className="text-rose-400 font-bold">×</span>
              {/* ₹{fmt(item.outstandingAfterAdjustment)} */}
              ₹{fmt(roundUp(item.remainingAdj ?? 0))}
            </span>
          )}
        </td>
      )

    case 'remaining':
      return (
        <td key={id} className="px-3 py-3 text-right bg-yellow-50/40">
          <span className="inline-flex items-center gap-1 font-extrabold text-rose-600">
            <span className="text-rose-400 font-bold">×</span>
            ₹{fmt(item.remainingAdj)}
          </span>
        </td>
      )

    case 'actions':
      return (
        <td key={id} className="px-3 py-3">
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              title="View details"
              onClick={() =>
                router.push(
                  `${ROUTES.customers.billing.ledger.form}?mode=view?month=${item.monthYear}&billIds=${(item.billIds ?? []).join(',')}`
                )
              }
              className="p-2 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg transition-colors"
            >
              <Eye className="w-4 h-4" />
            </button>

            {!isEmployeeExcluded && (
              <button
                type="button"
                title="Edit record"
                onClick={() =>
                  router.push(
                    `${ROUTES.customers.billing.ledger.form}?mode=edit&month=${item.monthYear}&billIds=${(item.billIds ?? []).join(',')}`
                  )
                }
                className="p-2 bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-700 rounded-lg transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}

          </div>
        </td>
      )

    default:
      return <td key={id} className="px-3 py-3" />
  }
}

// ─── FOOTER CELL RENDERER ─────────────────────────────────────────────────────
const renderFooterCell = (id, t) => {
  switch (id) {
    case 'month': return <td key={id} className="px-3 py-3 text-gray-900">TOTAL</td>
    case 'days': return <td key={id} className="px-3 py-3" />
    case 'period': return <td key={id} className="px-3 py-3" />
    case 'basicBill': return <td key={id} className="px-3 py-3 text-right text-slate-900">₹{fmt(t.basicTotal ?? 0)}</td>
    case 'cgst': return <td key={id} className="px-3 py-3 text-right text-slate-700">₹{fmt(t.cgst ?? 0)}</td>
    case 'sgst': return <td key={id} className="px-3 py-3 text-right text-slate-700">₹{fmt(t.sgst ?? 0)}</td>
    case 'igst': return <td key={id} className="px-3 py-3 text-right text-slate-700">₹{fmt(t.igst ?? 0)}</td>
    case 'basicGst': return <td key={id} className="px-3 py-3 text-right text-indigo-700">₹{fmt(t.totalPlusGst ?? 0)}</td>
    case 'miscBill': return <td key={id} className="px-3 py-3 text-right text-purple-700">₹{fmt(t.miscPlusGst ?? 0)}</td>
    case 'netBilling': return <td key={id} className="px-3 py-3 text-right text-teal-700">₹{fmt(t.netBilling ?? 0)}</td>
    case 'receiptAmount': return <td key={id} className="px-3 py-3 text-right text-emerald-700">₹{fmt(t.receiptAmount ?? 0)}</td>
    case 'received': return <td key={id} className="px-3 py-3 text-right text-emerald-700">₹{fmt(t.received ?? 0)}</td>
    case 'creditNotes': return <td key={id} className="px-3 py-3 text-right text-cyan-700">₹{fmt(t.creditNote ?? 0)}</td>
    case 'tdsConfirm': return <td key={id} className="px-3 py-3 text-right text-indigo-600">₹{fmt(t.tdsConf ?? 0)}</td>
    case 'tdsProvision': return <td key={id} className="px-3 py-3 text-right text-orange-600">₹{fmt(t.tdsProvision ?? 0)}</td>
    // case 'totalBalance': return <td key={id} className="px-3 py-3 text-right text-rose-700 bg-rose-50">₹{fmt(t.totalBalance ?? 0)}</td>
    case 'runningOutstanding': return <td key={id} className="px-3 py-3 text-right text-rose-700 bg-rose-50">₹{fmt(roundUp(t.totalBalance ?? 0))}</td>
    case 'outstandingAfterAdjustment': return <td key={id} className="px-3 py-3 text-right text-rose-700 bg-yellow-50"> ₹{fmt(roundUp(t.remainingAdjustment ?? 0))}</td>
    // case 'remaining': return <td key={id} className="px-3 py-3 text-right text-rose-700 bg-yellow-50">₹{fmt(t.remainingAdjustment ?? 0)}</td>
    case 'actions': return <td key={id} className="px-3 py-3" />
    default: return <td key={id} className="px-3 py-3" />
  }
}

// ─── ROW COMPONENT ────────────────────────────────────────────────────────────
const LedgerRow = ({ item: rawItem, visibleDefs, userData }) => {
  const router = useRouter()
  const item = normalizeRow(rawItem)

  return (
    <tr className="hover:bg-blue-50/20 transition-colors border-b border-slate-100">
      {visibleDefs.map(({ id }) => {
        if (id === 'days') return <DaysCell key={id} item={item} />
        return renderRowCell(id, item, router, userData)
      })}
    </tr>
  )
}

// ─── FOOTER COMPONENT ─────────────────────────────────────────────────────────
const LedgerFooter = ({ totals, visibleDefs }) => {
  const t = totals ?? {}
  return (
    <tfoot className="bg-linear-to-r from-gray-100 to-blue-100 border-t-2 border-gray-300">
      <tr className="font-bold text-sm">
        {visibleDefs.map(({ id }) => renderFooterCell(id, t))}
      </tr>
    </tfoot>
  )
}

// ─── SYNC BUTTON ──────────────────────────────────────────────────────────────
const SyncButton = ({ orderId, syncEndpoint, onSynced }) => {
  const [loading, setLoading] = useState(false)

  const handleSync = async () => {
    if (!orderId || !syncEndpoint || loading) return
    setLoading(true)
    try {
      const res = await fetch(`${API_BACKEND_URL}${syncEndpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ orderId: String(orderId) }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.message || `Request failed (${res.status})`)
      toast.success('Monthly billing synced successfully!')
      if (onSynced) onSynced()
      else window.location.reload()
    } catch (err) {
      toast.error(err.message || 'Sync failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleSync}
      disabled={loading}
      title="Sync monthly billing"
      className="flex items-center gap-2 px-4 py-2 cursor-pointer bg-white/20 hover:bg-white/30 text-white rounded-lg font-semibold text-sm transition-all shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-6 h-6" />}
      {loading ? 'Syncing…' : 'Sync'}
    </button>
  )
}

// ─── HEADER BAR ───────────────────────────────────────────────────────────────
const LedgerHeader = ({ title, meta, chips, onBack, ledgerName, orderId, stateCode, openingAdjustment, circuitKey, syncEndpoint, onRefetch, companyName = "" }) => {
  const router = useRouter()
  const [adjModalOpen, setAdjModalOpen] = useState(false)   // ← new state

  const handleBack = () => { if (onBack) { onBack() } else { router.back() } }

  return (
    <div className={`flex items-center gap-5 px-1 py-4 rounded-t-xl ${ledgerName?.toLowerCase() === 'receipt' ? 'bg-green-600' :
      ledgerName?.toLowerCase() === 'outstanding' ? 'bg-blue-600' :
        ledgerName?.toLowerCase() === 'bill' ? 'bg-red-600' :
          'bg-linear-to-r from-blue-600 to-blue-700'
      }`}>

      {/* ── Left: Back button ── */}
      <button
        type="button"
        onClick={handleBack}
        className="cursor-pointer flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 text-white rounded-lg font-semibold text-sm transition-all shrink-0 ml-4"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* ── Centre: title + orderId + chips ── */}
      <div className="flex items-center gap-4 flex-wrap flex-1">
        <div className='flex justify-between items-center gap-4'>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            {title ?? 'Monthly Billing Breakdown'}
          </h2><br />
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            Order Id: {" "}
            {orderId}
          </h2><br />
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            Company : {" "}
            {companyName}
          </h2>
        </div>

        {chips && chips.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {chips.map(({ label, value }) => (
              <div key={label} className="bg-white/20 backdrop-blur-sm rounded-lg px-3 py-1.5">
                <p className="text-[10px] font-bold text-blue-100 uppercase leading-none">
                  <span className="leading-tight">{label}</span>
                </p>
                <p className="text-sm font-bold text-white leading-none mt-0.5">{value}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Right: Sync + Adjustment Amount button ── */}
      <div className="flex items-center gap-3 mr-4">
        <SyncButton orderId={orderId} syncEndpoint={syncEndpoint} onSynced={onRefetch} />

        {(ledgerName?.toLowerCase() === 'outstanding') &&
          <div
            className=" flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 backdrop-blur-md border border-white/20 shadow-md "
          >
            {/* Amount */}
            <div className="px-2 py-1 rounded-md bg-white text-slate-900 text-lg font-bold">
              ₹{openingAdjustment}
            </div>

            <span className="text-lg font-bold text-white whitespace-nowrap">
              Opening Adjustment
            </span>

            {/* Only arrow clickable */}
            <button
              type="button"
              onClick={() => setAdjModalOpen(true)}
              className=" cursor-pointer flex items-center justify-center w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 text-white transition-all hover:scale-110"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </button>
          </div>
        }
      </div>

      {/* ── Modal ── */}
      {adjModalOpen && (
        <AdjustmentAmountModal
          orderId={orderId}
          stateCode={stateCode}
          openingAdjustment={openingAdjustment}
          circuitKey={circuitKey}
          onClose={() => setAdjModalOpen(false)}
        />
      )}
    </div>
  )
}

// ─── MAIN TABLE ───────────────────────────────────────────────────────────────
const LedgerTable = ({
  data,
  hiddenColumns = [],
  title,
  meta,
  chips,
  onBack,
  showHeader = true,
  ledgerName,
  syncEndpoint,
  onRefetch,
}) => {
  const rawRows = data?.data?.data ?? data?.data ?? data ?? []
  const apiTotals = data?.data?.totals ?? data?.totals ?? {}
  const { rows, totals } = enrichOutstandingLedger(rawRows, apiTotals)
  const { userData } = usePermissions();

  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId');
  const stateCode = searchParams.get('stateCode');
  const circuitKey = searchParams.get('circuitKey');
  const openingAdjustment = totals?.openingAdjustment;
  const companyName = searchParams?.get('companyName');

  const visibleDefs = LEDGER_COLUMNS
    .filter((col) => !hiddenColumns.includes(col.id))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

  if (!rows.length) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden">
        {showHeader && <LedgerHeader title={title} meta={meta} chips={chips} onBack={onBack} ledgerName={ledgerName} orderId={orderId} stateCode={stateCode} openingAdjustment={openingAdjustment} circuitKey={circuitKey} syncEndpoint={syncEndpoint} onRefetch={onRefetch} companyName={companyName} />}
        <div className="flex flex-col items-center justify-center py-16 text-slate-400">
          <FileText className="w-10 h-10 mb-3 text-slate-300" />
          <p className="text-sm font-medium">No ledger records found</p>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden">
      {showHeader && <LedgerHeader title={title} meta={meta} chips={chips} onBack={onBack} ledgerName={ledgerName} orderId={orderId} stateCode={stateCode} openingAdjustment={openingAdjustment} circuitKey={circuitKey} syncEndpoint={syncEndpoint} onRefetch={onRefetch} companyName={companyName} />}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-linear-to-r from-gray-50 to-blue-50 border-b-2 border-gray-200">
              {visibleDefs.map(({ id, label, align }) => (
                <th
                  key={id}
                  className={`px-3 py-3.5 text-xs font-bold text-gray-700 uppercase tracking-wider whitespace-nowrap text-${align}`}
                >
                  <span className="leading-tight">{label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-100">
            {rows.map((item, index) => (
              <LedgerRow
                key={item._id ?? item.id ?? index}
                item={item}
                visibleDefs={visibleDefs}
                userData={userData}
              />
            ))}
          </tbody>
          <LedgerFooter totals={totals} visibleDefs={visibleDefs} />
        </table>
      </div>
    </div>
  )
}

export default LedgerTable