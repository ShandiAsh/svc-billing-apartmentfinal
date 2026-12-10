import React, { useRef, useState } from 'react';
import { Printer, Download, X } from 'lucide-react';
import { BillComputed, Transaction } from '../types';
import { BillingSlip } from './BillingSlip';
import { exportPdf, exportWord } from '../lib/exportBills';

interface PrintModalProps {
  bills: BillComputed[];
  transactions: Transaction[];
  title: string;
  onClose: () => void;
}

type Format = 'print' | 'pdf' | 'word';

export const PrintModal: React.FC<PrintModalProps> = ({
  bills,
  transactions,
  title,
  onClose,
}) => {
  const previewRef = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<Format>('print');
  const [busy, setBusy] = useState(false);

  const getLatestPayment = (billId: string): Transaction | null => {
    return (
      transactions.find((t) => t.type === 'payment' && t.billId === billId) || null
    );
  };

  // Chunk bills into pairs for the 2-column side-by-side paper layout
  const pairs: BillComputed[][] = [];
  for (let i = 0; i < bills.length; i += 2) {
    pairs.push(bills.slice(i, i + 2));
  }

  const handleAction = async () => {
    if (format === 'print') {
      window.print();
      return;
    }

    const fileName =
      bills.length === 1
        ? `SVC-Billing-${bills[0].displayCode}-${bills[0].monthLabel.replace(/\s+/g, '-')}`
        : `SVC-Billing-${title.replace(/[^\w-]+/g, '-')}`;

    setBusy(true);
    try {
      if (format === 'pdf') {
        const pages = Array.from(
          previewRef.current?.querySelectorAll<HTMLElement>('.export-page') ?? [],
        );
        await exportPdf(pages, fileName);
      } else {
        await exportWord(bills, getLatestPayment, fileName);
      }
    } catch (err) {
      console.error(err);
      alert('Export failed. Check the browser console for details.');
    } finally {
      setBusy(false);
    }
  };

  const buttonLabel =
    format === 'print'
      ? `Print Receipt${bills.length > 1 ? 's' : ''}`
      : format === 'pdf'
      ? 'Download PDF'
      : 'Download Word';

  return (
    <>
      {/* Screen Preview Modal */}
      <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
        <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {bills.length} billing {bills.length === 1 ? 'receipt' : 'slips'} formatted to your SVC 2-column paper template
              </p>
            </div>
            <div className="flex items-center gap-3">
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as Format)}
                aria-label="Output format"
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 cursor-pointer"
              >
                <option value="print">Print</option>
                <option value="pdf">Save as PDF</option>
                <option value="word">Save as Word (.docx)</option>
              </select>
              <button
                type="button"
                onClick={handleAction}
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {format === 'print' ? (
                  <Printer className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {busy ? 'Preparing…' : buttonLabel}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close print preview"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            ref={previewRef}
            className="flex-1 overflow-y-auto p-6 bg-slate-100 space-y-6"
          >
            {bills.length === 1 ? (
              <div className="export-page max-w-md mx-auto border border-slate-700 bg-white shadow-sm">
                <BillingSlip
                  bill={bills[0]}
                  latestPayment={getLatestPayment(bills[0].id)}
                />
              </div>
            ) : (
              pairs.map((pair, idx) => (
                <div
                  key={idx}
                  className="export-page grid grid-cols-1 md:grid-cols-2 border border-slate-700 bg-white shadow-sm divide-y md:divide-y-0 md:divide-x divide-slate-700"
                >
                  <BillingSlip
                    bill={pair[0]}
                    latestPayment={getLatestPayment(pair[0].id)}
                    compact
                  />
                  {pair[1] ? (
                    <BillingSlip
                      bill={pair[1]}
                      latestPayment={getLatestPayment(pair[1].id)}
                      compact
                    />
                  ) : (
                    <div className="bg-white p-6 flex items-center justify-center text-xs text-slate-300 font-receipt">
                      —
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Container */}
      <div className="hidden print-only-root">
        {bills.length === 1 ? (
          <div className="max-w-[420px] mx-auto border border-slate-800 bg-white">
            <BillingSlip
              bill={bills[0]}
              latestPayment={getLatestPayment(bills[0].id)}
            />
          </div>
        ) : (
          <div className="space-y-6">
            {pairs.map((pair, idx) => (
              <div
                key={idx}
                className="print-slip-pair grid grid-cols-2 border border-slate-800 bg-white divide-x divide-slate-800"
              >
                <BillingSlip
                  bill={pair[0]}
                  latestPayment={getLatestPayment(pair[0].id)}
                  compact
                />
                {pair[1] ? (
                  <BillingSlip
                    bill={pair[1]}
                    latestPayment={getLatestPayment(pair[1].id)}
                    compact
                  />
                ) : (
                  <div className="bg-white p-4" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
};