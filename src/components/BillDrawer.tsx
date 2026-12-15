import React, { useEffect, useState } from 'react';
import { Check, Copy, CreditCard, ExternalLink, Printer, Send, X } from 'lucide-react';
import {
  Bill,
  BillComputed,
  computeBill,
  formatPHP,
  PaymentMethod,
  StripeStatus,
  VEHICLE_TYPES,
} from '../types';

interface BillDrawerProps {
  bill: BillComputed;
  stripeStatus: StripeStatus;
  onClose: () => void;
  onSaveBill: (billId: string, patch: Partial<Bill>) => Promise<void>;
  onRefreshPrevious: (billId: string) => Promise<Bill | null>;
  onRecordPayment: (input: {
    billId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
    reference?: string;
  }) => Promise<void>;
  onCreateStripeCheckout: (billId: string, customAmount?: number) => Promise<string | null>;
  onTriggerSandboxWebhook: (billId: string, amount?: number) => Promise<void>;
  onPrintBill: (bill: BillComputed) => void;
}

const PRESET_VEHICLE_OPTIONS = VEHICLE_TYPES.filter((v) => v !== 'Other');

export const BillDrawer: React.FC<BillDrawerProps> = ({
  bill,
  stripeStatus,
  onClose,
  onSaveBill,
  onRefreshPrevious,
  onRecordPayment,
  onCreateStripeCheckout,
  onTriggerSandboxWebhook,
  onPrintBill,
}) => {
  const initialVehicle = bill.parkingVehicleType?.trim() || '';
  const isInitialPreset =
    !initialVehicle || PRESET_VEHICLE_OPTIONS.includes(initialVehicle as (typeof PRESET_VEHICLE_OPTIONS)[number]);

  const [rent, setRent] = useState(String(bill.rent));
  const [parkingFee, setParkingFee] = useState(String(bill.parkingFee));
  const [vehicleSelect, setVehicleSelect] = useState(
    !initialVehicle ? 'None' : isInitialPreset ? initialVehicle : 'Other'
  );
  const [customVehicleType, setCustomVehicleType] = useState(
    !isInitialPreset ? initialVehicle : ''
  );
  const [previousBalance, setPreviousBalance] = useState(String(bill.previousBalance));
  const [eCurr, setECurr] = useState(String(bill.electric.current));
  const [eRate, setERate] = useState(
    bill.electric.rate > 0
      ? String(bill.electric.rate)
      : bill.electric.current === 0
        ? '19'
        : '0'
  );
  const [unpaidElectric, setUnpaidElectric] = useState(String(bill.unpaidElectric ?? 0));
  const [wCurr, setWCurr] = useState(String(bill.water.current));
  const [wRate, setWRate] = useState(
    bill.water.rate > 0
      ? String(bill.water.rate)
      : bill.water.current === 0
        ? '35'
        : '0'
  );
  const [unpaidWater, setUnpaidWater] = useState(String(bill.unpaidWater ?? 0));
  const [otherFee, setOtherFee] = useState(String(bill.otherFee));
  const [otherLabel, setOtherLabel] = useState(bill.otherFeeLabel);

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [receivedBy, setReceivedBy] = useState('SVC Treasury');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState(bill.stripeCheckoutUrl || '');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const nextVehicle = bill.parkingVehicleType?.trim() || '';
    const nextPreset =
      !nextVehicle || PRESET_VEHICLE_OPTIONS.includes(nextVehicle as (typeof PRESET_VEHICLE_OPTIONS)[number]);

    setRent(String(bill.rent));
    setParkingFee(String(bill.parkingFee));
    setVehicleSelect(!nextVehicle ? 'None' : nextPreset ? nextVehicle : 'Other');
    setCustomVehicleType(!nextPreset ? nextVehicle : '');
    setPreviousBalance(String(bill.previousBalance));
    setECurr(String(bill.electric.current));
    setERate(
      bill.electric.rate > 0
        ? String(bill.electric.rate)
        : bill.electric.current === 0
          ? '19'
          : '0'
    );
    setUnpaidElectric(String(bill.unpaidElectric ?? 0));
    setWCurr(String(bill.water.current));
    setWRate(
      bill.water.rate > 0
        ? String(bill.water.rate)
        : bill.water.current === 0
          ? '35'
          : '0'
    );
    setUnpaidWater(String(bill.unpaidWater ?? 0));
    setOtherFee(String(bill.otherFee));
    setOtherLabel(bill.otherFeeLabel);
    setCheckoutUrl(bill.stripeCheckoutUrl || '');
  }, [bill]);

  const resolvedVehicleType =
    vehicleSelect === 'None'
      ? ''
      : vehicleSelect === 'Other'
        ? customVehicleType.trim() || 'Other'
        : vehicleSelect;

  const draftBill: BillComputed = computeBill({
    ...bill,
    rent: Math.max(0, Number(rent) || 0),
    parkingFee: Math.max(0, Number(parkingFee) || 0),
    parkingVehicleType: resolvedVehicleType,
    previousBalance: Math.max(0, Number(previousBalance) || 0),
    electric: {
      previous: bill.electric.previous,
      current: Math.max(0, Number(eCurr) || 0),
      rate: Math.max(0, Number(eRate) || 0),
    },
    water: {
      previous: bill.water.previous,
      current: Math.max(0, Number(wCurr) || 0),
      rate: Math.max(0, Number(wRate) || 0),
    },
    unpaidElectric: Math.max(0, Number(unpaidElectric) || 0),
    unpaidWater: Math.max(0, Number(unpaidWater) || 0),
    otherFee: Math.max(0, Number(otherFee) || 0),
    otherFeeLabel: otherLabel,
  });

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveBill(bill.id, {
        rent: draftBill.rent,
        parkingFee: draftBill.parkingFee,
        parkingVehicleType: draftBill.parkingVehicleType || '',
        previousBalance: draftBill.previousBalance,
        electric: draftBill.electric,
        water: draftBill.water,
        unpaidElectric: draftBill.unpaidElectricAmount,
        unpaidWater: draftBill.unpaidWaterAmount,
        otherFee: draftBill.otherFee,
        otherFeeLabel: draftBill.otherFeeLabel,
      });
      setFeedback('Bill updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshPrevious = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const updated = await onRefreshPrevious(bill.id);
      if (!updated) {
        setFeedback('No earlier bill found for this unit. Enter the previous balance manually.');
        return;
      }
      setPreviousBalance(String(updated.previousBalance));
      setECurr(String(updated.electric.current));
      setERate(String(updated.electric.rate || 19));
      setUnpaidElectric(String(updated.unpaidElectric ?? 0));
      setWCurr(String(updated.water.current));
      setWRate(String(updated.water.rate || 35));
      setUnpaidWater(String(updated.unpaidWater ?? 0));
      setFeedback('Pulled unpaid balances from last month.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRecordManual = async () => {
    const amt = Number(payAmount) || draftBill.remainingBalance;
    if (amt <= 0) return;
    setPaying(true);
    setFeedback(null);
    try {
      await onRecordPayment({
        billId: bill.id,
        amount: amt,
        method: payMethod,
        receivedBy,
      });
      setPayAmount('');
      setFeedback('Payment recorded and synced to department reports.');
    } finally {
      setPaying(false);
    }
  };

  const handleStripeCheckout = async () => {
    setStripeLoading(true);
    setFeedback(null);
    try {
      const customAmt = Number(payAmount) > 0 ? Number(payAmount) : undefined;
      const url = await onCreateStripeCheckout(bill.id, customAmt);
      if (url) {
        setCheckoutUrl(url);
        setFeedback('Live Stripe Checkout link generated.');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to create Stripe checkout.');
    } finally {
      setStripeLoading(false);
    }
  };

  const handleSandboxWebhook = async () => {
    setStripeLoading(true);
    setFeedback(null);
    try {
      const customAmt = Number(payAmount) > 0 ? Number(payAmount) : undefined;
      await onTriggerSandboxWebhook(bill.id, customAmt);
      setPayAmount('');
      setFeedback('Sandbox Stripe webhook processed & broadcasted.');
    } finally {
      setStripeLoading(false);
    }
  };

  const handleCopyUrl = () => {
    if (!checkoutUrl) return;
    navigator.clipboard.writeText(checkoutUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-[440px] bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {bill.unitCode} · {bill.tenantName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {bill.department} · {bill.monthLabel}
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
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Base Charges */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Rent
              </label>
              <input
                type="number"
                value={rent}
                onChange={(e) => setRent(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Prev. balance
              </label>
              <input
                type="number"
                value={previousBalance}
                onChange={(e) => setPreviousBalance(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
            </div>
          </div>

          <div className="flex justify-end -mt-3">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshPrevious}
              className="text-xs font-medium text-[#282366] hover:underline cursor-pointer disabled:opacity-50"
            >
              {refreshing ? 'Pulling...' : 'Pull from previous month'}
            </button>
          </div>

          {/* Parking */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Parking
              </span>
              {resolvedVehicleType && (
                <span className="text-xs font-medium text-slate-600">
                  {resolvedVehicleType}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Parking fee (PHP)</label>
                <input
                  type="number"
                  min={0}
                  value={parkingFee}
                  onChange={(e) => setParkingFee(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Vehicle type</label>
                <select
                  value={vehicleSelect}
                  onChange={(e) => setVehicleSelect(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                >
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {vehicleSelect === 'Other' && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Specify vehicle type
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={customVehicleType}
                  onChange={(e) => setCustomVehicleType(e.target.value)}
                  placeholder="e.g. Electric Scooter, Compact Hatchback"
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
            )}
          </div>

          {/* Electricity */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Electricity
              </span>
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
                  onChange={(e) => setUnpaidElectric(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
              <span className="text-slate-500 tabular-nums">
                {draftBill.electric.rate > 0
                  ? `${draftBill.electricUsed.toLocaleString('en-US')} kWh × ₱${draftBill.electric.rate}`
                  : draftBill.electricCurrentAmount > 0
                    ? `Manual ${formatPHP(draftBill.electricCurrentAmount)}`
                    : 'Set kWh & Rate / kWh'}
                {draftBill.unpaidElectricAmount > 0
                  ? ` + ${formatPHP(draftBill.unpaidElectricAmount)} unpaid`
                  : ''}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                {formatPHP(draftBill.electricAmount)}
              </span>
            </div>
          </div>

          {/* Water */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Water
              </span>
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
                  onChange={(e) => setUnpaidWater(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
              <span className="text-slate-500 tabular-nums">
                {draftBill.water.rate > 0
                  ? `${draftBill.waterUsed.toLocaleString('en-US')} m³ × ₱${draftBill.water.rate}`
                  : draftBill.waterCurrentAmount > 0
                    ? `Manual ${formatPHP(draftBill.waterCurrentAmount)}`
                    : 'Set m³ & Rate / m³'}
                {draftBill.unpaidWaterAmount > 0
                  ? ` + ${formatPHP(draftBill.unpaidWaterAmount)} unpaid`
                  : ''}
              </span>
              <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                {formatPHP(draftBill.waterAmount)}
              </span>
            </div>
          </div>

          {/* Other fee */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Other fee
              </label>
              <input
                type="number"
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
                placeholder="e.g. Repairs"
                value={otherLabel}
                onChange={(e) => setOtherLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Summary Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="font-medium text-slate-700">Total due</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatPHP(draftBill.totalDue)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>Paid</span>
              <span className="tabular-nums">{formatPHP(draftBill.paidAmount)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-200">
              <span className="font-semibold text-slate-800">Balance</span>
              <span
                className={`font-bold tabular-nums ${
                  draftBill.remainingBalance > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatPHP(draftBill.remainingBalance)}
              </span>
            </div>
          </div>

          {/* Record Payment & Stripe Billing */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Record a payment / Stripe
              </span>
              {draftBill.remainingBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setPayAmount(String(draftBill.remainingBalance))}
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
                  placeholder={String(draftBill.remainingBalance)}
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
                  <option value="Stripe Card">Stripe Card (Manual Ref)</option>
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

            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                disabled={paying || draftBill.remainingBalance <= 0}
                onClick={handleRecordManual}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {paying ? 'Recording...' : 'Record payment'}
              </button>

              {stripeStatus.configured ? (
                <button
                  type="button"
                  disabled={stripeLoading || draftBill.remainingBalance <= 0}
                  onClick={handleStripeCheckout}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#635BFF] hover:bg-[#5249f5] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  {stripeLoading ? 'Creating session...' : 'Create Stripe Checkout link'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={stripeLoading || draftBill.remainingBalance <= 0}
                  onClick={handleSandboxWebhook}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#282366] bg-[#F7C325]/25 hover:bg-[#F7C325]/40 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {stripeLoading
                    ? 'Processing...'
                    : 'Simulate Stripe Checkout Webhook (Sandbox)'}
                </button>
              )}
            </div>

            {checkoutUrl && (
              <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center justify-between gap-2 text-xs">
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-700 font-medium truncate hover:underline inline-flex items-center gap-1"
                >
                  Open Stripe Checkout
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="px-2 py-1 bg-white border border-indigo-200 rounded text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            {feedback && (
              <p className="text-xs text-emerald-700 font-medium">{feedback}</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center gap-3">
          <button
            type="button"
            onClick={() => onPrintBill(draftBill)}
            title="Print receipt"
            className="p-2.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save bill'}
          </button>
        </div>
      </div>
    </div>
  );
};
