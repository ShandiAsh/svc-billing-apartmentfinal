import React, { useMemo, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BillComputed,
  computeExtraBill,
  ExtraBill,
  ExtraBillComputed,
  extraBillToPrintBill,
  formatMonthLabel,
  formatPHP,
  PaymentMethod,
} from '../types';

const EXTRA_CATEGORIES = [
  'Jeepney Parking',
  'Non-Tenant Car / Van',
  'Delivery / Truck',
  'UV Express / Tricycle',
  'External Business / Stall',
  'Water & Electricity Only',
  'Other',
] as const;

interface ExtraBillingViewProps {
  selectedMonth: string;
  availableMonths: string[];
  onSelectMonth: (month: string) => void;
  extraBills: ExtraBill[];
  electricRate: string;
  waterRate: string;
  onChangeElectricRate: (rate: string) => void;
  onChangeWaterRate: (rate: string) => void;
  onCreateExtra: (input: {
    month: string;
    customerName: string;
    category: string;
    vehicleOrRef: string;
    parkingFee: number;
    electric: { current: number; rate: number };
    water: { current: number; rate: number };
    unpaidElectric: number;
    unpaidWater: number;
    previousBalance: number;
    otherFee: number;
    otherFeeLabel: string;
    notes: string;
  }) => Promise<ExtraBill | null>;
  onUpdateExtra: (id: string, patch: Partial<ExtraBill>) => Promise<void>;
  onDeleteExtra: (id: string) => Promise<void>;
  onRecordExtraPayment: (input: {
    extraBillId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
  }) => Promise<void>;
  onCarryForwardExtra: (month: string) => Promise<void>;
  onPrintExtraBills: (title: string, bills: BillComputed[]) => void;
}

export const ExtraBillingView: React.FC<ExtraBillingViewProps> = ({
  selectedMonth,
  availableMonths,
  onSelectMonth,
  extraBills,
  electricRate,
  waterRate,
  onChangeElectricRate,
  onChangeWaterRate,
  onCreateExtra,
  onUpdateExtra,
  onDeleteExtra,
  onRecordExtraPayment,
  onCarryForwardExtra,
  onPrintExtraBills,
}) => {
  const defaultElectricRate = Math.max(0, Number(electricRate) || 19);
  const defaultWaterRate = Math.max(0, Number(waterRate) || 35);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Partial' | 'Pending'>('all');
  const [carryingForward, setCarryingForward] = useState(false);

  // Drawer state: undefined = closed, null = creating new, string = editing id
  const [drawerTarget, setDrawerTarget] = useState<string | null | undefined>(undefined);

  const computedExtras = useMemo(() => {
    return extraBills.map(computeExtraBill);
  }, [extraBills]);

  const monthExtras = useMemo(() => {
    return computedExtras.filter((e) => e.month === selectedMonth);
  }, [computedExtras, selectedMonth]);

  const filteredExtras = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthExtras.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${e.code} ${e.customerName} ${e.category} ${e.vehicleOrRef} ${e.otherFeeLabel} ${e.notes} ${e.status}`.toLowerCase();
      return hay.includes(q);
    });
  }, [monthExtras, search, statusFilter]);

  const metrics = useMemo(() => {
    const billed = monthExtras.reduce((s, e) => s + e.totalDue, 0);
    const collected = monthExtras.reduce((s, e) => s + e.paidAmount, 0);
    const outstanding = monthExtras.reduce((s, e) => s + e.remainingBalance, 0);
    return { billed, collected, outstanding };
  }, [monthExtras]);

  const editingExtra = useMemo(() => {
    if (typeof drawerTarget !== 'string') return null;
    return computedExtras.find((e) => e.id === drawerTarget) || null;
  }, [computedExtras, drawerTarget]);

  const priorExtraForEditing = useMemo(() => {
    if (!editingExtra) return null;
    return (
      computedExtras
        .filter(
          (e) =>
            e.month < editingExtra.month &&
            e.customerName.trim().toLowerCase() === editingExtra.customerName.trim().toLowerCase() &&
            e.category.trim().toLowerCase() === editingExtra.category.trim().toLowerCase()
        )
        .sort((a, b) => b.month.localeCompare(a.month))[0] || null
    );
  }, [computedExtras, editingExtra]);

  const handleCarryForward = async () => {
    setCarryingForward(true);
    try {
      await onCarryForwardExtra(selectedMonth);
    } finally {
      setCarryingForward(false);
    }
  };

  const renderStatus = (status: 'Paid' | 'Partial' | 'Pending') => {
    if (status === 'Paid') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700">
          Paid
        </span>
      );
    }
    if (status === 'Partial') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800">
          Partial
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-700">
        Pending
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Month & Rate Controls Card (mirrors Billing tab) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Month
            </label>
            <select
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Electric Rate (₱ / kWh)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={electricRate}
              onChange={(e) => onChangeElectricRate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Water Rate (₱ / m³)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={waterRate}
              onChange={(e) => onChangeWaterRate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerTarget(null)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add extra
            </button>
            <button
              type="button"
              disabled={carryingForward}
              onClick={handleCarryForward}
              title="Carry over unpaid extra accounts from the previous month into this month"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#282366] ${carryingForward ? 'animate-spin' : ''}`} />
              {carryingForward ? 'Syncing...' : 'Sync unpaid'}
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Pick a month to manage non-tenant accounts (jeepney parking, outside vehicles, water, electricity), carry over unpaid balances from the prior month, and print receipts.
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Extra Billed
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatPHP(metrics.billed)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {monthExtras.length} non-tenant {monthExtras.length === 1 ? 'account' : 'accounts'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Collected
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
            {formatPHP(metrics.collected)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {metrics.billed > 0
              ? `${Math.round((metrics.collected / metrics.billed) * 100)}% of extra billed`
              : '0% of extra billed'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Outstanding
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">
            {formatPHP(metrics.outstanding)}
          </div>
          <div className="text-xs text-slate-500 mt-1">still to collect</div>
        </div>
      </div>

      {/* Main Extra Billing Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'Paid', label: 'Paid' },
                  { id: 'Partial', label: 'Partial' },
                  { id: 'Pending', label: 'Pending' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search jeepney, plate, business..."
                aria-label="Search extra billing"
                className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredExtras.length === 0}
              onClick={() =>
                onPrintExtraBills(
                  `${formatMonthLabel(selectedMonth)} Extra Billing`,
                  filteredExtras.map(extraBillToPrintBill)
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print slips
            </button>
            <button
              type="button"
              onClick={() => setDrawerTarget(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#282366] hover:bg-[#1f1b52] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add extra
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-6">Code</th>
                <th className="py-3 px-4">Business / Name</th>
                <th className="py-3 px-4 text-right">Parking / Space</th>
                <th className="py-3 px-4 text-right">Electric</th>
                <th className="py-3 px-4 text-right">Water</th>
                <th className="py-3 px-4 text-right">Prev. / Other</th>
                <th className="py-3 px-4 text-right">Total Due</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredExtras.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-500">
                    {monthExtras.length === 0
                      ? `No extra (non-tenant) bills in ${formatMonthLabel(selectedMonth)} yet. Click “Add extra” to add jeepney parking, outside vehicles, or external water/electricity.`
                      : 'No extra billing entries match your filter.'}
                  </td>
                </tr>
              ) : (
                filteredExtras.map((extra) => (
                  <tr key={extra.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="font-semibold text-slate-900">{extra.code}</div>
                      <div className="text-xs text-slate-500">{extra.category}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{extra.customerName}</div>
                      {extra.vehicleOrRef && (
                        <div className="text-xs text-slate-500">{extra.vehicleOrRef}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                      {extra.parkingFee > 0 ? formatPHP(extra.parkingFee) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                      {extra.electricAmount > 0 ? (
                        <div>
                          <div>{formatPHP(extra.electricAmount)}</div>
                          {extra.electric.rate > 0 && (
                            <div className="text-[11px] text-slate-500 font-normal">
                              {extra.electricUsed} kWh × ₱{extra.electric.rate}
                            </div>
                          )}
                          {extra.unpaidElectricAmount > 0 && (
                            <div className="text-[11px] text-amber-700 font-normal">
                              Unpaid: {formatPHP(extra.unpaidElectricAmount)}
                            </div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                      {extra.waterAmount > 0 ? (
                        <div>
                          <div>{formatPHP(extra.waterAmount)}</div>
                          {extra.water.rate > 0 && (
                            <div className="text-[11px] text-slate-500 font-normal">
                              {extra.waterUsed} m³ × ₱{extra.water.rate}
                            </div>
                          )}
                          {extra.unpaidWaterAmount > 0 && (
                            <div className="text-[11px] text-amber-700 font-normal">
                              Unpaid: {formatPHP(extra.unpaidWaterAmount)}
                            </div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                      {extra.previousBalance + extra.otherFee > 0 ? (
                        <div>
                          <div>{formatPHP(extra.previousBalance + extra.otherFee)}</div>
                          {extra.previousBalance > 0 && (
                            <div className="text-[11px] text-amber-700 font-normal">
                              Prev: {formatPHP(extra.previousBalance)}
                            </div>
                          )}
                          {extra.otherFee > 0 && (
                            <div className="text-[11px] text-slate-500 font-normal">
                              {extra.otherFeeLabel || 'Other'}: {formatPHP(extra.otherFee)}
                            </div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                      {formatPHP(extra.totalDue)}
                    </td>
                    <td className="py-3.5 px-4">{renderStatus(extra.status)}</td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onPrintExtraBills(
                              `Extra Receipt · ${extra.code} (${extra.customerName})`,
                              [extraBillToPrintBill(extra)]
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrawerTarget(extra.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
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

      {/* Add / Edit Slide-Over Drawer */}
      {drawerTarget !== undefined && (
        <ExtraBillDrawer
          key={editingExtra?.id || `new-extra-${selectedMonth}`}
          selectedMonth={selectedMonth}
          availableMonths={availableMonths}
          extra={editingExtra}
          previousExtra={priorExtraForEditing}
          defaultElectricRate={defaultElectricRate}
          defaultWaterRate={defaultWaterRate}
          onClose={() => setDrawerTarget(undefined)}
          onCreate={async (input) => {
            const created = await onCreateExtra(input);
            if (created) {
              if (created.month !== selectedMonth) {
                onSelectMonth(created.month);
              }
              setDrawerTarget(created.id);
            }
          }}
          onSave={onUpdateExtra}
          onDelete={async (id) => {
            await onDeleteExtra(id);
            setDrawerTarget(undefined);
          }}
          onRecordPayment={onRecordExtraPayment}
          onPrint={(b) =>
            onPrintExtraBills(`Extra Receipt · ${b.displayCode} (${b.tenantName})`, [b])
          }
        />
      )}
    </div>
  );
};

interface ExtraBillDrawerProps {
  selectedMonth: string;
  availableMonths: string[];
  extra: ExtraBillComputed | null;
  previousExtra: ExtraBillComputed | null;
  defaultElectricRate: number;
  defaultWaterRate: number;
  onClose: () => void;
  onCreate: (input: {
    month: string;
    customerName: string;
    category: string;
    vehicleOrRef: string;
    parkingFee: number;
    electric: { current: number; rate: number };
    water: { current: number; rate: number };
    unpaidElectric: number;
    unpaidWater: number;
    previousBalance: number;
    otherFee: number;
    otherFeeLabel: string;
    notes: string;
  }) => Promise<void>;
  onSave: (id: string, patch: Partial<ExtraBill>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRecordPayment: (input: {
    extraBillId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
  }) => Promise<void>;
  onPrint: (bill: BillComputed) => void;
}

const PRESET_CATEGORIES = EXTRA_CATEGORIES.filter((c) => c !== 'Other');

const ExtraBillDrawer: React.FC<ExtraBillDrawerProps> = ({
  selectedMonth,
  availableMonths,
  extra,
  previousExtra,
  defaultElectricRate,
  defaultWaterRate,
  onClose,
  onCreate,
  onSave,
  onDelete,
  onRecordPayment,
  onPrint,
}) => {
  const initialCategory = extra?.category?.trim() || 'Jeepney Parking';
  const isPreset = PRESET_CATEGORIES.includes(
    initialCategory as (typeof PRESET_CATEGORIES)[number]
  );

  const [month, setMonth] = useState(extra?.month || selectedMonth);
  const [customerName, setCustomerName] = useState(extra?.customerName || '');
  const [categorySelect, setCategorySelect] = useState(
    isPreset ? initialCategory : 'Other'
  );
  const [customCategory, setCustomCategory] = useState(
    isPreset ? '' : initialCategory
  );
  const [vehicleOrRef, setVehicleOrRef] = useState(extra?.vehicleOrRef || '');
  const [parkingFee, setParkingFee] = useState(String(extra?.parkingFee ?? 0));
  const [previousBalance, setPreviousBalance] = useState(
    String(extra?.previousBalance ?? 0)
  );
  const [eCurr, setECurr] = useState(String(extra?.electric.current ?? 0));
  const [eRate, setERate] = useState(
    String(extra ? extra.electric.rate : defaultElectricRate || 19)
  );
  const [unpaidElectric, setUnpaidElectric] = useState(
    String(extra?.unpaidElectric ?? 0)
  );
  const [includeUnpaidElectric, setIncludeUnpaidElectric] = useState(true);

  const [wCurr, setWCurr] = useState(String(extra?.water.current ?? 0));
  const [wRate, setWRate] = useState(
    String(extra ? extra.water.rate : defaultWaterRate || 35)
  );
  const [unpaidWater, setUnpaidWater] = useState(
    String(extra?.unpaidWater ?? 0)
  );
  const [includeUnpaidWater, setIncludeUnpaidWater] = useState(true);

  const [otherFee, setOtherFee] = useState(String(extra?.otherFee ?? 0));
  const [otherFeeLabel, setOtherFeeLabel] = useState(extra?.otherFeeLabel || '');
  const [notes, setNotes] = useState(extra?.notes || '');

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [receivedBy, setReceivedBy] = useState('SVC Treasury');

  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const resolvedCategory =
    categorySelect === 'Other'
      ? customCategory.trim() || 'Other'
      : categorySelect;

  const prevCarry = (() => {
    if (!previousExtra || previousExtra.remainingBalance <= 0) {
      return { electric: 0, water: 0, balance: 0 };
    }
    const rem = previousExtra.remainingBalance;
    const electric = Math.min(rem, previousExtra.electricAmount);
    const water = Math.min(
      Math.max(0, Math.round((rem - electric) * 100) / 100),
      previousExtra.waterAmount
    );
    const balance = Math.max(0, Math.round((rem - electric - water) * 100) / 100);
    return {
      electric: Math.round(electric * 100) / 100,
      water: Math.round(water * 100) / 100,
      balance,
    };
  })();

  const draft: ExtraBillComputed = computeExtraBill({
    id: extra?.id || 'draft',
    month,
    monthLabel: formatMonthLabel(month),
    billingDate: extra?.billingDate || '',
    code: extra?.code || 'NEW',
    customerName: customerName.trim() || 'Extra Account',
    category: resolvedCategory,
    vehicleOrRef: vehicleOrRef.trim(),
    parkingFee: Math.max(0, Number(parkingFee) || 0),
    electric: {
      previous: extra?.electric.previous || 0,
      current: Math.max(0, Number(eCurr) || 0),
      rate: Math.max(0, Number(eRate) || 0),
    },
    water: {
      previous: extra?.water.previous || 0,
      current: Math.max(0, Number(wCurr) || 0),
      rate: Math.max(0, Number(wRate) || 0),
    },
    unpaidElectric: includeUnpaidElectric ? Math.max(0, Number(unpaidElectric) || 0) : 0,
    unpaidWater: includeUnpaidWater ? Math.max(0, Number(unpaidWater) || 0) : 0,
    previousBalance: Math.max(0, Number(previousBalance) || 0),
    previousBalanceLabel: extra?.previousBalanceLabel || 'Previous Month',
    otherFee: Math.max(0, Number(otherFee) || 0),
    otherFeeLabel: otherFeeLabel.trim(),
    paidAmount: extra?.paidAmount || 0,
    notes: notes.trim(),
    updatedAt: extra?.updatedAt || new Date().toISOString(),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setFeedback('Please enter a name or business label.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      if (!extra) {
        await onCreate({
          month,
          customerName: customerName.trim(),
          category: resolvedCategory,
          vehicleOrRef: vehicleOrRef.trim(),
          parkingFee: draft.parkingFee,
          electric: { current: draft.electric.current, rate: draft.electric.rate },
          water: { current: draft.water.current, rate: draft.water.rate },
          unpaidElectric: draft.unpaidElectricAmount,
          unpaidWater: draft.unpaidWaterAmount,
          previousBalance: draft.previousBalance,
          otherFee: draft.otherFee,
          otherFeeLabel: draft.otherFeeLabel,
          notes: draft.notes,
        });
        setFeedback('Extra bill added.');
      } else {
        await onSave(extra.id, {
          customerName: customerName.trim(),
          category: resolvedCategory,
          vehicleOrRef: vehicleOrRef.trim(),
          parkingFee: draft.parkingFee,
          electric: draft.electric,
          water: draft.water,
          unpaidElectric: draft.unpaidElectricAmount,
          unpaidWater: draft.unpaidWaterAmount,
          previousBalance: draft.previousBalance,
          otherFee: draft.otherFee,
          otherFeeLabel: draft.otherFeeLabel,
          notes: draft.notes,
        });
        setFeedback('Extra bill updated.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!extra) return;
    const amt = Number(payAmount) || draft.remainingBalance;
    if (amt <= 0) return;
    setPaying(true);
    setFeedback(null);
    try {
      await onRecordPayment({
        extraBillId: extra.id,
        amount: amt,
        method: payMethod,
        receivedBy,
      });
      setPayAmount('');
      setFeedback('Payment recorded.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[440px] bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {extra ? `${extra.code} · ${extra.customerName}` : 'Add extra billing'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Non-tenant / external business · {formatMonthLabel(month)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {!extra && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Month
              </label>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Business / Driver / Customer Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Jeepney Parking — Route 1, Mang Juan Stall"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Category
              </label>
              <select
                value={categorySelect}
                onChange={(e) => setCategorySelect(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              >
                {EXTRA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Plate No. / Ref / Contact
              </label>
              <input
                type="text"
                placeholder="e.g. ABC-1234 / 0917..."
                value={vehicleOrRef}
                onChange={(e) => setVehicleOrRef(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
          </div>

          {categorySelect === 'Other' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Custom category
              </label>
              <input
                type="text"
                placeholder="e.g. Night Market Stall, Water Refilling"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
          )}

          {/* Parking / Space Fee & Prev. Balance */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Parking / Space Fee (₱)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={parkingFee}
                onChange={(e) => setParkingFee(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Prev. balance (₱)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={previousBalance}
                onChange={(e) => setPreviousBalance(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
          </div>

          {/* Electricity */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Electricity
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!includeUnpaidElectric) {
                    setIncludeUnpaidElectric(true);
                    if ((Number(unpaidElectric) || 0) === 0 && prevCarry.electric > 0) {
                      setUnpaidElectric(String(prevCarry.electric));
                    }
                    return;
                  }
                  if ((Number(unpaidElectric) || 0) === 0 && prevCarry.electric > 0) {
                    setUnpaidElectric(String(prevCarry.electric));
                    return;
                  }
                  setIncludeUnpaidElectric(false);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  includeUnpaidElectric
                    ? 'bg-[#282366]/10 border-[#282366]/30 text-[#282366]'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700'
                }`}
              >
                {includeUnpaidElectric ? 'With unpaid: ON' : 'With unpaid: OFF'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Current (kWh)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={eCurr}
                  onChange={(e) => setECurr(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Rate / kWh
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={eRate}
                  onChange={(e) => setERate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Unpaid (₱)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={unpaidElectric}
                  onChange={(e) => {
                    setUnpaidElectric(e.target.value);
                    if ((Number(e.target.value) || 0) > 0) setIncludeUnpaidElectric(true);
                  }}
                  className={`w-full px-2.5 py-1.5 text-sm border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366] ${
                    includeUnpaidElectric
                      ? 'border-slate-200 bg-white text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                  }`}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
              <span className="text-slate-500 tabular-nums">
                {draft.electric.rate > 0
                  ? `${draft.electricUsed.toLocaleString('en-US')} kWh × ₱${draft.electric.rate} = ${formatPHP(draft.electricCurrentAmount)}`
                  : draft.electricCurrentAmount > 0
                    ? `Current ${formatPHP(draft.electricCurrentAmount)}`
                    : 'Enter Current kWh (or Rate 0 for ₱)'}
                {draft.unpaidElectricAmount > 0
                  ? ` + ${formatPHP(draft.unpaidElectricAmount)} unpaid`
                  : ''}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                {formatPHP(draft.electricAmount)}
              </span>
            </div>
          </div>

          {/* Water */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Water
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!includeUnpaidWater) {
                    setIncludeUnpaidWater(true);
                    if ((Number(unpaidWater) || 0) === 0 && prevCarry.water > 0) {
                      setUnpaidWater(String(prevCarry.water));
                    }
                    return;
                  }
                  if ((Number(unpaidWater) || 0) === 0 && prevCarry.water > 0) {
                    setUnpaidWater(String(prevCarry.water));
                    return;
                  }
                  setIncludeUnpaidWater(false);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                  includeUnpaidWater
                    ? 'bg-[#282366]/10 border-[#282366]/30 text-[#282366]'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700'
                }`}
              >
                {includeUnpaidWater ? 'With unpaid: ON' : 'With unpaid: OFF'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Current (m³)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={wCurr}
                  onChange={(e) => setWCurr(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Rate / m³
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={wRate}
                  onChange={(e) => setWRate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Unpaid (₱)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={unpaidWater}
                  onChange={(e) => {
                    setUnpaidWater(e.target.value);
                    if ((Number(e.target.value) || 0) > 0) setIncludeUnpaidWater(true);
                  }}
                  className={`w-full px-2.5 py-1.5 text-sm border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366] ${
                    includeUnpaidWater
                      ? 'border-slate-200 bg-white text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                  }`}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
              <span className="text-slate-500 tabular-nums">
                {draft.water.rate > 0
                  ? `${draft.waterUsed.toLocaleString('en-US')} m³ × ₱${draft.water.rate} = ${formatPHP(draft.waterCurrentAmount)}`
                  : draft.waterCurrentAmount > 0
                    ? `Current ${formatPHP(draft.waterCurrentAmount)}`
                    : 'Enter Current m³ (or Rate 0 for ₱)'}
                {draft.unpaidWaterAmount > 0
                  ? ` + ${formatPHP(draft.unpaidWaterAmount)} unpaid`
                  : ''}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                {formatPHP(draft.waterAmount)}
              </span>
            </div>
          </div>

          {/* Other Fee & Notes */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Other fee (₱)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={otherFee}
                onChange={(e) => setOtherFee(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Label
              </label>
              <input
                type="text"
                placeholder="e.g. Overnight / Wash bay"
                value={otherFeeLabel}
                onChange={(e) => setOtherFeeLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Schedule, route, meter info..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {/* Summary Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="font-medium text-slate-700">Total due</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatPHP(draft.totalDue)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>Paid</span>
              <span className="tabular-nums">{formatPHP(draft.paidAmount)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-200">
              <span className="font-semibold text-slate-800">Balance</span>
              <span
                className={`font-bold tabular-nums ${
                  draft.remainingBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatPHP(draft.remainingBalance)}
              </span>
            </div>
          </div>

          {/* Payment Recording (for saved extra bills) */}
          {extra && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Record payment
                </span>
                {draft.remainingBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(draft.remainingBalance))}
                    className="text-xs font-medium text-[#282366] hover:underline cursor-pointer"
                  >
                    Fill full balance
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Amount</label>
                  <input
                    type="number"
                    placeholder={String(draft.remainingBalance)}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="GCash">GCash</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-500 mb-1">Received by</label>
                <input
                  type="text"
                  value={receivedBy}
                  onChange={(e) => setReceivedBy(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="button"
                disabled={paying || draft.remainingBalance <= 0}
                onClick={handleRecordPayment}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {paying ? 'Recording...' : 'Record payment'}
              </button>
            </div>
          )}

          {feedback && (
            <p className="text-xs text-emerald-700 font-medium">{feedback}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center gap-2.5">
          {extra && (
            <>
              <button
                type="button"
                onClick={() => onPrint(extraBillToPrintBill(draft))}
                title="Print receipt"
                className="p-2.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDelete(extra.id);
                  } finally {
                    setDeleting(false);
                  }
                }}
                title="Delete extra bill"
                className="p-2.5 border border-rose-200 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : extra ? 'Save changes' : 'Save extra bill'}
          </button>
        </div>
      </form>
    </div>
  );
};
