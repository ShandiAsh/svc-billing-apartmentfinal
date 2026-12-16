import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  Bill,
  computeBill,
  computeExtraBill,
  DepartmentConfig,
  DepartmentName,
  ExtraBill,
  formatMonthLabel,
  getPreviousMonthShortName,
  LedgerState,
  PaymentMethod,
  Tenant,
  Transaction,
  Unit,
} from '../src/types.ts';

const LOCAL_LEDGER_PATH = path.resolve(process.cwd(), 'data', 'ledger.json');
const LOCAL_ADMIN_AUTH_PATH = path.resolve(process.cwd(), 'data', '.admin-auth.json');

export interface AdminCredentialRecord {
  username: string;
  passwordHash: string;
  claimedAt: string;
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    return null;
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

function createInitialSeed(): LedgerState {
  const departments: DepartmentConfig[] = [
    {
      id: 'Basement',
      code: 'DEPT-B',
      payoutMode: 'daily_batch',
      stripeDestinationId: '',
      bankAccountLabel: 'BDO Basement Operations ••2104',
      autoDeductStripeFee: true,
      managerName: 'Justine Medina',
    },
    {
      id: 'Ground Floor',
      code: 'DEPT-GF',
      payoutMode: 'instant',
      stripeDestinationId: '',
      bankAccountLabel: 'BPI Ground Wing ••8831',
      autoDeductStripeFee: true,
      managerName: 'Felipa Bolilla',
    },
    {
      id: '2nd Floor',
      code: 'DEPT-2F',
      payoutMode: 'instant',
      stripeDestinationId: '',
      bankAccountLabel: 'Metrobank 2F Dept ••4490',
      autoDeductStripeFee: true,
      managerName: 'Ritchellyn Uy',
    },
    {
      id: '3rd Floor',
      code: 'DEPT-3F',
      payoutMode: 'instant',
      stripeDestinationId: '',
      bankAccountLabel: 'UnionBank 3F Dept ••7129',
      autoDeductStripeFee: true,
      managerName: 'Ms. Irish',
    },
    {
      id: '4th Floor',
      code: 'DEPT-4F',
      payoutMode: 'instant',
      stripeDestinationId: '',
      bankAccountLabel: 'BDO 4F Executive Wing ••9052',
      autoDeductStripeFee: true,
      managerName: 'Ms. Eliza Martinez',
    },
  ];

  const unitRoster: Array<{
    code: string;
    displayCode: string;
    label: string;
    department: DepartmentName;
    rent: number;
    parking: number;
    vehicleType?: string;
    tenantName: string | null;
    contact?: string;
  }> = [
    // Basement (B1 - B6)
    { code: 'B1', displayCode: 'B-1', label: 'Basement 1', department: 'Basement', rent: 4500, parking: 0, tenantName: 'Justine Medina', contact: '09171234501' },
    { code: 'B2', displayCode: 'B-2', label: 'Basement 2', department: 'Basement', rent: 4500, parking: 0, tenantName: 'Caitlin Batilago', contact: '09171234502' },
    { code: 'B3', displayCode: 'B-3', label: 'Basement 3', department: 'Basement', rent: 4500, parking: 0, tenantName: 'Ailyn Mae Sarad', contact: '09171234503' },
    { code: 'B4', displayCode: 'B-4', label: 'Basement 4', department: 'Basement', rent: 4500, parking: 0, tenantName: null },
    { code: 'B5', displayCode: 'B-5', label: 'Basement 5', department: 'Basement', rent: 4500, parking: 0, tenantName: 'John Vicariato', contact: '09171234505' },
    { code: 'B6', displayCode: 'B-6', label: 'Basement 6', department: 'Basement', rent: 4500, parking: 0, tenantName: 'John Vicariato (Unit 2)', contact: '09171234505' },

    // Ground Floor (GF1 - GF2)
    { code: 'GF1', displayCode: 'G-1', label: 'Ground Floor 1', department: 'Ground Floor', rent: 7000, parking: 0, tenantName: 'Felipa Bolilla', contact: '09182345601' },
    { code: 'GF2', displayCode: 'G-2', label: 'Ground Floor 2', department: 'Ground Floor', rent: 7000, parking: 500, vehicleType: 'Motorcycle', tenantName: 'Mitch Russel', contact: '09182345602' },

    // 2nd Floor (2F1 - 2F5)
    { code: '2F1', displayCode: '2F-1', label: '2nd Floor 1', department: '2nd Floor', rent: 5500, parking: 0, tenantName: 'Ritchellyn Uy', contact: '09193456701' },
    { code: '2F2', displayCode: '2F-2', label: '2nd Floor 2', department: '2nd Floor', rent: 5500, parking: 0, tenantName: 'Martin Tomal', contact: '09193456702' },
    { code: '2F3', displayCode: '2F-3', label: '2nd Floor 3', department: '2nd Floor', rent: 5500, parking: 0, tenantName: 'Oswald Trani', contact: '09193456703' },
    { code: '2F4', displayCode: '2F-4', label: '2nd Floor 4', department: '2nd Floor', rent: 5500, parking: 0, tenantName: 'Ma. Elena Malacaste', contact: '09193456704' },
    { code: '2F5', displayCode: '2F-5', label: '2nd Floor 5', department: '2nd Floor', rent: 5500, parking: 0, tenantName: 'Regie Ann Mirasol', contact: '09193456705' },

    // 3rd Floor (3F1 - 3F5)
    { code: '3F1', displayCode: '3F-1', label: '3rd Floor 1', department: '3rd Floor', rent: 5500, parking: 0, tenantName: 'Morales', contact: '09204567801' },
    { code: '3F2', displayCode: '3F-2', label: '3rd Floor 2', department: '3rd Floor', rent: 5500, parking: 0, tenantName: 'Jason Escuido', contact: '09204567802' },
    { code: '3F3', displayCode: '3F-3', label: '3rd Floor 3', department: '3rd Floor', rent: 7000, parking: 0, tenantName: 'MS. IRISH', contact: '09204567803' },
    { code: '3F4', displayCode: '3F-4', label: '3rd Floor 4', department: '3rd Floor', rent: 5500, parking: 0, tenantName: 'Mark Anthony Villafranca', contact: '09204567804' },
    { code: '3F5', displayCode: '3F-5', label: '3rd Floor 5', department: '3rd Floor', rent: 5500, parking: 0, tenantName: 'Francis Panaban', contact: '09204567805' },

    // 4th Floor (4F1 - 4F6)
    { code: '4F1', displayCode: '4F-1', label: '4th Floor 1', department: '4th Floor', rent: 5000, parking: 500, vehicleType: 'Motorcycle', tenantName: 'Dano, Karl Joshua', contact: '09215678901' },
    { code: '4F2', displayCode: '4F-2', label: '4th Floor 2', department: '4th Floor', rent: 6500, parking: 1000, vehicleType: 'Sedan / Car', tenantName: 'MS. ELIZA MARTINEZ', contact: '09215678902' },
    { code: '4F3', displayCode: '4F-3', label: '4th Floor 3', department: '4th Floor', rent: 5500, parking: 0, tenantName: 'Montellano, Calosa', contact: '09215678903' },
    { code: '4F4', displayCode: '4F-4', label: '4th Floor 4', department: '4th Floor', rent: 5500, parking: 0, tenantName: 'Liwagon, Marshi Mae', contact: '09215678904' },
    { code: '4F5', displayCode: '4F-5', label: '4th Floor 5', department: '4th Floor', rent: 5500, parking: 0, tenantName: 'Bolali, Rombeth', contact: '09215678905' },
    { code: '4F6', displayCode: '4F-6', label: '4th Floor 6', department: '4th Floor', rent: 5500, parking: 0, tenantName: 'Revilla, Yen', contact: '09215678906' },
  ];

  const units: Unit[] = [];
  const tenants: Tenant[] = [];

  unitRoster.forEach((item, idx) => {
    const unitId = `unit_${item.code}`;
    let tenantId: string | null = null;
    if (item.tenantName) {
      tenantId = `ten_${item.code}`;
      tenants.push({
        id: tenantId,
        fullName: item.tenantName,
        unitId,
        contactNumber: item.contact || '',
        email: '',
        moveInDate: '2026-06-01',
        status: 'Active',
        notes: '',
      });
    }
    units.push({
      id: unitId,
      code: item.code,
      displayCode: item.displayCode,
      label: item.label,
      department: item.department,
      monthlyRent: item.rent,
      defaultParkingFee: item.parking,
      parkingVehicleType: item.vehicleType || '',
      notes: '',
      tenantId,
    });
  });

  // Seed November 2026 bills matching the attached paper invoice template (3F-3 Ms. Irish & 4F-2 Ms. Eliza Martinez)
  // plus active department units so all 5 departments have rich initial ledger data
  const bills: Bill[] = [
    {
      id: 'bill_2026-11_3F3',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_3F3',
      unitCode: '3F3',
      displayCode: '3F-3',
      unitLabel: '3rd Floor 3',
      department: '3rd Floor',
      tenantId: 'ten_3F3',
      tenantName: 'MS. IRISH',
      rent: 7000,
      parkingFee: 0,
      previousBalance: 0,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 113, rate: 19 },
      water: { previous: 0, current: 17, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 0,
      updatedAt: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'bill_2026-11_4F2',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_4F2',
      unitCode: '4F2',
      displayCode: '4F-2',
      unitLabel: '4th Floor 2',
      department: '4th Floor',
      tenantId: 'ten_4F2',
      tenantName: 'MS. ELIZA MARTINEZ',
      rent: 6500,
      parkingFee: 1000,
      parkingVehicleType: 'Sedan / Car',
      previousBalance: 59869,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 321, rate: 19 },
      water: { previous: 0, current: 20, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 0,
      updatedAt: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'bill_2026-11_B1',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_B1',
      unitCode: 'B1',
      displayCode: 'B-1',
      unitLabel: 'Basement 1',
      department: 'Basement',
      tenantId: 'ten_B1',
      tenantName: 'Justine Medina',
      rent: 4500,
      parkingFee: 0,
      previousBalance: 0,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 75, rate: 19 },
      water: { previous: 0, current: 12, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 6345,
      updatedAt: '2026-12-01T09:15:00.000Z',
    },
    {
      id: 'bill_2026-11_GF1',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_GF1',
      unitCode: 'GF1',
      displayCode: 'G-1',
      unitLabel: 'Ground Floor 1',
      department: 'Ground Floor',
      tenantId: 'ten_GF1',
      tenantName: 'Felipa Bolilla',
      rent: 7000,
      parkingFee: 0,
      previousBalance: 0,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 130, rate: 19 },
      water: { previous: 0, current: 16, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 10030,
      updatedAt: '2026-12-01T10:30:00.000Z',
    },
    {
      id: 'bill_2026-11_2F1',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_2F1',
      unitCode: '2F1',
      displayCode: '2F-1',
      unitLabel: '2nd Floor 1',
      department: '2nd Floor',
      tenantId: 'ten_2F1',
      tenantName: 'Ritchellyn Uy',
      rent: 5500,
      parkingFee: 0,
      previousBalance: 0,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 78, rate: 19 },
      water: { previous: 0, current: 12, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 7402,
      updatedAt: '2026-12-01T11:05:00.000Z',
    },
    {
      id: 'bill_2026-11_4F1',
      month: '2026-11',
      monthLabel: 'November 2026',
      billingDate: '12-01-2026',
      unitId: 'unit_4F1',
      unitCode: '4F1',
      displayCode: '4F-1',
      unitLabel: '4th Floor 1',
      department: '4th Floor',
      tenantId: 'ten_4F1',
      tenantName: 'Dano, Karl Joshua',
      rent: 5000,
      parkingFee: 500,
      parkingVehicleType: 'Motorcycle',
      previousBalance: 0,
      previousBalanceLabel: 'Month of October',
      electric: { previous: 0, current: 80, rate: 19 },
      water: { previous: 0, current: 15, rate: 35 },
      unpaidElectric: 0,
      unpaidWater: 0,
      otherFee: 0,
      otherFeeLabel: '',
      paidAmount: 7545,
      updatedAt: '2026-12-01T14:20:00.000Z',
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'txn_seed_b1',
      type: 'payment',
      createdAt: '2026-12-01T09:15:00.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: 'Basement',
      unitId: 'unit_B1',
      unitCode: 'B1',
      displayCode: 'B-1',
      tenantName: 'Justine Medina',
      billId: 'bill_2026-11_B1',
      amount: 6345,
      stripeFee: 0,
      netAmount: 6345,
      method: 'Cash',
      status: 'Succeeded',
      receivedBy: 'SVC Front Desk',
      paidDateLabel: '12-01-2026',
      reference: 'OR-20261201-01',
    },
    {
      id: 'txn_seed_gf1',
      type: 'payment',
      createdAt: '2026-12-01T10:30:00.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: 'Ground Floor',
      unitId: 'unit_GF1',
      unitCode: 'GF1',
      displayCode: 'G-1',
      tenantName: 'Felipa Bolilla',
      billId: 'bill_2026-11_GF1',
      amount: 10030,
      stripeFee: 355.98,
      netAmount: 9674.02,
      method: 'Stripe Card',
      status: 'Succeeded',
      stripePaymentIntentId: 'pi_3QRxGF1SvcLedger01',
      receivedBy: 'Stripe Checkout',
      paidDateLabel: '12-01-2026',
      reference: 'STR-GF1-8831',
    },
    {
      id: 'txn_seed_gf1_payout',
      type: 'payout',
      createdAt: '2026-12-01T10:30:05.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: 'Ground Floor',
      amount: 9674.02,
      stripeFee: 0,
      netAmount: 9674.02,
      method: 'Stripe Payout',
      status: 'Succeeded',
      stripePayoutId: 'po_1QRxGF1DeptPayout',
      receivedBy: 'BPI Ground Wing ••8831',
      paidDateLabel: '12-01-2026',
      reference: 'AUTO-PO-GF-01',
    },
    {
      id: 'txn_seed_2f1',
      type: 'payment',
      createdAt: '2026-12-01T11:05:00.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: '2nd Floor',
      unitId: 'unit_2F1',
      unitCode: '2F1',
      displayCode: '2F-1',
      tenantName: 'Ritchellyn Uy',
      billId: 'bill_2026-11_2F1',
      amount: 7402,
      stripeFee: 266.67,
      netAmount: 7135.33,
      method: 'Stripe Link',
      status: 'Succeeded',
      stripePaymentIntentId: 'pi_3QRx2F1SvcLedger02',
      receivedBy: 'Stripe Link',
      paidDateLabel: '12-01-2026',
      reference: 'STR-2F1-4490',
    },
    {
      id: 'txn_seed_2f1_payout',
      type: 'payout',
      createdAt: '2026-12-01T11:05:04.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: '2nd Floor',
      amount: 7135.33,
      stripeFee: 0,
      netAmount: 7135.33,
      method: 'Stripe Payout',
      status: 'Succeeded',
      stripePayoutId: 'po_1QRx2F1DeptPayout',
      receivedBy: 'Metrobank 2F Dept ••4490',
      paidDateLabel: '12-01-2026',
      reference: 'AUTO-PO-2F-01',
    },
    {
      id: 'txn_seed_4f1',
      type: 'payment',
      createdAt: '2026-12-01T14:20:00.000Z',
      month: '2026-11',
      monthLabel: 'November 2026',
      department: '4th Floor',
      unitId: 'unit_4F1',
      unitCode: '4F1',
      displayCode: '4F-1',
      tenantName: 'Dano, Karl Joshua',
      billId: 'bill_2026-11_4F1',
      amount: 7545,
      stripeFee: 0,
      netAmount: 7545,
      method: 'Bank Transfer',
      status: 'Succeeded',
      receivedBy: 'Treasury Desk',
      paidDateLabel: '12-01-2026',
      reference: 'BDO-4F1-1904',
    },
  ];

  return {
    departments,
    units,
    tenants,
    bills,
    extraBills: [],
    transactions,
    processedStripeEventIds: [],
    settings: {
      defaultElectricRate: 19,
      defaultWaterRate: 35,
      organizationName: 'SVC Property & Department Billing',
      autoGenerateDay: 1,
    },
  };
}

class LedgerStore {
  private state: LedgerState = createInitialSeed();
  private adminAuth: AdminCredentialRecord | null = null;
  private initialized = false;

  /**
   * Loads the ledger from Supabase into memory if configured, otherwise falls
   * back to data/ledger.json or the built-in seed. Must be awaited once before
   * the store is used.
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    this.loadAdminAuth();
    const supabase = getSupabaseAdmin();
    if (supabase) {
      if (!this.adminAuth) {
        try {
          const { data: authRow, error: authErr } = await supabase
            .from('admin_auth')
            .select('username, password_hash, claimed_at')
            .eq('id', 1)
            .maybeSingle();
          if (
            !authErr &&
            authRow &&
            typeof authRow.username === 'string' &&
            typeof authRow.password_hash === 'string' &&
            authRow.password_hash.includes(':')
          ) {
            this.adminAuth = {
              username: authRow.username.trim(),
              passwordHash: authRow.password_hash,
              claimedAt: authRow.claimed_at || new Date().toISOString(),
            };
          }
        } catch {
          // Optional Supabase admin_auth table not provisioned — local file/env fallback applies
        }
      }
      try {
        const { data, error } = await supabase
          .from('ledger_state')
          .select('state')
          .eq('id', 1)
          .maybeSingle();
        if (error) throw error;
        if (data) {
          this.state = data.state as LedgerState;
          if (this.normalizeUtilityBills()) {
            await this.flush();
          }
          this.initialized = true;
          return;
        }
        this.loadLocalOrSeed();
        this.normalizeUtilityBills();
        await this.flush();
        this.initialized = true;
        return;
      } catch (err) {
        console.warn(
          '[AI Studio] Supabase unavailable — falling back to local ledger:',
          err instanceof Error ? err.message : err
        );
      }
    }
    this.loadLocalOrSeed();
    if (this.normalizeUtilityBills()) {
      await this.flush();
    }
    this.initialized = true;
  }

  /** Converts legacy subtraction-based seed bills so current holds usage and previous holds past bill reference. */
  private normalizeUtilityBills(): boolean {
    let changed = false;
    if (!Array.isArray(this.state.extraBills)) {
      this.state.extraBills = [];
      changed = true;
    }
    if (!this.state.settings.defaultElectricRate || this.state.settings.defaultElectricRate <= 0) {
      this.state.settings.defaultElectricRate = 19;
      changed = true;
    }
    if (!this.state.settings.defaultWaterRate || this.state.settings.defaultWaterRate <= 0) {
      this.state.settings.defaultWaterRate = 35;
      changed = true;
    }
    const seedUsage: Record<
      string,
      {
        oldEPrev: number;
        oldECurr: number;
        eAmt: number;
        eUsed: number;
        oldWPrev: number;
        oldWCurr: number;
        wAmt: number;
        wUsed: number;
      }
    > = {
      'bill_2026-11_3F3': { oldEPrev: 4068, oldECurr: 4181, eAmt: 2147, eUsed: 113, oldWPrev: 2040, oldWCurr: 2057, wAmt: 595, wUsed: 17 },
      'bill_2026-11_4F2': { oldEPrev: 3100, oldECurr: 3421, eAmt: 6099, eUsed: 321, oldWPrev: 1120, oldWCurr: 1140, wAmt: 700, wUsed: 20 },
      'bill_2026-11_B1': { oldEPrev: 1200, oldECurr: 1275, eAmt: 1425, eUsed: 75, oldWPrev: 810, oldWCurr: 822, wAmt: 420, wUsed: 12 },
      'bill_2026-11_GF1': { oldEPrev: 2200, oldECurr: 2330, eAmt: 2470, eUsed: 130, oldWPrev: 940, oldWCurr: 956, wAmt: 560, wUsed: 16 },
      'bill_2026-11_2F1': { oldEPrev: 1850, oldECurr: 1928, eAmt: 1482, eUsed: 78, oldWPrev: 615, oldWCurr: 627, wAmt: 420, wUsed: 12 },
      'bill_2026-11_4F1': { oldEPrev: 1500, oldECurr: 1580, eAmt: 1520, eUsed: 80, oldWPrev: 480, oldWCurr: 495, wAmt: 525, wUsed: 15 },
    };
    for (const bill of this.state.bills) {
      const seed = seedUsage[bill.id];
      if (seed) {
        if (
          bill.electric &&
          ((bill.electric.previous === seed.oldEPrev && bill.electric.current === seed.oldECurr) ||
            (bill.electric.rate === 0 && bill.electric.previous === 0 && bill.electric.current === seed.eAmt))
        ) {
          bill.electric = { previous: 0, current: seed.eUsed, rate: 19 };
          changed = true;
        }
        if (
          bill.water &&
          ((bill.water.previous === seed.oldWPrev && bill.water.current === seed.oldWCurr) ||
            (bill.water.rate === 0 && bill.water.previous === 0 && bill.water.current === seed.wAmt))
        ) {
          bill.water = { previous: 0, current: seed.wUsed, rate: 35 };
          changed = true;
        }
      }
    }
    return changed;
  }

  private loadAdminAuth(): void {
    try {
      if (fs.existsSync(LOCAL_ADMIN_AUTH_PATH)) {
        const raw = fs.readFileSync(LOCAL_ADMIN_AUTH_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AdminCredentialRecord>;
        if (
          parsed &&
          typeof parsed.username === 'string' &&
          parsed.username.trim() &&
          typeof parsed.passwordHash === 'string' &&
          parsed.passwordHash.includes(':')
        ) {
          this.adminAuth = {
            username: parsed.username.trim(),
            passwordHash: parsed.passwordHash,
            claimedAt: parsed.claimedAt || new Date().toISOString(),
          };
        }
      }
    } catch {
      this.adminAuth = null;
    }
  }

  getAdminCredential(): AdminCredentialRecord | null {
    return this.adminAuth;
  }

  claimAdminCredential(username: string, passwordHash: string): AdminCredentialRecord {
    if (this.adminAuth) {
      throw new Error('Admin account has already been configured.');
    }
    const record: AdminCredentialRecord = {
      username: username.trim(),
      passwordHash,
      claimedAt: new Date().toISOString(),
    };
    this.adminAuth = record;
    try {
      fs.mkdirSync(path.dirname(LOCAL_ADMIN_AUTH_PATH), { recursive: true });
      fs.writeFileSync(LOCAL_ADMIN_AUTH_PATH, JSON.stringify(record, null, 2), {
        encoding: 'utf-8',
        mode: 0o600,
      });
    } catch {
      // Ephemeral/read-only filesystem — remains in memory for the running process
    }
    const supabase = getSupabaseAdmin();
    if (supabase) {
      void Promise.resolve(
        supabase.from('admin_auth').upsert({
          id: 1,
          username: record.username,
          password_hash: record.passwordHash,
          claimed_at: record.claimedAt,
        })
      ).catch(() => {
        // Optional Supabase admin_auth table not provisioned
      });
    }
    return record;
  }

  private loadLocalOrSeed(): void {
    try {
      if (fs.existsSync(LOCAL_LEDGER_PATH)) {
        const raw = fs.readFileSync(LOCAL_LEDGER_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as LedgerState;
        if (parsed && Array.isArray(parsed.departments) && Array.isArray(parsed.units)) {
          this.state = parsed;
          return;
        }
      }
    } catch (err) {
      console.warn(
        '[AI Studio] Could not read data/ledger.json — using default seed:',
        err instanceof Error ? err.message : err
      );
    }
    this.state = createInitialSeed();
  }

  /** Persists the current in-memory state to Supabase (or local JSON fallback). */
  async flush(): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('ledger_state')
          .upsert({ id: 1, state: this.state, updated_at: new Date().toISOString() });
        if (error) throw error;
        return;
      } catch (err) {
        console.warn(
          '[AI Studio] Supabase flush failed — persisting locally:',
          err instanceof Error ? err.message : err
        );
      }
    }
    try {
      fs.mkdirSync(path.dirname(LOCAL_LEDGER_PATH), { recursive: true });
      fs.writeFileSync(LOCAL_LEDGER_PATH, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch {
      // Ephemeral/read-only filesystem — state remains in memory
    }
  }

  getState(): LedgerState {
    return this.state;
  }

  updateDepartmentConfig(
    id: DepartmentName,
    patch: Partial<Omit<DepartmentConfig, 'id' | 'code'>>
  ): DepartmentConfig | null {
    const dept = this.state.departments.find((d) => d.id === id);
    if (!dept) return null;
    Object.assign(dept, patch);
    return dept;
  }

  addDepartment(input: {
    name: string;
    code?: string;
    managerName?: string;
    bankAccountLabel?: string;
    payoutMode?: 'instant' | 'daily_batch' | 'manual';
    unitCount?: number;
    unitPrefix?: string;
    monthlyRent?: number;
    defaultParkingFee?: number;
    parkingVehicleType?: string;
  }): { department: DepartmentConfig; unitsCreated: Unit[] } {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Floor / building name is required.');
    }
    const exists = this.state.departments.some(
      (d) => d.id.toLowerCase() === name.toLowerCase()
    );
    if (exists) {
      throw new Error(`"${name}" already exists.`);
    }

    const rawPrefix = (
      input.unitPrefix?.trim() ||
      name
        .replace(/[^a-zA-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .map((w) => (/^\d/.test(w) ? w.replace(/[^0-9a-zA-Z]/g, '').slice(0, 2) : w[0]))
        .join('')
    )
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'FL';

    const code =
      input.code?.trim().toUpperCase() ||
      `DEPT-${rawPrefix}`;

    const department: DepartmentConfig = {
      id: name,
      code,
      payoutMode:
        input.payoutMode && ['instant', 'daily_batch', 'manual'].includes(input.payoutMode)
          ? input.payoutMode
          : 'instant',
      stripeDestinationId: '',
      bankAccountLabel:
        input.bankAccountLabel?.trim() || `SVC ${name} Settlement`,
      autoDeductStripeFee: true,
      managerName: input.managerName?.trim() || 'Property Desk',
    };

    this.state.departments.push(department);

    const count = Math.min(30, Math.max(0, Math.floor(Number(input.unitCount) || 0)));
    const rent = Math.max(0, Number(input.monthlyRent) || 0);
    const parking = Math.max(0, Number(input.defaultParkingFee) || 0);
    const vehicleType =
      typeof input.parkingVehicleType === 'string' && input.parkingVehicleType.trim() !== 'None'
        ? input.parkingVehicleType.trim().slice(0, 60)
        : '';
    const unitsCreated: Unit[] = [];

    let num = 1;
    for (let i = 0; i < count; i++) {
      let unitCode = `${rawPrefix}${num}`;
      while (
        this.state.units.some(
          (u) => u.code.toLowerCase() === unitCode.toLowerCase() || u.id === `unit_${unitCode}`
        )
      ) {
        num++;
        unitCode = `${rawPrefix}${num}`;
      }
      const unit: Unit = {
        id: `unit_${unitCode}`,
        code: unitCode,
        displayCode: `${rawPrefix}-${num}`,
        label: `${name} ${num}`,
        department: name,
        monthlyRent: rent,
        defaultParkingFee: parking,
        parkingVehicleType: vehicleType,
        notes: '',
        tenantId: null,
      };
      this.state.units.push(unit);
      unitsCreated.push(unit);
      num++;
    }

    return { department, unitsCreated };
  }

  createUnit(input: {
    code: string;
    department: DepartmentName;
    monthlyRent: number;
    defaultParkingFee: number;
    parkingVehicleType?: string;
    label?: string;
    displayCode?: string;
  }): Unit | null {
    const code = input.code.trim().toUpperCase();
    const department = input.department.trim();
    if (!code || !department) return null;

    if (
      this.state.units.some(
        (u) => u.code.toLowerCase() === code.toLowerCase() || u.id === `unit_${code}`
      )
    ) {
      return null;
    }

    const existingDept = this.state.departments.find(
      (d) => d.id.toLowerCase() === department.toLowerCase()
    );
    const resolvedDeptName = existingDept ? existingDept.id : department;
    if (!existingDept) {
      const prefix =
        department
          .replace(/[^a-zA-Z0-9]+/g, ' ')
          .trim()
          .split(/\s+/)
          .map((w) => (/^\d/.test(w) ? w.replace(/[^0-9a-zA-Z]/g, '').slice(0, 2) : w[0]))
          .join('')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 6) || 'FL';

      this.state.departments.push({
        id: resolvedDeptName,
        code: `DEPT-${prefix}`,
        payoutMode: 'instant',
        stripeDestinationId: '',
        bankAccountLabel: `SVC ${resolvedDeptName} Settlement`,
        autoDeductStripeFee: true,
        managerName: 'Property Desk',
      });
    }

    const displayCode =
      input.displayCode?.trim() ||
      code.replace(/^(\d*[A-Z]+)(\d+)$/, '$1-$2');

    const unit: Unit = {
      id: `unit_${code}`,
      code,
      displayCode,
      label: input.label?.trim() || `${resolvedDeptName} ${code}`,
      department: resolvedDeptName,
      monthlyRent: Math.max(0, Number(input.monthlyRent) || 0),
      defaultParkingFee: Math.max(0, Number(input.defaultParkingFee) || 0),
      parkingVehicleType:
        typeof input.parkingVehicleType === 'string' && input.parkingVehicleType.trim() !== 'None'
          ? input.parkingVehicleType.trim().slice(0, 60)
          : '',
      notes: '',
      tenantId: null,
    };

    this.state.units.push(unit);
    return unit;
  }

  updateUnit(
    unitId: string,
    patch: Partial<Pick<Unit, 'monthlyRent' | 'defaultParkingFee' | 'parkingVehicleType' | 'notes'>>
  ): Unit | null {
    const unit = this.state.units.find((u) => u.id === unitId);
    if (!unit) return null;
    if (typeof patch.monthlyRent === 'number' && Number.isFinite(patch.monthlyRent)) {
      unit.monthlyRent = Math.max(0, patch.monthlyRent);
    }
    if (typeof patch.defaultParkingFee === 'number' && Number.isFinite(patch.defaultParkingFee)) {
      unit.defaultParkingFee = Math.max(0, patch.defaultParkingFee);
    }
    if (typeof patch.parkingVehicleType === 'string') {
      const cleaned = patch.parkingVehicleType.trim();
      unit.parkingVehicleType = cleaned === 'None' ? '' : cleaned.slice(0, 60);
    }
    if (typeof patch.notes === 'string') {
      unit.notes = patch.notes;
    }
    return unit;
  }

  upsertTenant(input: {
    id?: string;
    fullName: string;
    unitId: string | null;
    contactNumber: string;
    email: string;
    moveInDate: string;
    status: 'Active' | 'Moved out';
    notes: string;
  }): Tenant {
    // Release old unit assignment if updating or reassigning
    if (input.id) {
      const existing = this.state.tenants.find((t) => t.id === input.id);
      if (existing) {
        if (input.status === 'Moved out') {
          // Make any occupied unit/floor available again and remove the tenant name from the roster,
          // while keeping all billing records and transactions completely intact.
          for (const u of this.state.units) {
            if (u.tenantId === existing.id) {
              u.tenantId = null;
            }
          }
          this.state.tenants = this.state.tenants.filter((t) => t.id !== existing.id);
          return {
            ...existing,
            unitId: null,
            status: 'Moved out',
          };
        }

        if (existing.unitId && existing.unitId !== input.unitId) {
          const oldUnit = this.state.units.find((u) => u.id === existing.unitId);
          if (oldUnit && oldUnit.tenantId === existing.id) {
            oldUnit.tenantId = null;
          }
        }
        existing.fullName = input.fullName.trim();
        existing.unitId = input.unitId;
        existing.contactNumber = input.contactNumber.trim();
        existing.email = input.email.trim();
        existing.moveInDate = input.moveInDate;
        existing.status = input.status;
        existing.notes = input.notes;

        if (existing.unitId && existing.status === 'Active') {
          const newUnit = this.state.units.find((u) => u.id === existing.unitId);
          if (newUnit) {
            // If another tenant occupied that unit, unassign them
            if (newUnit.tenantId && newUnit.tenantId !== existing.id) {
              const prevTenant = this.state.tenants.find((t) => t.id === newUnit.tenantId);
              if (prevTenant) prevTenant.unitId = null;
            }
            newUnit.tenantId = existing.id;
          }
        }
        return existing;
      }
    }

    const newTenant: Tenant = {
      id: `ten_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fullName: input.fullName.trim(),
      unitId: input.status === 'Moved out' ? null : input.unitId,
      contactNumber: input.contactNumber.trim(),
      email: input.email.trim(),
      moveInDate: input.moveInDate || new Date().toISOString().slice(0, 10),
      status: input.status || 'Active',
      notes: input.notes || '',
    };

    if (newTenant.status === 'Moved out') {
      return newTenant;
    }

    if (newTenant.unitId && newTenant.status === 'Active') {
      const unit = this.state.units.find((u) => u.id === newTenant.unitId);
      if (unit) {
        if (unit.tenantId) {
          const prevTenant = this.state.tenants.find((t) => t.id === unit.tenantId);
          if (prevTenant) prevTenant.unitId = null;
        }
        unit.tenantId = newTenant.id;
      }
    }

    this.state.tenants.push(newTenant);
    return newTenant;
  }

  /** Most recent earlier bill for a unit ("YYYY-MM" sorts correctly as text). */
  private findLastBill(unitId: string, month: string): Bill | undefined {
    return this.state.bills
      .filter((b) => b.unitId === unitId && b.month < month)
      .sort((a, b) => b.month.localeCompare(a.month))[0];
  }

  /** Splits an earlier bill's unpaid remainingBalance into unpaidElectric, unpaidWater, and remaining previousBalance. */
  private computeCarryOverFromLastBill(lastBill: Bill | undefined, tenantId: string): {
    previousBalance: number;
    unpaidElectric: number;
    unpaidWater: number;
    pastElectricBill: number;
    pastWaterBill: number;
  } {
    if (!lastBill) {
      return {
        previousBalance: 0,
        unpaidElectric: 0,
        unpaidWater: 0,
        pastElectricBill: 0,
        pastWaterBill: 0,
      };
    }
    const lastComputed = computeBill(lastBill);
    const pastElectricBill = lastComputed.electricAmount;
    const pastWaterBill = lastComputed.waterAmount;
    if (lastBill.tenantId !== tenantId || lastComputed.remainingBalance <= 0) {
      return {
        previousBalance: 0,
        unpaidElectric: 0,
        unpaidWater: 0,
        pastElectricBill,
        pastWaterBill,
      };
    }
    const remaining = lastComputed.remainingBalance;
    const unpaidElectric = Math.min(remaining, lastComputed.electricAmount);
    const unpaidWater = Math.min(
      Math.max(0, Math.round((remaining - unpaidElectric) * 100) / 100),
      lastComputed.waterAmount
    );
    const previousBalance = Math.max(
      0,
      Math.round((remaining - unpaidElectric - unpaidWater) * 100) / 100
    );
    return {
      previousBalance,
      unpaidElectric: Math.round(unpaidElectric * 100) / 100,
      unpaidWater: Math.round(unpaidWater * 100) / 100,
      pastElectricBill,
      pastWaterBill,
    };
  }

  generateBillsForMonth(
    month: string,
    electricRate = this.state.settings.defaultElectricRate || 19,
    waterRate = this.state.settings.defaultWaterRate || 35
  ): { created: Bill[]; monthLabel: string } {
    const resolvedElectricRate =
      Number.isFinite(electricRate) && electricRate > 0
        ? electricRate
        : this.state.settings.defaultElectricRate || 19;
    const resolvedWaterRate =
      Number.isFinite(waterRate) && waterRate > 0
        ? waterRate
        : this.state.settings.defaultWaterRate || 35;

    const monthLabel = formatMonthLabel(month);
    const prevMonthShort = getPreviousMonthShortName(month);
    const [y, m] = month.split('-').map(Number);
    const billingDateObj = new Date(y, m, 1); // 1st of following month, like 12-01-2026 for November
    const billingDate = `${String(billingDateObj.getMonth() + 1).padStart(2, '0')}-01-${billingDateObj.getFullYear()}`;

    const created: Bill[] = [];

    for (const unit of this.state.units) {
      if (!unit.tenantId) continue; // Only occupied units
      const tenant = this.state.tenants.find((t) => t.id === unit.tenantId && t.status === 'Active');
      if (!tenant) continue;

      const existing = this.state.bills.find((b) => b.month === month && b.unitId === unit.id);
      if (existing) continue;

      const lastBill = this.findLastBill(unit.id, month);
      const carry = this.computeCarryOverFromLastBill(lastBill, tenant.id);
      const prevLabel = lastBill
        ? `Month of ${lastBill.monthLabel.split(' ')[0]}`
        : `Month of ${prevMonthShort}`;

      const bill: Bill = {
        id: `bill_${month}_${unit.code}`,
        month,
        monthLabel,
        billingDate,
        unitId: unit.id,
        unitCode: unit.code,
        displayCode: unit.displayCode,
        unitLabel: unit.label,
        department: unit.department,
        tenantId: tenant.id,
        tenantName: tenant.fullName,
        rent: unit.monthlyRent,
        parkingFee: unit.defaultParkingFee,
        parkingVehicleType: unit.parkingVehicleType || '',
        previousBalance: carry.previousBalance,
        previousBalanceLabel: prevLabel,
        electric: {
          previous: carry.pastElectricBill,
          current: 0,
          rate: resolvedElectricRate,
        },
        water: {
          previous: carry.pastWaterBill,
          current: 0,
          rate: resolvedWaterRate,
        },
        unpaidElectric: carry.unpaidElectric,
        unpaidWater: carry.unpaidWater,
        otherFee: 0,
        otherFeeLabel: '',
        paidAmount: 0,
        updatedAt: new Date().toISOString(),
      };

      this.state.bills.push(bill);
      created.push(bill);
    }

    this.state.settings.defaultElectricRate = resolvedElectricRate;
    this.state.settings.defaultWaterRate = resolvedWaterRate;
    return { created, monthLabel };
  }

  /** Re-syncs carry-over unpaid balances from the previous month for all bills in a target month (creating missing bills for occupied units). */
  syncCarryOverForMonth(
    month: string,
    electricRate = this.state.settings.defaultElectricRate || 19,
    waterRate = this.state.settings.defaultWaterRate || 35
  ): { created: Bill[]; updated: Bill[]; monthLabel: string } {
    const { created, monthLabel } = this.generateBillsForMonth(month, electricRate, waterRate);
    const createdIds = new Set(created.map((b) => b.id));
    const updated: Bill[] = [];

    for (const bill of this.state.bills) {
      if (bill.month !== month || createdIds.has(bill.id)) continue;
      const lastBill = this.findLastBill(bill.unitId, bill.month);
      if (!lastBill) continue;
      const carry = this.computeCarryOverFromLastBill(lastBill, bill.tenantId || '');
      const prevLabel = `Month of ${lastBill.monthLabel.split(' ')[0]}`;
      const changed =
        bill.previousBalance !== carry.previousBalance ||
        bill.previousBalanceLabel !== prevLabel ||
        (bill.unpaidElectric ?? 0) !== carry.unpaidElectric ||
        (bill.unpaidWater ?? 0) !== carry.unpaidWater ||
        bill.electric.previous !== carry.pastElectricBill ||
        bill.water.previous !== carry.pastWaterBill;

      if (changed) {
        bill.previousBalance = carry.previousBalance;
        bill.previousBalanceLabel = prevLabel;
        bill.electric.previous = carry.pastElectricBill;
        bill.water.previous = carry.pastWaterBill;
        bill.unpaidElectric = carry.unpaidElectric;
        bill.unpaidWater = carry.unpaidWater;
        bill.updatedAt = new Date().toISOString();
        updated.push(bill);
      }
    }

    return { created, updated, monthLabel };
  }

  /** Cascades unpaid balance updates forward to any existing later-month bills for the same unit. */
  private syncSubsequentBillsForUnit(unitId: string, afterMonth: string): number {
    const unitBills = this.state.bills
      .filter((b) => b.unitId === unitId)
      .sort((a, b) => a.month.localeCompare(b.month));

    let synced = 0;
    for (let i = 0; i < unitBills.length; i++) {
      const nextBill = unitBills[i];
      if (nextBill.month <= afterMonth) continue;
      const prevBill = unitBills[i - 1];
      if (!prevBill) continue;

      const carry = this.computeCarryOverFromLastBill(prevBill, nextBill.tenantId || '');
      const prevLabel = `Month of ${prevBill.monthLabel.split(' ')[0]}`;
      nextBill.previousBalance = carry.previousBalance;
      nextBill.previousBalanceLabel = prevLabel;
      nextBill.electric.previous = carry.pastElectricBill;
      nextBill.water.previous = carry.pastWaterBill;
      nextBill.unpaidElectric = carry.unpaidElectric;
      nextBill.unpaidWater = carry.unpaidWater;
      nextBill.updatedAt = new Date().toISOString();
      synced++;
    }
    return synced;
  }

  /** Re-pull past electric/water bill reference and unpaid electric/water/rent balances from the unit's last bill. */
  refreshPrevious(billId: string): Bill | null {
    const bill = this.state.bills.find((b) => b.id === billId);
    if (!bill) return null;
    const lastBill = this.findLastBill(bill.unitId, bill.month);
    if (!lastBill) return null;

    const carry = this.computeCarryOverFromLastBill(lastBill, bill.tenantId || '');
    bill.previousBalance = carry.previousBalance;
    bill.previousBalanceLabel = `Month of ${lastBill.monthLabel.split(' ')[0]}`;
    bill.electric.previous = carry.pastElectricBill;
    if (bill.electric.rate <= 0) {
      bill.electric.rate =
        lastBill.electric.rate > 0
          ? lastBill.electric.rate
          : this.state.settings.defaultElectricRate || 19;
    }
    bill.water.previous = carry.pastWaterBill;
    if (bill.water.rate <= 0) {
      bill.water.rate =
        lastBill.water.rate > 0
          ? lastBill.water.rate
          : this.state.settings.defaultWaterRate || 35;
    }
    bill.unpaidElectric = carry.unpaidElectric;
    bill.unpaidWater = carry.unpaidWater;
    bill.updatedAt = new Date().toISOString();
    this.syncSubsequentBillsForUnit(bill.unitId, bill.month);
    return bill;
  }

  updateBill(
    billId: string,
    patch: Partial<{
      rent: number;
      parkingFee: number;
      parkingVehicleType: string;
      previousBalance: number;
      previousBalanceLabel: string;
      electric: { previous: number; current: number; rate: number };
      water: { previous: number; current: number; rate: number };
      unpaidElectric: number;
      unpaidWater: number;
      otherFee: number;
      otherFeeLabel: string;
      billingDate: string;
      stripeCheckoutUrl: string;
      stripeSessionId: string;
    }>
  ): Bill | null {
    const bill = this.state.bills.find((b) => b.id === billId);
    if (!bill) return null;

    if (typeof patch.rent === 'number') bill.rent = Math.max(0, patch.rent);
    if (typeof patch.parkingFee === 'number') bill.parkingFee = Math.max(0, patch.parkingFee);
    if (typeof patch.parkingVehicleType === 'string') {
      const cleaned = patch.parkingVehicleType.trim();
      bill.parkingVehicleType = cleaned === 'None' ? '' : cleaned.slice(0, 60);
    }
    if (typeof patch.previousBalance === 'number')
      bill.previousBalance = Math.max(0, patch.previousBalance);
    if (typeof patch.previousBalanceLabel === 'string')
      bill.previousBalanceLabel = patch.previousBalanceLabel;
    if (patch.electric) {
      bill.electric = {
        previous: Math.max(0, Number(patch.electric.previous) || 0),
        current: Math.max(0, Number(patch.electric.current) || 0),
        rate: Math.max(0, Number(patch.electric.rate) || 0),
      };
    }
    if (patch.water) {
      bill.water = {
        previous: Math.max(0, Number(patch.water.previous) || 0),
        current: Math.max(0, Number(patch.water.current) || 0),
        rate: Math.max(0, Number(patch.water.rate) || 0),
      };
    }
    if (typeof patch.unpaidElectric === 'number')
      bill.unpaidElectric = Math.max(0, patch.unpaidElectric);
    if (typeof patch.unpaidWater === 'number')
      bill.unpaidWater = Math.max(0, patch.unpaidWater);
    if (typeof patch.otherFee === 'number') bill.otherFee = Math.max(0, patch.otherFee);
    if (typeof patch.otherFeeLabel === 'string') bill.otherFeeLabel = patch.otherFeeLabel;
    if (typeof patch.billingDate === 'string') bill.billingDate = patch.billingDate;
    if (typeof patch.stripeCheckoutUrl === 'string') bill.stripeCheckoutUrl = patch.stripeCheckoutUrl;
    if (typeof patch.stripeSessionId === 'string') bill.stripeSessionId = patch.stripeSessionId;

    bill.updatedAt = new Date().toISOString();
    this.syncSubsequentBillsForUnit(bill.unitId, bill.month);
    return bill;
  }

  hasProcessedStripeEvent(eventId: string): boolean {
    return this.state.processedStripeEventIds.includes(eventId);
  }

  recordPayment(input: {
    billId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
    reference?: string;
    stripeEventId?: string;
    stripePaymentIntentId?: string;
    isSandbox?: boolean;
  }): {
    bill: Bill;
    paymentTxn: Transaction;
    autoPayoutTxn: Transaction | null;
  } | null {
    if (input.stripeEventId && this.hasProcessedStripeEvent(input.stripeEventId)) {
      return null;
    }

    const bill = this.state.bills.find((b) => b.id === input.billId);
    if (!bill) return null;

    const amount = Math.max(0, Math.round(input.amount * 100) / 100);
    if (amount <= 0) return null;

    const isStripe = input.method === 'Stripe Card' || input.method === 'Stripe Link';
    const deptConfig = this.state.departments.find((d) => d.id === bill.department);
    const stripeFee =
      isStripe && (deptConfig?.autoDeductStripeFee ?? true)
        ? Math.round((amount * 0.034 + 15) * 100) / 100
        : 0;
    const netAmount = Math.max(0, Math.round((amount - stripeFee) * 100) / 100);

    const now = new Date();
    const paidDateLabel = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}-${now.getFullYear()}`;

    bill.paidAmount = Math.round((bill.paidAmount + amount) * 100) / 100;
    bill.updatedAt = now.toISOString();

    const paymentTxn: Transaction = {
      id: `txn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'payment',
      createdAt: now.toISOString(),
      month: bill.month,
      monthLabel: bill.monthLabel,
      department: bill.department,
      unitId: bill.unitId,
      unitCode: bill.unitCode,
      displayCode: bill.displayCode,
      tenantName: bill.tenantName,
      billId: bill.id,
      amount,
      stripeFee,
      netAmount,
      method: input.method,
      status: 'Succeeded',
      stripeEventId: input.stripeEventId,
      stripePaymentIntentId: input.stripePaymentIntentId,
      isSandbox: input.isSandbox,
      receivedBy: input.receivedBy || (isStripe ? 'Stripe Checkout' : 'SVC Front Desk'),
      paidDateLabel,
      reference:
        input.reference ||
        `${isStripe ? 'STR' : 'RCP'}-${bill.unitCode}-${String(Date.now()).slice(-4)}`,
    };

    this.state.transactions.unshift(paymentTxn);

    if (input.stripeEventId) {
      this.state.processedStripeEventIds.push(input.stripeEventId);
    }

    // Automated Department Payout when payoutMode === 'instant'
    let autoPayoutTxn: Transaction | null = null;
    if (deptConfig && deptConfig.payoutMode === 'instant' && netAmount > 0) {
      autoPayoutTxn = {
        id: `txn_po_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'payout',
        createdAt: new Date(now.getTime() + 150).toISOString(),
        month: bill.month,
        monthLabel: bill.monthLabel,
        department: bill.department,
        amount: netAmount,
        stripeFee: 0,
        netAmount,
        method: isStripe ? 'Stripe Payout' : 'Bank Payout',
        status: 'Succeeded',
        stripePayoutId: isStripe
          ? `po_auto_${Math.random().toString(36).slice(2, 10)}`
          : undefined,
        isSandbox: input.isSandbox,
        receivedBy: deptConfig.stripeDestinationId || deptConfig.bankAccountLabel,
        paidDateLabel,
        reference: `AUTO-PO-${deptConfig.code.replace('DEPT-', '')}-${String(Date.now()).slice(-4)}`,
      };
      this.state.transactions.unshift(autoPayoutTxn);
    }

    this.syncSubsequentBillsForUnit(bill.unitId, bill.month);

    return { bill, paymentTxn, autoPayoutTxn };
  }

  recordPayout(input: {
    department: DepartmentName;
    amount: number;
    method: 'Stripe Payout' | 'Bank Payout';
    stripePayoutId?: string;
    reference?: string;
    month?: string;
    isSandbox?: boolean;
  }): Transaction {
    const deptConfig = this.state.departments.find((d) => d.id === input.department);
    const now = new Date();
    const month = input.month || '2026-11';
    const paidDateLabel = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}-${now.getFullYear()}`;
    const amount = Math.max(0, Math.round(input.amount * 100) / 100);

    const txn: Transaction = {
      id: `txn_po_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'payout',
      createdAt: now.toISOString(),
      month,
      monthLabel: formatMonthLabel(month),
      department: input.department,
      amount,
      stripeFee: 0,
      netAmount: amount,
      method: input.method,
      status: 'Succeeded',
      stripePayoutId: input.stripePayoutId,
      isSandbox: input.isSandbox,
      receivedBy: deptConfig?.stripeDestinationId || deptConfig?.bankAccountLabel || input.department,
      paidDateLabel,
      reference:
        input.reference ||
        `PO-${deptConfig?.code.replace('DEPT-', '') || 'DEPT'}-${String(Date.now()).slice(-4)}`,
    };

    this.state.transactions.unshift(txn);
    return txn;
  }

  deleteTransaction(txnId: string): boolean {
    const idx = this.state.transactions.findIndex((t) => t.id === txnId);
    if (idx === -1) return false;
    const [removed] = this.state.transactions.splice(idx, 1);
    if (removed.type === 'payment' && removed.billId) {
      const bill = this.state.bills.find((b) => b.id === removed.billId);
      if (bill) {
        bill.paidAmount = Math.max(0, Math.round((bill.paidAmount - removed.amount) * 100) / 100);
        bill.updatedAt = new Date().toISOString();
        this.syncSubsequentBillsForUnit(bill.unitId, bill.month);
      } else if (Array.isArray(this.state.extraBills)) {
        const extra = this.state.extraBills.find((e) => e.id === removed.billId);
        if (extra) {
          extra.paidAmount = Math.max(0, Math.round((extra.paidAmount - removed.amount) * 100) / 100);
          extra.updatedAt = new Date().toISOString();
          this.syncSubsequentExtraBills(extra.customerName, extra.category, extra.month);
        }
      }
    }
    return true;
  }

  private ensureExtraBillsArray(): ExtraBill[] {
    if (!Array.isArray(this.state.extraBills)) {
      this.state.extraBills = [];
    }
    return this.state.extraBills;
  }

  private nextExtraCodeForMonth(month: string): string {
    const extras = this.ensureExtraBillsArray().filter((e) => e.month === month);
    let num = extras.length + 1;
    let code = `EXT-${num}`;
    while (extras.some((e) => e.code.toUpperCase() === code.toUpperCase())) {
      num++;
      code = `EXT-${num}`;
    }
    return code;
  }

  private computeExtraCarryOver(prevExtra: ExtraBill | undefined): {
    previousBalance: number;
    unpaidElectric: number;
    unpaidWater: number;
    pastElectricBill: number;
    pastWaterBill: number;
  } {
    if (!prevExtra) {
      return {
        previousBalance: 0,
        unpaidElectric: 0,
        unpaidWater: 0,
        pastElectricBill: 0,
        pastWaterBill: 0,
      };
    }
    const prevComputed = computeExtraBill(prevExtra);
    const pastElectricBill = prevComputed.electricAmount;
    const pastWaterBill = prevComputed.waterAmount;
    if (prevComputed.remainingBalance <= 0) {
      return {
        previousBalance: 0,
        unpaidElectric: 0,
        unpaidWater: 0,
        pastElectricBill,
        pastWaterBill,
      };
    }
    const rem = prevComputed.remainingBalance;
    const unpaidElectric = Math.min(rem, prevComputed.electricAmount);
    const unpaidWater = Math.min(
      Math.max(0, Math.round((rem - unpaidElectric) * 100) / 100),
      prevComputed.waterAmount
    );
    const previousBalance = Math.max(
      0,
      Math.round((rem - unpaidElectric - unpaidWater) * 100) / 100
    );
    return {
      previousBalance,
      unpaidElectric: Math.round(unpaidElectric * 100) / 100,
      unpaidWater: Math.round(unpaidWater * 100) / 100,
      pastElectricBill,
      pastWaterBill,
    };
  }

  private syncSubsequentExtraBills(
    customerName: string,
    category: string,
    afterMonth: string
  ): void {
    const keyName = customerName.trim().toLowerCase();
    const keyCat = category.trim().toLowerCase();
    const list = this.ensureExtraBillsArray()
      .filter(
        (e) =>
          e.customerName.trim().toLowerCase() === keyName &&
          e.category.trim().toLowerCase() === keyCat
      )
      .sort((a, b) => a.month.localeCompare(b.month));

    for (let i = 0; i < list.length; i++) {
      const next = list[i];
      if (next.month <= afterMonth) continue;
      const prev = list[i - 1];
      if (!prev) continue;
      const carry = this.computeExtraCarryOver(prev);
      next.previousBalance = carry.previousBalance;
      next.previousBalanceLabel = `Month of ${prev.monthLabel.split(' ')[0]}`;
      next.electric.previous = carry.pastElectricBill;
      next.water.previous = carry.pastWaterBill;
      next.unpaidElectric = carry.unpaidElectric;
      next.unpaidWater = carry.unpaidWater;
      next.updatedAt = new Date().toISOString();
    }
  }

  createExtraBill(input: {
    month: string;
    customerName: string;
    category: string;
    vehicleOrRef?: string;
    parkingFee?: number;
    electric?: { previous?: number; current?: number; rate?: number };
    water?: { previous?: number; current?: number; rate?: number };
    unpaidElectric?: number;
    unpaidWater?: number;
    previousBalance?: number;
    previousBalanceLabel?: string;
    otherFee?: number;
    otherFeeLabel?: string;
    notes?: string;
  }): ExtraBill {
    const extras = this.ensureExtraBillsArray();
    const month = input.month;
    const monthLabel = formatMonthLabel(month);
    const [y, m] = month.split('-').map(Number);
    const billingDateObj = new Date(y, m, 1);
    const billingDate = `${String(billingDateObj.getMonth() + 1).padStart(2, '0')}-01-${billingDateObj.getFullYear()}`;
    const prevMonthShort = getPreviousMonthShortName(month);

    const extra: ExtraBill = {
      id: `ext_${month}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      month,
      monthLabel,
      billingDate,
      code: this.nextExtraCodeForMonth(month),
      customerName: input.customerName.trim(),
      category: input.category.trim() || 'Jeepney Parking',
      vehicleOrRef: (input.vehicleOrRef || '').trim(),
      parkingFee: Math.max(0, Number(input.parkingFee) || 0),
      electric: {
        previous: Math.max(0, Number(input.electric?.previous) || 0),
        current: Math.max(0, Number(input.electric?.current) || 0),
        rate:
          input.electric && typeof input.electric.rate === 'number'
            ? Math.max(0, input.electric.rate)
            : this.state.settings.defaultElectricRate || 19,
      },
      water: {
        previous: Math.max(0, Number(input.water?.previous) || 0),
        current: Math.max(0, Number(input.water?.current) || 0),
        rate:
          input.water && typeof input.water.rate === 'number'
            ? Math.max(0, input.water.rate)
            : this.state.settings.defaultWaterRate || 35,
      },
      unpaidElectric: Math.max(0, Number(input.unpaidElectric) || 0),
      unpaidWater: Math.max(0, Number(input.unpaidWater) || 0),
      previousBalance: Math.max(0, Number(input.previousBalance) || 0),
      previousBalanceLabel: input.previousBalanceLabel?.trim() || `Month of ${prevMonthShort}`,
      otherFee: Math.max(0, Number(input.otherFee) || 0),
      otherFeeLabel: (input.otherFeeLabel || '').trim(),
      paidAmount: 0,
      notes: (input.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };

    extras.push(extra);
    return extra;
  }

  updateExtraBill(
    id: string,
    patch: Partial<{
      customerName: string;
      category: string;
      vehicleOrRef: string;
      parkingFee: number;
      electric: { previous?: number; current: number; rate: number };
      water: { previous?: number; current: number; rate: number };
      unpaidElectric: number;
      unpaidWater: number;
      previousBalance: number;
      previousBalanceLabel: string;
      otherFee: number;
      otherFeeLabel: string;
      notes: string;
    }>
  ): ExtraBill | null {
    const extras = this.ensureExtraBillsArray();
    const extra = extras.find((e) => e.id === id);
    if (!extra) return null;

    if (typeof patch.customerName === 'string' && patch.customerName.trim()) {
      extra.customerName = patch.customerName.trim();
    }
    if (typeof patch.category === 'string' && patch.category.trim()) {
      extra.category = patch.category.trim();
    }
    if (typeof patch.vehicleOrRef === 'string') {
      extra.vehicleOrRef = patch.vehicleOrRef.trim();
    }
    if (typeof patch.parkingFee === 'number') {
      extra.parkingFee = Math.max(0, patch.parkingFee);
    }
    if (patch.electric) {
      extra.electric = {
        previous: Math.max(0, Number(patch.electric.previous ?? extra.electric.previous) || 0),
        current: Math.max(0, Number(patch.electric.current) || 0),
        rate: Math.max(0, Number(patch.electric.rate) || 0),
      };
    }
    if (patch.water) {
      extra.water = {
        previous: Math.max(0, Number(patch.water.previous ?? extra.water.previous) || 0),
        current: Math.max(0, Number(patch.water.current) || 0),
        rate: Math.max(0, Number(patch.water.rate) || 0),
      };
    }
    if (typeof patch.unpaidElectric === 'number') {
      extra.unpaidElectric = Math.max(0, patch.unpaidElectric);
    }
    if (typeof patch.unpaidWater === 'number') {
      extra.unpaidWater = Math.max(0, patch.unpaidWater);
    }
    if (typeof patch.previousBalance === 'number') {
      extra.previousBalance = Math.max(0, patch.previousBalance);
    }
    if (typeof patch.previousBalanceLabel === 'string') {
      extra.previousBalanceLabel = patch.previousBalanceLabel;
    }
    if (typeof patch.otherFee === 'number') {
      extra.otherFee = Math.max(0, patch.otherFee);
    }
    if (typeof patch.otherFeeLabel === 'string') {
      extra.otherFeeLabel = patch.otherFeeLabel;
    }
    if (typeof patch.notes === 'string') {
      extra.notes = patch.notes;
    }

    extra.updatedAt = new Date().toISOString();
    this.syncSubsequentExtraBills(extra.customerName, extra.category, extra.month);
    return extra;
  }

  deleteExtraBill(id: string): boolean {
    const extras = this.ensureExtraBillsArray();
    const idx = extras.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    extras.splice(idx, 1);
    return true;
  }

  recordExtraPayment(input: {
    extraBillId: string;
    amount: number;
    method: PaymentMethod;
    receivedBy: string;
    reference?: string;
  }): { extraBill: ExtraBill; paymentTxn: Transaction } | null {
    const extras = this.ensureExtraBillsArray();
    const extra = extras.find((e) => e.id === input.extraBillId);
    if (!extra) return null;

    const amount = Math.max(0, Math.round(input.amount * 100) / 100);
    if (amount <= 0) return null;

    const now = new Date();
    const paidDateLabel = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}-${now.getFullYear()}`;

    extra.paidAmount = Math.round((extra.paidAmount + amount) * 100) / 100;
    extra.updatedAt = now.toISOString();

    const paymentTxn: Transaction = {
      id: `txn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'payment',
      createdAt: now.toISOString(),
      month: extra.month,
      monthLabel: extra.monthLabel,
      department: 'Extra',
      unitCode: extra.code,
      displayCode: extra.code,
      tenantName: `${extra.customerName} (${extra.category})`,
      billId: extra.id,
      amount,
      stripeFee: 0,
      netAmount: amount,
      method: input.method,
      status: 'Succeeded',
      receivedBy: input.receivedBy || 'SVC Front Desk',
      paidDateLabel,
      reference:
        input.reference ||
        `EXT-${extra.code}-${String(Date.now()).slice(-4)}`,
    };

    this.state.transactions.unshift(paymentTxn);
    this.syncSubsequentExtraBills(extra.customerName, extra.category, extra.month);
    return { extraBill: extra, paymentTxn };
  }

  carryForwardExtraBills(month: string): {
    created: ExtraBill[];
    updated: ExtraBill[];
    monthLabel: string;
  } {
    const extras = this.ensureExtraBillsArray();
    const monthLabel = formatMonthLabel(month);
    const priorExtras = extras
      .filter((e) => e.month < month)
      .sort((a, b) => b.month.localeCompare(a.month));

    // Most recent prior bill per customerName + category
    const latestByKey = new Map<string, ExtraBill>();
    for (const prev of priorExtras) {
      const key = `${prev.customerName.trim().toLowerCase()}::${prev.category.trim().toLowerCase()}`;
      if (!latestByKey.has(key)) {
        latestByKey.set(key, prev);
      }
    }

    const created: ExtraBill[] = [];
    const updated: ExtraBill[] = [];

    for (const [key, prev] of latestByKey.entries()) {
      const carry = this.computeExtraCarryOver(prev);
      const prevLabel = `Month of ${prev.monthLabel.split(' ')[0]}`;
      const existing = extras.find(
        (e) =>
          e.month === month &&
          `${e.customerName.trim().toLowerCase()}::${e.category.trim().toLowerCase()}` === key
      );
      if (existing) {
        const changed =
          existing.previousBalance !== carry.previousBalance ||
          existing.previousBalanceLabel !== prevLabel ||
          existing.unpaidElectric !== carry.unpaidElectric ||
          existing.unpaidWater !== carry.unpaidWater ||
          existing.electric.previous !== carry.pastElectricBill ||
          existing.water.previous !== carry.pastWaterBill;
        if (changed) {
          existing.previousBalance = carry.previousBalance;
          existing.previousBalanceLabel = prevLabel;
          existing.electric.previous = carry.pastElectricBill;
          existing.water.previous = carry.pastWaterBill;
          existing.unpaidElectric = carry.unpaidElectric;
          existing.unpaidWater = carry.unpaidWater;
          existing.updatedAt = new Date().toISOString();
          updated.push(existing);
        }
      } else {
        const nextBill = this.createExtraBill({
          month,
          customerName: prev.customerName,
          category: prev.category,
          vehicleOrRef: prev.vehicleOrRef,
          parkingFee: prev.parkingFee,
          electric: {
            previous: carry.pastElectricBill,
            current: 0,
            rate:
              prev.electric.rate > 0
                ? prev.electric.rate
                : this.state.settings.defaultElectricRate || 19,
          },
          water: {
            previous: carry.pastWaterBill,
            current: 0,
            rate:
              prev.water.rate > 0
                ? prev.water.rate
                : this.state.settings.defaultWaterRate || 35,
          },
          unpaidElectric: carry.unpaidElectric,
          unpaidWater: carry.unpaidWater,
          previousBalance: carry.previousBalance,
          previousBalanceLabel: prevLabel,
          otherFee: 0,
          otherFeeLabel: '',
          notes: prev.notes,
        });
        created.push(nextBill);
      }
    }

    return { created, updated, monthLabel };
  }
}

export const store = new LedgerStore();
