import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Printer,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  BillComputed,
  DepartmentConfig,
  DepartmentName,
  formatPHP,
  PayoutMode,
  StripeStatus,
  Transaction,
} from '../types';

interface DepartmentReportsViewProps {
  departments: DepartmentConfig[];
  bills: BillComputed[];
  transactions: Transaction[];
  selectedMonth: string;
  stripeStatus: StripeStatus;
  wsConnected: boolean;
  onUpdateDepartment: (
    id: DepartmentName,
    patch: Partial<DepartmentConfig>
  ) => Promise<void>;
  onExecutePayout: (input: {
    department: DepartmentName;
    amount: number;
    method: 'Stripe Payout' | 'Bank Payout';
    month: string;
  }) => Promise<void>;
  onDeleteTransaction: (txnId: string) => Promise<void>;
  onPrintBillById: (billId: string) => void;
  onExportCsv: (departmentFilter: 'All' | DepartmentName) => Promise<void>;
}

export const DepartmentReportsView: React.FC<DepartmentReportsViewProps> = ({
  departments,
  bills,
  transactions,
  selectedMonth,
  stripeStatus,
  wsConnected,
  onUpdateDepartment,
  onExecutePayout,
  onDeleteTransaction,
  onPrintBillById,
  onExportCsv,
}) => {
  const [deptFilter, setDeptFilter] = useState<'All' | DepartmentName>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'payment' | 'payout'>('all');
  const [search, setSearch] = useState('');
  const [payoutLoading, setPayoutLoading] = useState<string | null>(null);
  const [payoutError, setPayoutError] = useState<string | null>(null);

  const deptSummaries = useMemo(() => {
    return departments.map((dept) => {
      const deptBills = bills.filter(
        (b) => b.department === dept.id && b.month === selectedMonth
      );
      const deptTxns = transactions.filter((t) => t.department === dept.id);

      const billed = deptBills.reduce((s, b) => s + b.totalDue, 0);
      const payments = deptTxns.filter((t) => t.type === 'payment');
      const payouts = deptTxns.filter((t) => t.type === 'payout');

      const grossCollected = payments.reduce((s, t) => s + t.amount, 0);
      const stripeFees = payments.reduce((s, t) => s + t.stripeFee, 0);
      const netCollected = payments.reduce((s, t) => s + t.netAmount, 0);
      const paidOut = payouts.reduce((s, t) => s + t.amount, 0);
      const availableForPayout = Math.max(
        0,
        Math.round((netCollected - paidOut) * 100) / 100
      );

      const stripePaymentsCount = payments.filter(
        (p) => p.method === 'Stripe Card' || p.method === 'Stripe Link'
      ).length;

      return {
        config: dept,
        billCount: deptBills.length,
        billed,
        grossCollected,
        stripeFees,
        netCollected,
        paidOut,
        availableForPayout,
        stripePaymentsCount,
      };
    });
  }, [departments, bills, transactions, selectedMonth]);

  const filteredTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (deptFilter !== 'All' && t.department !== deptFilter) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (q) {
        const hay = `${t.tenantName || ''} ${t.unitCode || ''} ${t.displayCode || ''} ${t.department} ${t.reference} ${t.method}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, deptFilter, typeFilter, search]);

  const totals = useMemo(() => {
    return deptSummaries.reduce(
      (acc, d) => ({
        collected: acc.collected + d.grossCollected,
        net: acc.net + d.netCollected,
        paidOut: acc.paidOut + d.paidOut,
        pendingPayout: acc.pendingPayout + d.availableForPayout,
      }),
      { collected: 0, net: 0, paidOut: 0, pendingPayout: 0 }
    );
  }, [deptSummaries]);

  const handleTriggerPayout = async (
    dept: DepartmentName,
    amount: number,
    method: 'Stripe Payout' | 'Bank Payout'
  ) => {
    setPayoutError(null);
    setPayoutLoading(dept);
    try {
      await onExecutePayout({
        department: dept,
        amount,
        method,
        month: selectedMonth,
      });
    } catch (err) {
      setPayoutError(err instanceof Error ? err.message : 'Payout failed');
    } finally {
      setPayoutLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Real-time KPI summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Total Collected (All Depts)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatPHP(totals.collected)}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
            {wsConnected && (
              <span
                className="w-2 h-2 rounded-full bg-emerald-500 inline-block"
                aria-hidden="true"
              />
            )}
            <span>{wsConnected ? 'Live stream active' : 'Reconnecting stream...'}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Net After Stripe Fees
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatPHP(totals.net)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Settled across {departments.length} departments
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Payouts Disbursed
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {formatPHP(totals.paidOut)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Automated &amp; manual settlements
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            Available For Payout
          </div>
          <div className="text-2xl font-bold text-[#282366] mt-1.5 tabular-nums">
            {formatPHP(totals.pendingPayout)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Pending batch / manual release
          </div>
        </div>
      </div>

      {payoutError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
          {payoutError}
        </div>
      )}

      {/* Per-Department Real-Time Breakdown & Payout Controls */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Department Real-Time Payout Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Balances update instantly on Stripe webhooks and cash/bank receipts. Configure payout automation per department.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onExportCsv(deptFilter)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-6">Department</th>
                <th className="py-3 px-4">Automation Rule</th>
                <th className="py-3 px-4 text-right">Collected</th>
                <th className="py-3 px-4 text-right">Stripe Fees</th>
                <th className="py-3 px-4 text-right">Paid Out</th>
                <th className="py-3 px-4 text-right">Available</th>
                <th className="py-3 px-6 text-right">Payout Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {deptSummaries.map((d) => (
                <tr key={d.config.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-6">
                    <div className="font-semibold text-slate-900">{d.config.id}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {d.config.code} · {d.config.bankAccountLabel}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <select
                      value={d.config.payoutMode}
                      onChange={(e) =>
                        onUpdateDepartment(d.config.id, {
                          payoutMode: e.target.value as PayoutMode,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
                    >
                      <option value="instant">Instant Auto-Payout</option>
                      <option value="daily_batch">Daily Batch</option>
                      <option value="manual">Manual Release</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium text-slate-900 tabular-nums">
                    {formatPHP(d.grossCollected)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-500 tabular-nums">
                    {formatPHP(d.stripeFees)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-medium text-emerald-700 tabular-nums">
                    {formatPHP(d.paidOut)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                    {formatPHP(d.availableForPayout)}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    <div className="inline-flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        disabled={
                          d.availableForPayout <= 0 || payoutLoading === d.config.id
                        }
                        onClick={() =>
                          handleTriggerPayout(
                            d.config.id,
                            d.availableForPayout,
                            stripeStatus.configured ? 'Stripe Payout' : 'Bank Payout'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        {payoutLoading === d.config.id
                          ? 'Sending...'
                          : stripeStatus.configured
                            ? 'Stripe Payout'
                            : 'Release Payout'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Transaction Stream */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...departments.map((d) => d.id)] as const).map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setDeptFilter(dept)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    deptFilter === dept
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All Events' },
                  { id: 'payment', label: 'Payments' },
                  { id: 'payout', label: 'Payouts' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tenant, unit, or ref..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-6">Date</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Unit / Account</th>
                <th className="py-3 px-4">Method &amp; Ref</th>
                <th className="py-3 px-4 text-right">Gross</th>
                <th className="py-3 px-4 text-right">Net</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTxns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No transactions match the current filter.
                  </td>
                </tr>
              ) : (
                filteredTxns.map((txn) => (
                  <tr key={txn.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-6 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(txn.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {txn.department}
                    </td>
                    <td className="py-3 px-4">
                      {txn.type === 'payment' ? (
                        <div>
                          <span className="font-semibold text-slate-900">
                            {txn.unitCode}
                          </span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="text-slate-700">{txn.tenantName}</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 text-slate-800 font-medium">
                          <ArrowUpRight className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Payout → {txn.receivedBy}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{txn.method}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-mono text-[11px]">{txn.reference}</span>
                      {txn.isSandbox && (
                        <span className="ml-1.5 text-[11px] text-amber-700 font-medium">
                          (Sandbox)
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${
                        txn.type === 'payment' ? 'text-emerald-700' : 'text-indigo-700'
                      }`}
                    >
                      {txn.type === 'payment' ? '+' : '−'}
                      {formatPHP(txn.amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatPHP(txn.netAmount)}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {txn.type === 'payment' && txn.billId && (
                          <button
                            type="button"
                            onClick={() => onPrintBillById(txn.billId!)}
                            title="Print receipt"
                            className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(txn.id)}
                          title="Delete transaction"
                          className="p-1.5 text-slate-400 hover:text-rose-700 border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
