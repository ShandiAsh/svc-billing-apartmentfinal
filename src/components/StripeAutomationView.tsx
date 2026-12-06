import React, { useState } from 'react';
import { Check, Copy, CreditCard, ExternalLink, Send, Webhook } from 'lucide-react';
import {
  BillComputed,
  DepartmentConfig,
  DepartmentName,
  formatPHP,
  PayoutMode,
  StripeStatus,
} from '../types';

interface StripeAutomationViewProps {
  stripeStatus: StripeStatus;
  departments: DepartmentConfig[];
  pendingBills: BillComputed[];
  onUpdateDepartment: (
    id: DepartmentName,
    patch: Partial<DepartmentConfig>
  ) => Promise<void>;
  onCreateStripeCheckout: (billId: string) => Promise<string | null>;
  onTriggerSandboxWebhook: (billId: string) => Promise<void>;
}

export const StripeAutomationView: React.FC<StripeAutomationViewProps> = ({
  stripeStatus,
  departments,
  pendingBills,
  onUpdateDepartment,
  onCreateStripeCheckout,
  onTriggerSandboxWebhook,
}) => {
  const [selectedBillId, setSelectedBillId] = useState(
    pendingBills[0]?.id || ''
  );
  const [loading, setLoading] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/stripe/webhook`
      : '/api/stripe/webhook';

  const handleCopyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 1800);
  };

  const handleTrigger = async () => {
    const targetId = selectedBillId || pendingBills[0]?.id;
    if (!targetId) return;
    setLoading(true);
    setMessage(null);
    setGeneratedUrl(null);
    try {
      if (stripeStatus.configured) {
        const url = await onCreateStripeCheckout(targetId);
        setGeneratedUrl(url);
        setMessage('Stripe Checkout session created. Open the link to complete payment.');
      } else {
        await onTriggerSandboxWebhook(targetId);
        setMessage(
          'Sandbox Stripe webhook processed. Department report and payout ledger updated in real time.'
        );
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stripe Connection Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Stripe API &amp; Webhook Pipeline
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Secret keys remain strictly server-side in environment variables. Webhooks verify signatures before crediting unit bills and releasing department payouts.
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-md shrink-0 ${
                stripeStatus.configured
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {stripeStatus.configured
                ? `Connected (${stripeStatus.mode.toUpperCase()})`
                : 'Awaiting STRIPE_SECRET_KEY'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                Server Stripe SDK
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-1">
                {stripeStatus.configured
                  ? 'Active — Live Checkout & Payouts Ready'
                  : 'Not configured in Secrets'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Set <code className="font-mono text-slate-700">STRIPE_SECRET_KEY</code> in Settings → Secrets for live charges.
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">
                Webhook Endpoint URL
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <code className="text-xs font-mono text-slate-800 truncate">
                  {webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  {copiedWebhook ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Events: <code className="font-mono">checkout.session.completed</code>,{' '}
                <code className="font-mono">payment_intent.succeeded</code>
              </div>
            </div>
          </div>
        </div>

        {/* Instant Checkout / Sandbox Webhook Runner */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Webhook className="w-4 h-4 text-[#635BFF]" />
              <span>
                {stripeStatus.configured
                  ? 'Generate Checkout Session'
                  : 'Sandbox Webhook Tester'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {stripeStatus.configured
                ? 'Create a real Stripe Checkout URL for any pending unit bill.'
                : 'Simulate a Stripe checkout.session.completed event to verify instant department updates and printable receipts.'}
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pending bill
              </label>
              <select
                value={selectedBillId || pendingBills[0]?.id || ''}
                onChange={(e) => setSelectedBillId(e.target.value)}
                disabled={pendingBills.length === 0}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {pendingBills.length === 0 ? (
                  <option value="">All current bills are settled</option>
                ) : (
                  pendingBills.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.displayCode} · {b.tenantName} ({formatPHP(b.remainingBalance)})
                    </option>
                  ))
                )}
              </select>
            </div>

            <button
              type="button"
              disabled={loading || pendingBills.length === 0}
              onClick={handleTrigger}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {stripeStatus.configured ? (
                <CreditCard className="w-3.5 h-3.5" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {loading
                ? 'Processing...'
                : stripeStatus.configured
                  ? 'Create Stripe Checkout'
                  : 'Run Sandbox Payment Webhook'}
            </button>

            {generatedUrl && (
              <a
                href={generatedUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#635BFF] hover:underline"
              >
                Open Checkout Link <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {message && (
              <p className="text-xs text-emerald-700 font-medium">{message}</p>
            )}
          </div>
        </div>
      </div>

      {/* Department Payout Routing & Stripe Connect Configuration */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Department Automated Payout Routing
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure Stripe Connected Account IDs (<code className="font-mono">acct_...</code>), bank destinations, and instant vs. batched payout rules.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {departments.map((dept) => (
            <div
              key={dept.id}
              className="px-6 py-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
            >
              <div className="md:col-span-3">
                <div className="font-semibold text-sm text-slate-900">
                  {dept.id}
                </div>
                <div className="text-xs text-slate-500">
                  {dept.code} · Lead: {dept.managerName}
                </div>
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">
                  Stripe Connect ID (optional)
                </label>
                <input
                  type="text"
                  defaultValue={dept.stripeDestinationId}
                  placeholder="acct_1Q..."
                  onBlur={(e) => {
                    if (e.target.value !== dept.stripeDestinationId) {
                      onUpdateDepartment(dept.id, {
                        stripeDestinationId: e.target.value,
                      });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">
                  Bank / Settlement Label
                </label>
                <input
                  type="text"
                  defaultValue={dept.bankAccountLabel}
                  onBlur={(e) => {
                    if (e.target.value !== dept.bankAccountLabel) {
                      onUpdateDepartment(dept.id, {
                        bankAccountLabel: e.target.value,
                      });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">
                  Payout Trigger
                </label>
                <select
                  value={dept.payoutMode}
                  onChange={(e) =>
                    onUpdateDepartment(dept.id, {
                      payoutMode: e.target.value as PayoutMode,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                >
                  <option value="instant">Instant on Payment</option>
                  <option value="daily_batch">Daily Batch</option>
                  <option value="manual">Manual Approval</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
