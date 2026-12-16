import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import {
  Building2,
  Car,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Printer,
  Radio,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AdminLoginView } from './components/AdminLoginView';
import { BillDrawer } from './components/BillDrawer';
import { SVC_LOGO_URL } from './components/BillingSlip';
import { DepartmentReportsView } from './components/DepartmentReportsView';
import { ExtraBillingView } from './components/ExtraBillingView';
import { FloorBuildingDrawer } from './components/FloorBuildingDrawer';
import { MonthPicker } from './components/MonthPicker';
import { PrintModal } from './components/PrintModal';
import { TenantDrawer } from './components/TenantDrawer';
import { UnitDrawer } from './components/UnitDrawer';
import { supabase } from './supabaseClient';
import {
  Bill,
  BillComputed,
  computeBill,
  computeExtraBill,
  DepartmentName,
  ExtraBill,
  extraBillToPrintBill,
  formatMonthLabel,
  formatPHP,
  LedgerState,
  PaymentMethod,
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
  | 'extra';

export default function App() {
  // Admin session (verified via HttpOnly cookie + optional in-memory Bearer token)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [adminUsername, setAdminUsername] = useState('admin');
  const [signedInUsername, setSignedInUsername] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [pendingStripeSessionId, setPendingStripeSessionId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('stripe_session_id');
  });

  const [ledger, setLedger] = useState<LedgerState | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeStatus>({
    configured: false,
    webhookConfigured: false,
    mode: 'unconfigured',
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [deptFilter, setDeptFilter] = useState<'All' | DepartmentName>('All');
  const [dashboardSearch, setDashboardSearch] = useState('');
  const [dashboardStatusFilter, setDashboardStatusFilter] = useState<'all' | 'Paid' | 'Partial' | 'Pending'>('all');
  const [billingSearch, setBillingSearch] = useState('');
  const [unitsSearch, setUnitsSearch] = useState('');
  const [unitOccupancyFilter, setUnitOccupancyFilter] = useState<'all' | 'occupied' | 'vacant'>('all');
  const [tenantsSearch, setTenantsSearch] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState<'all' | 'Active' | 'Moved out'>('all');
  const [confirmClearTenantsHistory, setConfirmClearTenantsHistory] = useState(false);
  const [clearingTenantsHistory, setClearingTenantsHistory] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [electricRate, setElectricRate] = useState('19');
  const [waterRate, setWaterRate] = useState('35');
  const [generating, setGenerating] = useState(false);
  const [syncingPrevious, setSyncingPrevious] = useState(false);

  // Drawers & Modals
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editingTenant, setEditingTenant] = useState<Tenant | null | undefined>(
    undefined
  );
  const [addingFloorBuilding, setAddingFloorBuilding] = useState(false);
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

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        setNeedsSetup(Boolean(data.needsSetup));
        if (typeof data.adminUsername === 'string' && data.adminUsername) {
          setAdminUsername(data.adminUsername);
        }
        if (data.authenticated) {
          setIsAuthenticated(true);
          setSignedInUsername(
            typeof data.username === 'string' && data.username
              ? data.username
              : data.adminUsername || 'admin'
          );
          setAuthNotice(null);
        } else {
          setIsAuthenticated(false);
          setAuthToken(null);
          setSignedInUsername(null);
          if (data.needsSetup) {
            setAuthNotice(null);
          }
        }
      }
    } catch {
      // Fall back to existing auth state
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const apiFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set('X-Requested-With', 'SVC-Billing-Admin');
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const res = await fetch(input, {
        ...init,
        credentials: 'same-origin',
        headers,
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        setAuthToken(null);
        setSignedInUsername(null);
        setLedger(null);
        setAuthNotice('Your admin session expired. Please sign in again.');
        refreshAuthStatus();
      }
      return res;
    },
    [authToken, refreshAuthStatus]
  );

  const fetchInitialState = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/state');
      if (res.status === 401) return;
      if (!res.ok) throw new Error('Failed to load ledger state');
      const data = await res.json();
      setLedger(data.state);
      setStripeStatus(data.stripe);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to server');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isAuthenticated]);

  // Authenticated load + Stripe Checkout return verification
  useEffect(() => {
    if (!isAuthenticated) return;
    fetchInitialState();

    if (pendingStripeSessionId) {
      const sessionId = pendingStripeSessionId;
      setPendingStripeSessionId(null);
      apiFetch('/api/stripe/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (!res) return;
          if (res.state) setLedger(res.state);
          if (res.settled) {
            showToast('Stripe payment verified and applied to department ledger.');
          }
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch(() => {});
    }
  }, [isAuthenticated, apiFetch, fetchInitialState, pendingStripeSessionId, showToast]);

  // Realtime ledger sync across departments via Supabase Realtime.
  // The server writes the whole ledger as one row after every mutation;
  // we diff transaction lists against the previous state to surface toasts.
  const prevLedgerRef = useRef<LedgerState | null>(null);
  useEffect(() => {
    prevLedgerRef.current = ledger;
  }, [ledger]);

  useEffect(() => {
    const client = supabase;
    if (!client || !isAuthenticated) {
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
  }, [isAuthenticated, showToast]);

  const computedBills = useMemo(() => {
    if (!ledger) return [];
    return ledger.bills.map(computeBill);
  }, [ledger]);

  const monthBills = useMemo(() => {
    return computedBills.filter((b) => b.month === selectedMonth);
  }, [computedBills, selectedMonth]);

  const filteredDashboardBills = useMemo(() => {
    const q = dashboardSearch.trim().toLowerCase();
    return monthBills.filter((b) => {
      if (dashboardStatusFilter !== 'all' && b.status !== dashboardStatusFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${b.unitCode} ${b.displayCode} ${b.unitLabel} ${b.tenantName} ${b.department} ${b.status} ${b.parkingVehicleType || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [monthBills, dashboardSearch, dashboardStatusFilter]);

  const filteredMonthBills = useMemo(() => {
    const deptBills =
      deptFilter === 'All'
        ? monthBills
        : monthBills.filter((b) => b.department === deptFilter);
    const q = billingSearch.trim().toLowerCase();
    if (!q) return deptBills;
    return deptBills.filter((b) => {
      const hay = `${b.unitCode} ${b.displayCode} ${b.unitLabel} ${b.tenantName} ${b.department} ${b.status} ${b.parkingVehicleType || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [monthBills, deptFilter, billingSearch]);

  const filteredUnitsByDepartment = useMemo(() => {
    if (!ledger) return [];
    const q = unitsSearch.trim().toLowerCase();
    return ledger.departments
      .map((d) => {
        const deptUnits = ledger.units.filter((u) => {
          if (u.department !== d.id) return false;
          const tenant = ledger.tenants.find(
            (t) => t.id === u.tenantId && t.status === 'Active'
          );
          const isOccupied = Boolean(tenant);
          if (unitOccupancyFilter === 'occupied' && !isOccupied) return false;
          if (unitOccupancyFilter === 'vacant' && isOccupied) return false;
          if (!q) return true;
          const occupancyWord = isOccupied ? 'occupied' : 'vacant';
          const hay = `${u.code} ${u.displayCode} ${u.label} ${u.department} ${tenant ? tenant.fullName : 'vacant'} ${occupancyWord} ${u.parkingVehicleType || ''} ${u.notes || ''}`.toLowerCase();
          return hay.includes(q);
        });
        return { department: d.id, units: deptUnits };
      })
      .filter((group) => group.units.length > 0);
  }, [ledger, unitsSearch, unitOccupancyFilter]);

  const totalMatchedUnits = useMemo(() => {
    return filteredUnitsByDepartment.reduce((sum, g) => sum + g.units.length, 0);
  }, [filteredUnitsByDepartment]);

  const filteredTenants = useMemo(() => {
    if (!ledger) return [];
    const q = tenantsSearch.trim().toLowerCase();
    return ledger.tenants.filter((tenant) => {
      if (tenantStatusFilter !== 'all' && tenant.status !== tenantStatusFilter) {
        return false;
      }
      if (!q) return true;
      const unit = ledger.units.find((u) => u.id === tenant.unitId);
      const hay = `${tenant.fullName} ${tenant.contactNumber} ${tenant.email} ${tenant.moveInDate} ${tenant.status} ${tenant.notes || ''} ${unit ? `${unit.code} ${unit.displayCode} ${unit.label} ${unit.department}` : 'unassigned'}`.toLowerCase();
      return hay.includes(q);
    });
  }, [ledger, tenantsSearch, tenantStatusFilter]);

  const editingBill = useMemo(() => {
    if (!editingBillId) return null;
    return computedBills.find((b) => b.id === editingBillId) || null;
  }, [computedBills, editingBillId]);

  const editingPreviousBill = useMemo(() => {
    if (!editingBill) return null;
    return (
      computedBills
        .filter((b) => b.unitId === editingBill.unitId && b.month < editingBill.month)
        .sort((a, b) => b.month.localeCompare(a.month))[0] || null
    );
  }, [computedBills, editingBill]);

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
      const res = await apiFetch('/api/bills/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          electricRate: Number(electricRate) || 19,
          waterRate: Number(waterRate) || 35,
        }),
      });
      if (!res.ok) return;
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

  const handleSyncPreviousUnpaid = async () => {
    setSyncingPrevious(true);
    try {
      const res = await apiFetch('/api/bills/sync-previous', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month: selectedMonth,
          electricRate: Number(electricRate) || 19,
          waterRate: Number(waterRate) || 35,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.state) setLedger(data.state);
      const createdCount = data.created?.length || 0;
      const updatedCount = data.updated?.length || 0;
      if (createdCount === 0 && updatedCount === 0) {
        showToast(`All ${data.monthLabel} bills already reflect the latest unpaid balances.`);
      } else {
        showToast(
          `Synced ${data.monthLabel}: ${updatedCount} updated, ${createdCount} created with prior unpaid balances.`
        );
      }
    } finally {
      setSyncingPrevious(false);
    }
  };

  const handleSaveBill = async (billId: string, patch: Partial<Bill>) => {
    const res = await apiFetch(`/api/bills/${encodeURIComponent(billId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleRefreshPreviousBill = async (billId: string): Promise<Bill | null> => {
    const res = await apiFetch(`/api/bills/${encodeURIComponent(billId)}/refresh-previous`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    return (data.bill ?? data) as Bill;
  };

  const handleRecordPayment = async (input: {
    billId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
    reference?: string;
  }) => {
    const res = await apiFetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleCreateStripeCheckout = async (
    billId: string,
    customAmount?: number
  ): Promise<string | null> => {
    const res = await apiFetch('/api/stripe/checkout', {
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
    const res = await apiFetch('/api/stripe/sandbox-webhook', {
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
    patch: Partial<Pick<Unit, 'monthlyRent' | 'defaultParkingFee' | 'parkingVehicleType' | 'notes'>>
  ) => {
    const res = await apiFetch(`/api/units/${encodeURIComponent(unitId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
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
    const res = await apiFetch('/api/tenants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    if (input.id && input.status === 'Moved out') {
      showToast(
        `${input.fullName.trim() || 'Tenant'} moved out — unit is now available. Billing records kept.`
      );
    }
  };

  const handleClearAllTenantsHistory = async () => {
    setClearingTenantsHistory(true);
    try {
      const res = await apiFetch('/api/tenants/history', {
        method: 'DELETE',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.state) setLedger(data.state);
      setConfirmClearTenantsHistory(false);
      showToast('Deleted all tenants, tenant bills, and payment history.');
    } finally {
      setClearingTenantsHistory(false);
    }
  };

  const handleAddFloorBuilding = async (input: {
    name: string;
    code: string;
    managerName: string;
    bankAccountLabel: string;
    unitCount: number;
    unitPrefix: string;
    monthlyRent: number;
    defaultParkingFee: number;
    parkingVehicleType: string;
  }) => {
    const res = await apiFetch('/api/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Unable to add floor / building');
    }
    if (data.state) setLedger(data.state);
    const createdCount = data.unitsCreated?.length || 0;
    showToast(
      createdCount > 0
        ? `Added ${data.department.id} with ${createdCount} unit${createdCount === 1 ? '' : 's'}.`
        : `Added ${data.department.id}.`
    );
  };

  const handleExecutePayout = async (input: {
    department: DepartmentName;
    amount: number;
    method: 'Stripe Payout' | 'Bank Payout';
    month: string;
  }) => {
    const res = await apiFetch('/api/payouts', {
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
    const res = await apiFetch(`/api/transactions/${encodeURIComponent(txnId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleCreateExtra = async (input: {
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
  }): Promise<ExtraBill | null> => {
    const res = await apiFetch('/api/extra-bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    showToast(`Added extra bill for ${input.customerName}.`);
    return data.extraBill || null;
  };

  const handleUpdateExtra = async (id: string, patch: Partial<ExtraBill>) => {
    const res = await apiFetch(`/api/extra-bills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
  };

  const handleDeleteExtra = async (id: string) => {
    const res = await apiFetch(`/api/extra-bills/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    showToast('Removed extra billing entry.');
  };

  const handleRecordExtraPayment = async (input: {
    extraBillId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
  }) => {
    const res = await apiFetch(
      `/api/extra-bills/${encodeURIComponent(input.extraBillId)}/payment`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: input.amount,
          method: input.method,
          receivedBy: input.receivedBy,
        }),
      }
    );
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    showToast(`Recorded ${formatPHP(input.amount)} extra payment.`);
  };

  const handleCarryForwardExtra = async (month: string) => {
    const res = await apiFetch('/api/extra-bills/carry-forward', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ month }),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.state) setLedger(data.state);
    const createdCount = data.created?.length || 0;
    const updatedCount = data.updated?.length || 0;
    if (createdCount === 0 && updatedCount === 0) {
      showToast(`No prior extra accounts to carry over into ${data.monthLabel}.`);
    } else {
      showToast(
        `Extra ${data.monthLabel}: ${createdCount} carried over, ${updatedCount} updated.`
      );
    }
  };

  const handleExportCsv = async (departmentFilter: 'All' | DepartmentName) => {
    const res = await apiFetch(
      `/api/transactions/export?department=${encodeURIComponent(departmentFilter)}`
    );
    if (!res.ok) return;
    const blob = await res.blob();
    saveAs(blob, 'svc-transactions-report.csv');
  };

  const handleLogout = async () => {
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'SVC-Billing-Admin',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
      });
    } catch {
      // Clear local session regardless of network outcome
    }
    setIsAuthenticated(false);
    setAuthToken(null);
    setSignedInUsername(null);
    setLedger(null);
    setAuthNotice(null);
    setEditingBillId(null);
    setEditingUnit(null);
    setEditingTenant(undefined);
    setAddingFloorBuilding(false);
    setPrintTargets(null);
    refreshAuthStatus();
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

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Checking administrator session...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <AdminLoginView
        needsSetup={needsSetup}
        adminUsername={adminUsername}
        initialNotice={authNotice}
        onAuthenticated={(token, username) => {
          setLoading(true);
          setError(null);
          setIsAuthenticated(true);
          setAuthToken(token);
          setSignedInUsername(username);
          setNeedsSetup(false);
          setAuthNotice(null);
        }}
      />
    );
  }

  if (loading || (!ledger && !error)) {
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
    { id: 'extra', label: 'Extra', icon: <Car className="w-4 h-4" /> },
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
                {ledger.units.length} Units · Dept Payouts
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
            {ledger.departments.map((d) => {
              const dept = d.id;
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

        {/* Admin Account + Real-time Stream Footer */}
        <div className="border-t border-slate-100">
          <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-slate-50/70 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[#282366] shrink-0" />
              <span className="text-xs font-medium text-slate-700 truncate">
                {signedInUsername || adminUsername}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-3 h-3" />
              Sign out
            </button>
          </div>
          <div className="px-4 py-3 text-xs text-slate-500 flex items-center justify-between">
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
                {activeTab === 'extra' && 'Extra Billing'}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-0.5">
                {activeTab === 'dashboard' && 'Monthly ledger'}
                {activeTab === 'billing' && formatMonthLabel(selectedMonth)}
                {activeTab === 'units' && 'Units'}
                {activeTab === 'tenants' && 'Tenants'}
                {activeTab === 'reports' && 'Department reports & payouts'}
                {activeTab === 'extra' && formatMonthLabel(selectedMonth)}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {activeTab === 'dashboard' &&
                  `${formatMonthLabel(selectedMonth)} · ${dashboardMetrics.openBillsCount} of ${monthBills.length} bills still open`}
                {activeTab === 'billing' &&
                  'Generate the month, then open a unit to enter electric and water bills, process payments, or print receipts.'}
                {activeTab === 'units' &&
                  `${dashboardMetrics.occupied} occupied · ${dashboardMetrics.totalUnits - dashboardMetrics.occupied} vacant · ${dashboardMetrics.totalUnits} total`}
                {activeTab === 'tenants' &&
                  `${ledger.tenants.filter((t) => t.status === 'Active').length} active · ${dashboardMetrics.totalUnits - dashboardMetrics.occupied} available units`}
                {activeTab === 'reports' &&
                  'Instantaneous WebSocket-synced transaction ledger and payout controls by department.'}
                {activeTab === 'extra' &&
                  'Non-tenant accounts & businesses — jeepney parking, outside vehicles, water, and electricity.'}
              </p>
            </div>

            {/* Right-aligned Contextual Controls */}
            <div className="flex flex-wrap items-center gap-3">
              {(activeTab === 'dashboard' || activeTab === 'reports') && (
                <MonthPicker
                  value={selectedMonth}
                  onChange={setSelectedMonth}
                  ariaLabel="Select month"
                />
              )}

              {activeTab === 'dashboard' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={syncingPrevious}
                    onClick={handleSyncPreviousUnpaid}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 text-[#282366] ${syncingPrevious ? 'animate-spin' : ''}`} />
                    {syncingPrevious ? 'Syncing...' : 'Sync prev. unpaid'}
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateBills}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    {generating ? 'Generating...' : 'Generate bills'}
                  </button>
                </div>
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

              {activeTab === 'extra' && (
                <button
                  type="button"
                  disabled={
                    (ledger.extraBills || []).filter((e) => e.month === selectedMonth).length === 0
                  }
                  onClick={() => {
                    const monthExtras = (ledger.extraBills || [])
                      .filter((e) => e.month === selectedMonth)
                      .map(computeExtraBill)
                      .map(extraBillToPrintBill);
                    if (monthExtras.length > 0) {
                      setPrintTargets({
                        title: `${formatMonthLabel(selectedMonth)} Extra Billing`,
                        bills: monthExtras,
                      });
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print bills
                </button>
              )}

              {(activeTab === 'units' || activeTab === 'tenants') && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAddingFloorBuilding(true)}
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
                </div>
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
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      Unit ledger
                    </h2>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {dashboardSearch.trim() || dashboardStatusFilter !== 'all'
                        ? `${filteredDashboardBills.length} of ${monthBills.length} bills`
                        : `${monthBills.length} of ${dashboardMetrics.totalUnits} units · tap a unit to itemise`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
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
                          onClick={() => setDashboardStatusFilter(opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            dashboardStatusFilter === opt.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={dashboardSearch}
                        onChange={(e) => setDashboardSearch(e.target.value)}
                        placeholder="Search unit, tenant, floor, vehicle..."
                        aria-label="Search dashboard ledger"
                        className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                      />
                      {dashboardSearch && (
                        <button
                          type="button"
                          onClick={() => setDashboardSearch('')}
                          aria-label="Clear dashboard search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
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
                      {filteredDashboardBills.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-sm text-slate-500">
                            {monthBills.length === 0
                              ? `No bills generated for ${formatMonthLabel(selectedMonth)} yet. Click “Generate bills” above to create them.`
                              : dashboardSearch.trim()
                                ? `No bills matching "${dashboardSearch.trim()}" in ${formatMonthLabel(selectedMonth)}.`
                                : `No ${dashboardStatusFilter.toLowerCase()} bills in ${formatMonthLabel(selectedMonth)}.`}
                          </td>
                        </tr>
                      ) : (
                        filteredDashboardBills.map((bill) => (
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
                              {bill.electricAmount > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.electricAmount)}</div>
                                  {bill.electric.rate > 0 && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.electricUsed} kWh × ₱{bill.electric.rate}
                                    </div>
                                  )}
                                  {bill.unpaidElectricAmount > 0 && (
                                    <div className="text-[11px] text-amber-700 font-normal">
                                      Unpaid: {formatPHP(bill.unpaidElectricAmount)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.waterAmount > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.waterAmount)}</div>
                                  {bill.water.rate > 0 && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.waterUsed} m³ × ₱{bill.water.rate}
                                    </div>
                                  )}
                                  {bill.unpaidWaterAmount > 0 && (
                                    <div className="text-[11px] text-amber-700 font-normal">
                                      Unpaid: {formatPHP(bill.unpaidWaterAmount)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.parkingFee > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.parkingFee)}</div>
                                  {bill.parkingVehicleType && bill.parkingVehicleType !== 'None' && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.parkingVehicleType}
                                    </div>
                                  )}
                                </div>
                              ) : bill.parkingVehicleType && bill.parkingVehicleType !== 'None' ? (
                                <span className="text-xs text-slate-500">{bill.parkingVehicleType}</span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums">
                              <div>{formatPHP(bill.totalDue)}</div>
                              {bill.previousBalance > 0 && (
                                <div className="text-[11px] text-amber-700 font-normal">
                                  Prev. Bal: {formatPHP(bill.previousBalance)}
                                </div>
                              )}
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
                    <MonthPicker
                      value={selectedMonth}
                      onChange={setSelectedMonth}
                      className="w-full"
                      ariaLabel="Select billing month"
                    />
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
                      onChange={(e) => setElectricRate(e.target.value)}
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
                      onChange={(e) => setWaterRate(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={generating}
                      onClick={handleGenerateBills}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      {generating ? 'Generating...' : 'Generate bills'}
                    </button>
                    <button
                      type="button"
                      disabled={syncingPrevious}
                      onClick={handleSyncPreviousUnpaid}
                      title="Pull unpaid electric, water, and rent balances from the previous month into all bills for this month"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 text-[#282366] ${syncingPrevious ? 'animate-spin' : ''}`} />
                      Sync unpaid
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  Carries forward unpaid electric, water, and remaining balances from the prior month, and calculates Current (kWh / m³) × Rate + Unpaid.
                </p>
              </div>

              {/* Department Filter + Billing Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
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

                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={billingSearch}
                    onChange={(e) => setBillingSearch(e.target.value)}
                    placeholder="Search unit, tenant, status, vehicle..."
                    aria-label="Search billing"
                    className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                  />
                  {billingSearch && (
                    <button
                      type="button"
                      onClick={() => setBillingSearch('')}
                      aria-label="Clear billing search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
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
                            {billingSearch.trim()
                              ? `No bills matching "${billingSearch.trim()}" in ${deptFilter} (${formatMonthLabel(selectedMonth)}).`
                              : `No bills found for ${deptFilter} in ${formatMonthLabel(selectedMonth)}.`}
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
                              {bill.electricAmount > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.electricAmount)}</div>
                                  {bill.electric.rate > 0 && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.electricUsed} kWh × ₱{bill.electric.rate}
                                    </div>
                                  )}
                                  {bill.unpaidElectricAmount > 0 && (
                                    <div className="text-[11px] text-amber-700 font-normal">
                                      Unpaid: {formatPHP(bill.unpaidElectricAmount)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.waterAmount > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.waterAmount)}</div>
                                  {bill.water.rate > 0 && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.waterUsed} m³ × ₱{bill.water.rate}
                                    </div>
                                  )}
                                  {bill.unpaidWaterAmount > 0 && (
                                    <div className="text-[11px] text-amber-700 font-normal">
                                      Unpaid: {formatPHP(bill.unpaidWaterAmount)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums">
                              {bill.parkingFee > 0 ? (
                                <div>
                                  <div>{formatPHP(bill.parkingFee)}</div>
                                  {bill.parkingVehicleType && bill.parkingVehicleType !== 'None' && (
                                    <div className="text-[11px] text-slate-500 font-normal">
                                      {bill.parkingVehicleType}
                                    </div>
                                  )}
                                </div>
                              ) : bill.parkingVehicleType && bill.parkingVehicleType !== 'None' ? (
                                <span className="text-xs text-slate-500">{bill.parkingVehicleType}</span>
                              ) : (
                                '—'
                              )}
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
            <div className="space-y-5">
              {/* Units Search & Occupancy Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                  {(
                    [
                      { id: 'all', label: 'All Units' },
                      { id: 'occupied', label: 'Occupied' },
                      { id: 'vacant', label: 'Vacant' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setUnitOccupancyFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        unitOccupancyFilter === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {totalMatchedUnits} of {ledger.units.length} units
                  </span>
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={unitsSearch}
                      onChange={(e) => setUnitsSearch(e.target.value)}
                      placeholder="Search unit code, floor, tenant, vehicle..."
                      aria-label="Search units"
                      className="w-full pl-8 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                    />
                    {unitsSearch && (
                      <button
                        type="button"
                        onClick={() => setUnitsSearch('')}
                        aria-label="Clear units search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {filteredUnitsByDepartment.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center space-y-2">
                  <p className="text-sm text-slate-500">
                    No units match your search{unitsSearch.trim() ? ` "${unitsSearch.trim()}"` : ''}.
                  </p>
                  {(unitsSearch || unitOccupancyFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setUnitsSearch('');
                        setUnitOccupancyFilter('all');
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#282366] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {filteredUnitsByDepartment.map(({ department: dept, units: deptUnits }) => (
                    <div key={dept} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                          {dept}
                        </h2>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {deptUnits.length} {deptUnits.length === 1 ? 'unit' : 'units'}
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
                                {(unit.defaultParkingFee > 0 ||
                                  (unit.parkingVehicleType && unit.parkingVehicleType !== 'None')) && (
                                  <div className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
                                    Parking: {formatPHP(unit.defaultParkingFee)}
                                    {unit.parkingVehicleType && unit.parkingVehicleType !== 'None'
                                      ? ` · ${unit.parkingVehicleType}`
                                      : ''}
                                  </div>
                                )}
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
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 4: TENANTS */}
          {activeTab === 'tenants' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'All Tenants' },
                      { id: 'Active', label: 'Active' },
                      { id: 'Moved out', label: 'Moved out' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTenantStatusFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        tenantStatusFilter === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {filteredTenants.length} of {ledger.tenants.length}
                  </span>
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tenantsSearch}
                      onChange={(e) => setTenantsSearch(e.target.value)}
                      placeholder="Search tenant, unit, contact..."
                      aria-label="Search tenants"
                      className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                    />
                    {tenantsSearch && (
                      <button
                        type="button"
                        onClick={() => setTenantsSearch('')}
                        aria-label="Clear tenant search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={
                      clearingTenantsHistory ||
                      (ledger.tenants.length === 0 &&
                        ledger.bills.length === 0 &&
                        ledger.transactions.filter((t) => t.department !== 'Extra').length === 0)
                    }
                    onClick={() => setConfirmClearTenantsHistory(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete all history
                  </button>
                </div>
              </div>

              {confirmClearTenantsHistory && (
                <div className="px-6 py-3.5 bg-rose-50 border-b border-rose-200 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-rose-800 font-medium">
                    Delete all tenants, tenant bills, and payment history? All floors and units will remain intact and marked Vacant.
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={clearingTenantsHistory}
                      onClick={() => setConfirmClearTenantsHistory(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={clearingTenantsHistory}
                      onClick={handleClearAllTenantsHistory}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {clearingTenantsHistory ? 'Deleting...' : 'Confirm delete all'}
                    </button>
                  </div>
                </div>
              )}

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
                    {filteredTenants.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                          {tenantsSearch.trim()
                            ? `No tenants matching "${tenantsSearch.trim()}".`
                            : 'No tenants match the selected filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredTenants.map((tenant) => {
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
                      })
                    )}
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
              onExecutePayout={handleExecutePayout}
              onDeleteTransaction={handleDeleteTransaction}
              onPrintBillById={handlePrintBillById}
              onExportCsv={handleExportCsv}
            />
          )}

          {/* VIEW 6: EXTRA BILLING (NON-TENANT / EXTERNAL BUSINESS) */}
          {activeTab === 'extra' && (
            <ExtraBillingView
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              extraBills={ledger.extraBills || []}
              electricRate={electricRate}
              waterRate={waterRate}
              onChangeElectricRate={setElectricRate}
              onChangeWaterRate={setWaterRate}
              onCreateExtra={handleCreateExtra}
              onUpdateExtra={handleUpdateExtra}
              onDeleteExtra={handleDeleteExtra}
              onRecordExtraPayment={handleRecordExtraPayment}
              onCarryForwardExtra={handleCarryForwardExtra}
              onPrintExtraBills={(title, bills) => setPrintTargets({ title, bills })}
            />
          )}
        </div>
      </main>

      {/* Slide-Over Drawers */}
      {editingBill && (
        <BillDrawer
          bill={editingBill}
          previousBill={editingPreviousBill}
          stripeStatus={stripeStatus}
          onClose={() => setEditingBillId(null)}
          onSaveBill={handleSaveBill}
          onRefreshPrevious={handleRefreshPreviousBill}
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
          tenants={ledger.tenants}
          departments={ledger.departments}
          onClose={() => setEditingTenant(undefined)}
          onAddFloorBuilding={() => setAddingFloorBuilding(true)}
          onSave={handleSaveTenant}
        />
      )}

      {addingFloorBuilding && (
        <FloorBuildingDrawer
          onClose={() => setAddingFloorBuilding(false)}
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
