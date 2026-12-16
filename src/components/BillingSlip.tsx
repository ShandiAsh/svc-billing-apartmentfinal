import React from 'react';
import { BillComputed, Transaction } from '../types';

export const SVC_LOGO_URL =
  '/assets/aistudio/623381469_1487778660033832_6315604809665268433_n_1dcdc9b5.jpg';

interface BillingSlipProps {
  bill: BillComputed;
  latestPayment?: Transaction | null;
  compact?: boolean;
}

function fmtNum(val: number): string {
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtInt(val: number): string {
  return Math.round(val).toLocaleString('en-US');
}

export const BillingSlip: React.FC<BillingSlipProps> = ({
  bill,
  latestPayment,
  compact = false,
}) => {
  const monthOnly = bill.monthLabel.split(' ')[0];
  const hasPreviousBal = bill.previousBalance > 0;
  const isSettled = bill.paidAmount > 0;

  return (
    <div
      className={`font-receipt bg-white text-slate-900 select-text ${
        compact ? 'p-4 text-[13px]' : 'p-6 text-[14px]'
      } leading-snug`}
    >
      {/* Header matching the paper invoice template with the SVC crest */}
      <div className="relative flex items-center justify-center mb-2">
        <img
          src={SVC_LOGO_URL}
          alt="SVC Logo"
          referrerPolicy="no-referrer"
          className={`${
            compact ? 'w-9 h-9' : 'w-11 h-11'
          } rounded-full object-cover border border-slate-300 absolute left-0 top-0`}
        />
        <div className="text-center">
          <h3
            className={`${
              compact ? 'text-[18px]' : 'text-[21px]'
            } font-bold tracking-[0.22em] underline underline-offset-4 decoration-2 text-slate-800`}
          >
            BILLING
          </h3>
        </div>
      </div>

      {/* Unit Code (Red) & Billing Date */}
      <div className="flex items-baseline justify-between mt-3 mb-2 font-bold">
        <span className="text-[#991B1B] text-[15px] tracking-wide">
          {bill.displayCode}
        </span>
        <span className="text-slate-800 text-[14px] tabular-nums">
          {bill.billingDate}
        </span>
      </div>

      {/* Tenant & Billing Month */}
      <div className="mb-1">
        <span className="text-slate-700 mr-1.5">TO:</span>
        <span className="font-bold uppercase underline underline-offset-2 text-slate-900">
          {bill.tenantName}
        </span>
      </div>
      <div className="text-center text-slate-700 text-[13px] mb-4">
        (For The Month of {monthOnly})
      </div>

      {/* Dotted Leader Line Items */}
      <div className="space-y-1.5">
        {/* House Rental (omitted for non-tenant Extra bills with 0 rent) */}
        {(bill.department !== 'Extra' || bill.rent > 0) && (
          <div className="flex items-baseline">
            <span className="uppercase tracking-wide text-slate-800 shrink-0">
              HOUSE RENTAL
            </span>
            <span className="receipt-leader" />
            <span className="font-bold tabular-nums text-slate-900 shrink-0">
              {fmtNum(bill.rent)}
            </span>
          </div>
        )}

        {/* Electric Bill */}
        {bill.electric.rate > 0 || bill.unpaidElectricAmount > 0 ? (
          <div>
            <div className="text-slate-800 uppercase tracking-wide">ELECTRIC BILL</div>
            <div className="flex items-baseline pl-3">
              <span className="tabular-nums text-slate-800 shrink-0">
                {bill.electric.rate > 0
                  ? `${fmtInt(bill.electricUsed)} kWh × ${fmtInt(bill.electric.rate)}`
                  : bill.electricCurrentAmount > 0
                    ? `Current ₱${fmtNum(bill.electricCurrentAmount)}`
                    : ''}
                {bill.unpaidElectricAmount > 0
                  ? `${bill.electric.rate > 0 || bill.electricCurrentAmount > 0 ? ' + ' : ''}Unpaid ₱${fmtNum(bill.unpaidElectricAmount)}`
                  : ''}
              </span>
              <span className="receipt-leader" />
              <span className="font-bold tabular-nums text-slate-900 shrink-0">
                {fmtNum(bill.electricAmount)}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-baseline">
            <span className="uppercase tracking-wide text-slate-800 shrink-0">
              ELECTRIC BILL
            </span>
            <span className="receipt-leader" />
            <span className="font-bold tabular-nums text-slate-900 shrink-0">
              {fmtNum(bill.electricAmount)}
            </span>
          </div>
        )}

        {/* Water Bill */}
        {bill.water.rate > 0 || bill.unpaidWaterAmount > 0 ? (
          <div>
            <div className="text-slate-800 uppercase tracking-wide">WATER BILL</div>
            <div className="flex items-baseline pl-3">
              <span className="tabular-nums text-slate-800 shrink-0">
                {bill.water.rate > 0
                  ? `${fmtInt(bill.waterUsed)} m³ × ${fmtInt(bill.water.rate)}`
                  : bill.waterCurrentAmount > 0
                    ? `Current ₱${fmtNum(bill.waterCurrentAmount)}`
                    : ''}
                {bill.unpaidWaterAmount > 0
                  ? `${bill.water.rate > 0 || bill.waterCurrentAmount > 0 ? ' + ' : ''}Unpaid ₱${fmtNum(bill.unpaidWaterAmount)}`
                  : ''}
              </span>
              <span className="receipt-leader" />
              <span className="font-bold tabular-nums text-slate-900 shrink-0">
                {fmtNum(bill.waterAmount)}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-baseline">
            <span className="uppercase tracking-wide text-slate-800 shrink-0">
              WATER BILL
            </span>
            <span className="receipt-leader" />
            <span className="font-bold tabular-nums text-slate-900 shrink-0">
              {fmtNum(bill.waterAmount)}
            </span>
          </div>
        )}

        {/* Parking Fee (shown when > 0, matching 4F-2 in template) */}
        {bill.parkingFee > 0 && (
          <div className="flex items-baseline">
            <span className="uppercase tracking-wide text-slate-800 shrink-0">
              PARKING FEE
              {bill.parkingVehicleType && bill.parkingVehicleType !== 'None'
                ? ` (${bill.parkingVehicleType})`
                : ''}
            </span>
            <span className="receipt-leader" />
            <span className="font-bold tabular-nums text-slate-900 shrink-0">
              {fmtNum(bill.parkingFee)}
            </span>
          </div>
        )}

        {/* Other Fee (if applicable) */}
        {bill.otherFee > 0 && (
          <div className="flex items-baseline">
            <span className="uppercase tracking-wide text-slate-800 shrink-0">
              {bill.otherFeeLabel || 'OTHER FEE'}
            </span>
            <span className="receipt-leader" />
            <span className="font-bold tabular-nums text-slate-900 shrink-0">
              {fmtNum(bill.otherFee)}
            </span>
          </div>
        )}
      </div>

      {/* Totals Section */}
      <div className="border-t-2 border-slate-700 mt-2.5 pt-1.5">
        {!hasPreviousBal ? (
          <div className="flex items-baseline justify-between font-bold">
            <span className="text-[15px] tracking-wide text-slate-900">
              TOTAL:
            </span>
            <span className="text-[16px] text-[#991B1B] underline underline-offset-4 tabular-nums">
              ₱ {fmtNum(bill.totalDue)}
            </span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between font-bold">
              <span className="text-[14px] text-slate-800">TOTAL:</span>
              <span className="text-[15px] text-slate-900 tabular-nums">
                ₱ {fmtNum(bill.currentSubtotal)}
              </span>
            </div>
            <div>
              <div className="flex items-baseline">
                <span className="uppercase text-slate-800 shrink-0">
                  PREVIOUS BAL
                </span>
                <span className="receipt-leader" />
                <span className="font-bold tabular-nums text-slate-900 shrink-0">
                  + {fmtNum(bill.previousBalance)}
                </span>
              </div>
              <div className="text-[12px] text-slate-700 -mt-0.5">
                ({bill.previousBalanceLabel || 'Previous Month'})
              </div>
            </div>
            <div className="border-t-2 border-slate-700 pt-1.5 flex items-baseline justify-between font-bold">
              <span className="text-[15px] tracking-wide text-slate-900">
                TOTAL:
              </span>
              <span className="text-[16px] text-[#991B1B] underline underline-offset-4 tabular-nums">
                ₱ {fmtNum(bill.totalDue)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Receipt / Signature Footer */}
      <div className="mt-6 pt-2 space-y-2.5 text-[12.5px] text-slate-800">
        <div className="flex items-baseline gap-3">
          <div className="flex-1 flex items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">Received By:</span>
            <span className="flex-1 border-b border-slate-600 px-1 text-[12px] font-sans font-medium text-slate-900 truncate min-h-[16px]">
              {isSettled ? latestPayment?.receivedBy || 'SVC Treasury' : ''}
            </span>
          </div>
          <div className="w-[44%] flex items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">Date of Paid:</span>
            <span className="flex-1 border-b border-slate-600 px-1 text-[12px] font-sans tabular-nums text-slate-900 min-h-[16px]">
              {isSettled ? latestPayment?.paidDateLabel || bill.billingDate : ''}
            </span>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div className="flex-1 flex items-baseline gap-1.5 max-w-[72%]">
            <span className="shrink-0 font-semibold">Remaining Balance:</span>
            <span className="flex-1 border-b border-slate-600 px-1 text-[12px] font-sans font-semibold tabular-nums text-slate-900 min-h-[16px]">
              {isSettled
                ? bill.remainingBalance === 0
                  ? '₱ 0.00 (PAID)'
                  : `₱ ${fmtNum(bill.remainingBalance)}`
                : ''}
            </span>
          </div>
          {latestPayment?.reference && (
            <span className="text-[11px] font-mono text-slate-500 shrink-0">
              Ref: {latestPayment.reference}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
