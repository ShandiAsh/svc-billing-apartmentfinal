import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CreditCard,
  FileText,
  LayoutDashboard,
  Menu,
  Pencil,
  Plus,
  Printer,
  Radio,
  Receipt,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BillDrawer } from './components/BillDrawer';
import { SVC_LOGO_URL } from './components/BillingSlip';
import { DepartmentReportsView } from './components/DepartmentReportsView';
import { FloorBuildingDrawer } from './components/FloorDrawer';
import { PrintModal } from './components/PrintModal';
import { StripeAutomationView } from './components/StripeAutomationView';
import { TenantDrawer } from './components/TenantDrawer';
import { UnitDrawer } from './components/UnitDrawer';
import { supabase } from './supabaseClient';
import {
  Bill,
  BillComputed,
  computeBill,
  DepartmentConfig,
  DepartmentName,
  formatMonthLabel,
  formatPHP,
  LedgerState,
  PaymentMethod,
  PayoutMode,
  StripeStatus,
  Tenant,
  Unit,
} from './types';

type NavTab =
  | 'dashboard'
  | 'billing'
  | 'units'
  | 'tenants'
  | 'reports'
  | 'stripe';

const AVAILABLE_MONTHS = [
  '2026-10',
  '2026-11',
  '2026-12',
  '2027-01',
  '2027-02',
];

export default function App() {
  const [ledger, setLedger] = useState<LedgerState | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeStatus>({
    configured: false,
    webhookConfigured: false,
    mode: 'unconfigured',
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState('2026-11');
  const [deptFilter, setDeptFilter] = useState<'All' | DepartmentName>('All');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Billing generation rates
  const [electricRate, setElectricRate] = useState('19');
  const [waterRate, setWaterRate] = useState('35');
  const [generating, setGenerating] = useState(false);

  // Drawers & Modals
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editingTenant, setEditingTenant] = useState<Tenant | null | undefined>(
    undefined
  );
  const [addingFloorBuilding, setAddingFloorBuilding] = useState(false);
  const floorUnitResolverRef = useRef<((unit: Unit | null) => void) | null>(null);
  const [printTargets, setPrintTargets] = useState<{
    title: string;
    bills: BillComputed[];
  } | null>(null);

  // Live toast notification for incoming real-time events
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setLiveToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLiveToast(null);
    }, 4500);
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Failed to load ledger state');
      const data = await res.json();
      setLedger(data.state);
      setStripeStatus(data.stripe);
      if (data.state?.settings) {
        setElectricRate(String(data.state.settings.defaultElectricRate));
        setWaterRate(String(data.state.settings.defaultWaterRate));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to server');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + Stripe Checkout return verification
  useEffect(() => {
    fetchInitialState();

    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    if (sessionId) {
      fetch('/api/stripe/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res.state) setLedger(res.state);
          if (res.settled) {
            showToast('Stripe payment verified and applied to department ledger.');
          }
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch(() => {});
    }
  }, [fetchInitialState, showToast]);

  // Realtime ledger sync across departments via Supabase Realtime.
  // The server writes the whole ledger as one row after every mutation;
  // we diff transaction lists against the previous state to surface toasts.
  const prevLedgerRef = useRef<LedgerState | null>(null);
  useEffect(() => {
    prevLedgerRef.current = ledger;
  }, [ledger]);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setWsConnected(false);
      return;
    }

    const channel = client
      .channel('ledger_state_changes')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'ledger_state', filter: 'id=eq.1' },
        (payload) => {
          const nextState = (payload.new as { state?: LedgerState } | undefined)?.state;
          if (!nextState) return;

          const prevTxns = prevLedgerRef.current?.transactions ?? [];
          const newCount = nextState.transactions.length - prevTxns.length;
          if (newCount > 0) {
            for (const t of nextState.transactions.slice(0, newCount)) {
              if (t.type === 'payment') {
                showToast(
                  `Real-time ${t.method}: ${formatPHP(t.amount)} settled for ${t.department} (${t.displayCode || t.unitCode})`
                );
              } else {
                showToast(`Department payout released: ${formatPHP(t.amount)} → ${t.department}`);
              }
            }
          }

          setLedger(nextState);
        }
      )
      .subscribe((status) => {
        setWsConnected(status === 'SUBSCRIBED');
      });

    return () => {
      client.removeChannel(channel);
    };
  }, [showToast]);

  const computedBills = useMemo(() => {
    if (!ledger) return [];
    return ledger.bills.map(computeBill);
  }, [ledger]);

  const monthBills = useMemo(() => {
    return computedBills.filter((b) => b.month === selectedMonth);
  }, [computedBills, selectedMonth]);

  const filteredMonthBills = useMemo(() => {
    if (deptFilter === 'All') return monthBills;
    return monthBills.filter((b) => b.department === deptFilter);
  }, [monthBills, deptFilter]);

  const pendingBills = useMemo(() => {
    return computedBills.filter((b) => b.remainingBalance > 0);
  }, [computedBills]);

  const editingBill = useMemo(() => {
    if (!editingBillId) return null;
    return computedBills.find((b) => b.id === editingBillId) || null;
  }, [computedBills, editingBillId]);

  const dashboardMetrics = useMemo(() => {
    if (!ledger) {
      return {
        billed: 0,
        collected: 0,
        outstanding: 0,
        occupied: 0,
        totalUnits: 24,
        openBillsCount: 0,
        collectedPct: 0,
      };
    }
    const billed = monthBills.reduce((s, b) => s + b.totalDue, 0);
    const collected = monthBills.reduce((s, b) => s + b.paidAmount, 0);
    const outstanding = monthBills.reduce((s, b) => s + b.remainingBalance, 0);
    const occupied = ledger.units.filter((u) => Boolean(u.tenantId)).length;
    const openBillsCount = monthBills.filter((b) => b.remainingBalance > 0).length;
    const collectedPct = billed > 0 ? Math.round((collected / billed) * 100) : 0;

    return {
      billed,
      collected,
      outstanding,
      occupied,
      totalUnits: ledger.units.length,
      openBillsCount,
      collectedPct,
    };
  }, [ledger, monthBills]);

  // API Action Handlers
  const handleGenerateBills = async () => {
    setGenerating(true);
    try {
      const res = await fetch('/api/bills/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          electricRate: Number(electricRate) || 19,
          waterRate: Number(waterRate) || 35,
        }),
      });
      const data = await res.json();
      if (data.state) setLedger(data.state);
      showToast(
        data.created?.length
          ? `Generated ${data.created.length} bills for ${data.monthLabel}.`
          : `All occupied units already have bills for ${data.monthLabel}.`
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveBill = async (billId: string, patch: Partial<Bill>) => {
    const res = await fetch(`/api/bills/${encodeURIComponent(billId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleRecordPayment = async (input: {
    billId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
    reference?: string;
  }) => {
    const res = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleCreateStripeCheckout = async (
    billId: string,
    customAmount?: number
  ): Promise<string | null> => {
    const res = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ billId, customAmount }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || data.error || 'Failed to create Stripe Checkout');
    }
    if (data.state) setLedger(data.state);
    return data.url || null;
  };

  const handleTriggerSandboxWebhook = async (
    billId: string,
    amount?: number
  ) => {
    const res = await fetch('/api/stripe/sandbox-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ billId, amount }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Sandbox webhook failed');
    if (data.state) setLedger(data.state);
  };

  const handleUpdateUnit = async (
    unitId: string,
    patch: Partial<Pick<Unit, 'monthlyRent' | 'defaultParkingFee' | 'notes'>>
  ) => {
    const res = await fetch(`/api/units/${encodeURIComponent(unitId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleSaveTenant = async (input: {
    id?: string;
    fullName: string;
    unitId: string | null;
    contactNumber: string;
    email: string;
    moveInDate: string;
    status: 'Active' | 'Moved out';
    notes: string;
  }) => {
    const res = await fetch('/api/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleAddFloorBuilding = async (input: {
    name: string;
    code: string;
    managerName: string;
    bankAccountLabel: string;
    payoutMode: PayoutMode;
    unitCount: number;
    unitPrefix: string;
    monthlyRent: number;
    defaultParkingFee: number;
  }) => {
    const res = await fetch('/api/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Unable to add floor / building');
    }
    if (data.state) setLedger(data.state);
    const createdCount = data.unitsCreated?.length || data.units?.length || 0;
    showToast(
      createdCount > 0
        ? `Added ${data.department.id} with ${createdCount} unit${createdCount === 1 ? '' : 's'}.`
        : `Added ${data.department.id}.`
    );
    // If opened from the tenant form, hand back the first new vacant unit
    floorUnitResolverRef.current?.(data.unitsCreated?.[0] ?? data.units?.[0] ?? null);
    floorUnitResolverRef.current = null;
  };

  const handleFloorDrawerClose = () => {
    setAddingFloorBuilding(false);
    floorUnitResolverRef.current?.(null);
    floorUnitResolverRef.current = null;
  };

  const handleOpenFloorDrawerForTenant = (): Promise<Unit | null> =>
    new Promise<Unit | null>((resolve) => {
      floorUnitResolverRef.current = resolve;
      setAddingFloorBuilding(true);
    });

  const handleUpdateDepartment = async (
    id: DepartmentName,
    patch: Partial<DepartmentConfig>
  ) => {
    const res = await fetch(`/api/departments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleExecutePayout = async (input: {
    department: DepartmentName;
    amount: number;
    method: 'Stripe Payout' | 'Bank Payout';
    month: string;
  }) => {
    const res = await fetch('/api/payouts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || data.error || 'Payout failed');
    }
    if (data.state) setLedger(data.state);
  };

  const handleDeleteTransaction = async (txnId: string) => {
    const res = await fetch(`/api/transactions/${encodeURIComponent(txnId)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleFloorMatrixClick = (unit: Unit) => {
    const bill = monthBills.find((b) => b.unitId === unit.id);
    if (bill) {
      setEditingBillId(bill.id);
    } else {
      setEditingUnit(unit);
    }
    setMobileMenuOpen(false);
  };

  const handlePrintSingleBill = (bill: BillComputed) => {
    setPrintTargets({
      title: `Billing Receipt · ${bill.displayCode} (${bill.tenantName})`,
      bills: [bill],
    });
  };

  const handlePrintBillById = (billId: string) => {
    const bill = computedBills.find((b) => b.id === billId);
    if (bill) handlePrintSingleBill(bill);
  };

  const handlePrintBatchBills = () => {
    if (filteredMonthBills.length === 0) return;
    setPrintTargets({
      title: `${formatMonthLabel(selectedMonth)} Billing Sheet (${deptFilter})`,
      bills: filteredMonthBills,
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading SVC Billing &amp; Payouts...</div>
      </div>
    );
  }

  if (error || !ledger) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md w-full text-center space-y-3">
          <p className="text-sm font-semibold text-rose-700">
            {error || 'Unable to load ledger'}
          </p>
          <button
            type="button"
            onClick={fetchInitialState}
            className="px-4 py-2 text-xs font-medium text-white bg-[#282366] rounded-lg cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'billing', label: 'Billing', icon: <FileText className="w-4 h-4" /> },
    { id: 'units', label: 'Units', icon: <Building2 className="w-4 h-4" /> },
    { id: 'tenants', label: 'Tenants', icon: <Users className="w-4 h-4" /> },
    { id: 'reports', label: 'Dept Reports', icon: <Receipt className="w-4 h-4" /> },
    { id: 'stripe', label: 'Stripe & Auto', icon: <CreditCard className="w-4 h-4" /> },
  ];

  const renderStatusLabel = (status: 'Paid' | 'Partial' | 'Pending') => {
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
    <div className="min-h-screen bg-slate-50 flex text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-40 w-[252px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header with Attached SVC Logo */}
        <div className="px-5 py-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={SVC_LOGO_URL}
              alt="SVC Crest Logo"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[15px] font-bold tracking-tight text-slate-900 truncate">
                SVC Billing
              </div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase truncate">
                24 Units · Dept Payouts
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#282366] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Floor Matrix (Matches Screenshot Sidebar) */}
        <div className="px-4 py-3 border-t border-slate-100 flex-1 overflow-y-auto">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase mb-3">
            Floor Matrix
          </div>
          <div className="space-y-3">
            {ledger.departments.map((deptConfig) => {
              const dept = deptConfig.id;
              const deptUnits = ledger.units.filter((u) => u.department === dept);
              return (
                <div key={dept}>
                  <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                    {dept}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {deptUnits.map((u) => {
                      const bill = monthBills.find((b) => b.unitId === u.id);
                      const isPaid = bill?.status === 'Paid';
                      const isPending = bill && bill.remainingBalance > 0;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => handleFloorMatrixClick(u)}
                          title={`${u.code} · ${u.label}`}
                          className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                            isPaid
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                              : isPending
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {u.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Real-time WebSocket Stream Status Footer */}
        <div className="px-4 py-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-3.5 h-3.5 ${
                wsConnected ? 'text-emerald-600' : 'text-amber-500'
              }`}
            />
            <span>{wsConnected ? 'Real-time synced' : 'Reconnecting'}</span>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {stripeStatus.configured ? 'Stripe Live' : 'Sandbox'}
          </span>
        </div>
      </aside>

      {/* Main Content */}
      <main className="no-print flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src={SVC_LOGO_URL}
              alt="SVC Logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-slate-200"
            />
            <span className="font-bold text-sm text-slate-900">SVC Billing</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

        {/* Live Event Toast */}
        {liveToast && (
          <div className="fixed bottom-5 right-5 z-50 bg-[#282366] text-white px-4 py-3 rounded-xl shadow-lg text-xs font-medium flex items-center gap-3 max-w-md">
            <span className="w-2 h-2 rounded-full bg-[#F7C325] shrink-0" />
            <span>{liveToast}</span>
          </div>
        )}

        <div className="max-w-[1220px] w-full mx-auto px-6 py-7 space-y-6">
          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                {activeTab === 'dashboard' && 'SVC Property & Department Billing'}
                {activeTab === 'billing' && 'Billing Run'}
                {activeTab === 'units' && 'Property'}
                {activeTab === 'tenants' && 'People'}
                {activeTab === 'reports' && 'Real-Time Department Ledger'}
                {activeTab === 'stripe' && 'Stripe Integration & Automation'}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-0.5">
                {activeTab === 'dashboard' && 'Monthly ledger'}
                {activeTab === 'billing' && formatMonthLabel(selectedMonth)}
                {activeTab === 'units' && 'Units'}
                {activeTab === 'tenants' && 'Tenants'}
                {activeTab === 'reports' && 'Department reports & payouts'}
                {activeTab === 'stripe' && 'Stripe billing & payout automation'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {activeTab === 'dashboard' &&
                  `${formatMonthLabel(selectedMonth)} · ${dashboardMetrics.openBillsCount} of ${monthBills.length} bills still open`}
                {activeTab === 'billing' &&
                  'Generate the month, then open a unit to enter readings, process Stripe payments, or print receipts.'}
                {activeTab === 'units' &&
                  `${dashboardMetrics.occupied} occupied · ${dashboardMetrics.totalUnits - dashboardMetrics.occupied} vacant · ${dashboardMetrics.totalUnits} total`}
                {activeTab === 'tenants' &&
                  `${ledger.tenants.filter((t) => t.status === 'Active').length} active · ${ledger.tenants.filter((t) => t.status === 'Moved out').length} moved out`}
                {activeTab === 'reports' &&
                  'Instantaneous WebSocket-synced transaction ledger and automated payout controls by department.'}
                {activeTab === 'stripe' &&
                  'Configure Stripe Checkout, webhook verification, and automated department payout routing.'}
              </p>
            </div>

            {/* Right-aligned Contextual Controls */}
            <div className="flex flex-wrap items-center gap-3">
              {(activeTab === 'dashboard' || activeTab === 'reports') && (
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
                >
                  {AVAILABLE_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              )}

              {activeTab === 'dashboard' && (
                <button
                  type="button"
                  disabled={generating}
                  onClick={handleGenerateBills}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {generating ? 'Generating...' : 'Generate bills'}
                </button>
              )}

              {activeTab === 'billing' && (
                <button
                  type="button"
                  disabled={filteredMonthBills.length === 0}
                  onClick={handlePrintBatchBills}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print bills
                </button>
              )}

              {(activeTab === 'units' || activeTab === 'tenants') && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      floorUnitResolverRef.current = null;
                      setAddingFloorBuilding(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Building2 className="w-4 h-4 text-[#282366]" />
                    Add floor / building
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTenant(null)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add tenant
                  </button>
                </>
              )}
            </div>
          </div>

          {/* VIEW 1: DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* 4-Card KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Total Billed
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
                    {formatPHP(dashboardMetrics.billed)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">this month</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Collected
                  </div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">
                    {formatPHP(dashboardMetrics.collected)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {dashboardMetrics.collectedPct}% of billed
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Outstanding
                  </div>
                  <div className="text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">
                    {formatPHP(dashboardMetrics.outstanding)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">still to collect</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Occupancy
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
                    {dashboardMetrics.occupied}/{dashboardMetrics.totalUnits}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {dashboardMetrics.totalUnits - dashboardMetrics.occupied} vacant units
                  </div>
                </div>
              </div>

              {/* Unit Ledger Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Unit ledger
                  </h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {monthBills.length} of {dashboardMetrics.totalUnits} units · tap a unit to itemise
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-6">Unit</th>
                        <th className="py-3 px-4">Tenant</th>
                        <th className="py-3 px-4 text-right">Rent</th>
                        <th className="py-3 px-4 text-right">Electric</th>
                        <th className="py-3 px-4 text-right">Water</th>
                        <th className="py-3 px-4 text-right">Parking</th>
                        <th className="py-3 px-4 text-right">Total Due</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {monthBills.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-sm text-slate-500">
                            No bills generated for {formatMonthLabel(selectedMonth)} yet. Click &ldquo;Generate bills&rdquo; above to create them.
                          </td>
                        </tr>
                      ) : (
                        monthBills.map((bill) => (
                          <tr key={bill.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-6">
                              <div className="font-semibold text-slate-900">
                                {bill.unitCode}
                              </div>
                              <div className="text-xs text-slate-500">
                                {bill.unitLabel}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-medium text-slate-900">
                              {bill.tenantName}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {formatPHP(bill.rent)}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.electricAmount > 0 ? formatPHP(bill.electricAmount) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.waterAmount > 0 ? formatPHP(bill.waterAmount) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.parkingFee > 0 ? formatPHP(bill.parkingFee) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                              {formatPHP(bill.totalDue)}
                            </td>
                            <td className="py-3.5 px-4">{renderStatusLabel(bill.status)}</td>
                            <td className="py-3.5 px-6 text-right">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() => handlePrintSingleBill(bill)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBillId(bill.id)}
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
            </div>
          )}

          {/* VIEW 2: BILLING RUN */}
          {activeTab === 'billing' && (
            <div className="space-y-5">
              {/* Billing Generation Controls Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Month
                    </label>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    >
                      {AVAILABLE_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {formatMonthLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Electric rate / kWh
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={electricRate}
                      onChange={(e) => setElectricRate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Water rate / m³
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={waterRate}
                      onChange={(e) => setWaterRate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateBills}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    {generating ? 'Generating...' : 'Generate bills'}
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Rates apply to newly generated bills. Existing bills keep their own rate — open a unit to change it.
                </p>
              </div>

              {/* Department Filter Segmented Control */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
                {(['All', ...ledger.departments.map((d) => d.id)] as const).map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setDeptFilter(dept)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      deptFilter === dept
                        ? 'bg-[#282366] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {dept}
                  </button>
                ))}
              </div>

              {/* Billing Summary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Bills
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {filteredMonthBills.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Billed
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatPHP(
                      filteredMonthBills.reduce((s, b) => s + b.totalDue, 0)
                    )}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Collected
                  </div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {formatPHP(
                      filteredMonthBills.reduce((s, b) => s + b.paidAmount, 0)
                    )}
                  </div>
                </div>
              </div>

              {/* Bills Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-6">Unit</th>
                        <th className="py-3 px-4">Tenant</th>
                        <th className="py-3 px-4 text-right">Rent</th>
                        <th className="py-3 px-4 text-right">Electric</th>
                        <th className="py-3 px-4 text-right">Water</th>
                        <th className="py-3 px-4 text-right">Parking</th>
                        <th className="py-3 px-4 text-right">Prev. Bal</th>
                        <th className="py-3 px-4 text-right">Total Due</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredMonthBills.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-12 text-center text-sm text-slate-500">
                            No bills found for {deptFilter} in {formatMonthLabel(selectedMonth)}.
                          </td>
                        </tr>
                      ) : (
                        filteredMonthBills.map((bill) => (
                          <tr key={bill.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-6">
                              <div className="font-semibold text-slate-900">
                                {bill.unitCode}
                              </div>
                              <div className="text-xs text-slate-500">
                                {bill.unitLabel}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-medium text-slate-900">
                              {bill.tenantName}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {formatPHP(bill.rent)}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.electricAmount > 0 ? formatPHP(bill.electricAmount) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.waterAmount > 0 ? formatPHP(bill.waterAmount) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.parkingFee > 0 ? formatPHP(bill.parkingFee) : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.previousBalance > 0
                                ? formatPHP(bill.previousBalance)
                                : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                              {formatPHP(bill.totalDue)}
                            </td>
                            <td className="py-3.5 px-4">{renderStatusLabel(bill.status)}</td>
                            <td className="py-3.5 px-6 text-right">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() => handlePrintSingleBill(bill)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  Print
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBillId(bill.id)}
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
            </div>
          )}

          {/* VIEW 3: UNITS */}
          {activeTab === 'units' && (
            <div className="space-y-6">
              {ledger.departments.map((deptConfig) => {
                const dept = deptConfig.id;
                const deptUnits = ledger.units.filter((u) => u.department === dept);
                return (
                  <div key={dept} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase inline-flex items-center gap-2">
                        {dept}
                        {deptConfig.kind && (
                          <span className="normal-case tracking-normal font-medium text-slate-400">
                            · {deptConfig.kind}
                          </span>
                        )}
                      </h2>
                      <span className="text-xs text-slate-400">
                        {deptUnits.length} units
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {deptUnits.map((unit) => {
                        const tenant = ledger.tenants.find(
                          (t) => t.id === unit.tenantId && t.status === 'Active'
                        );
                        return (
                          <div
                            key={unit.id}
                            className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold px-2 py-0.5 bg-slate-100 text-slate-800 rounded">
                                  {unit.code}
                                </span>
                                <span className="text-sm font-semibold text-slate-900 truncate">
                                  {tenant ? tenant.fullName : 'Vacant'}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
                                {unit.label} · {formatPHP(unit.monthlyRent)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingUnit(unit)}
                              aria-label={`Edit ${unit.code}`}
                              className="p-2 text-slate-400 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* VIEW 4: TENANTS */}
          {activeTab === 'tenants' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-6">Tenant</th>
                      <th className="py-3 px-4">Unit</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Move-In</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {ledger.tenants.map((tenant) => {
                      const unit = ledger.units.find((u) => u.id === tenant.unitId);
                      return (
                        <tr key={tenant.id} className="hover:bg-slate-50/60">
                          <td className="py-3.5 px-6 font-semibold text-slate-900">
                            {tenant.fullName}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700">
                            {unit ? `${unit.code} · ${unit.label}` : 'Unassigned'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 tabular-nums">
                            {tenant.contactNumber || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 tabular-nums">
                            {tenant.moveInDate}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${
                                tenant.status === 'Active'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {tenant.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-right">
                            <button
                              type="button"
                              onClick={() => setEditingTenant(tenant)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 5: DEPARTMENT REPORTS & PAYOUTS */}
          {activeTab === 'reports' && (
            <DepartmentReportsView
              departments={ledger.departments}
              bills={computedBills}
              transactions={ledger.transactions}
              selectedMonth={selectedMonth}
              stripeStatus={stripeStatus}
              wsConnected={wsConnected}
              onUpdateDepartment={handleUpdateDepartment}
              onExecutePayout={handleExecutePayout}
              onDeleteTransaction={handleDeleteTransaction}
              onPrintBillById={handlePrintBillById}
            />
          )}

          {/* VIEW 6: STRIPE & AUTOMATION */}
          {activeTab === 'stripe' && (
            <StripeAutomationView
              stripeStatus={stripeStatus}
              departments={ledger.departments}
              pendingBills={pendingBills}
              onUpdateDepartment={handleUpdateDepartment}
              onCreateStripeCheckout={handleCreateStripeCheckout}
              onTriggerSandboxWebhook={handleTriggerSandboxWebhook}
            />
          )}
        </div>
      </main>

      {/* Slide-Over Drawers */}
      {editingBill && (
        <BillDrawer
          bill={editingBill}
          stripeStatus={stripeStatus}
          onClose={() => setEditingBillId(null)}
          onSaveBill={handleSaveBill}
          onRecordPayment={handleRecordPayment}
          onCreateStripeCheckout={handleCreateStripeCheckout}
          onTriggerSandboxWebhook={handleTriggerSandboxWebhook}
          onPrintBill={handlePrintSingleBill}
        />
      )}

      {editingUnit && (
        <UnitDrawer
          unit={editingUnit}
          onClose={() => setEditingUnit(null)}
          onSave={handleUpdateUnit}
        />
      )}

      {editingTenant !== undefined && (
        <TenantDrawer
          tenant={editingTenant}
          units={ledger.units}
          onClose={() => setEditingTenant(undefined)}
          onSave={handleSaveTenant}
          onAddFloorRequest={handleOpenFloorDrawerForTenant}
        />
      )}

      {addingFloorBuilding && (
        <FloorBuildingDrawer
          onClose={handleFloorDrawerClose}
          onSave={handleAddFloorBuilding}
        />
      )}

      {/* Print Receipt / 2-Column Billing Slip Modal */}
      {printTargets && (
        <PrintModal
          title={printTargets.title}
          bills={printTargets.bills}
          transactions={ledger.transactions}
          onClose={() => setPrintTargets(null)}
        />
      )}
    </div>
  );
}
