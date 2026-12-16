import express, { NextFunction, Request, Response } from 'express';
import Stripe from 'stripe';
import {
  getDefaultAdminUsername,
  getEnvAdminCredentials,
  hashPassword,
  issueAdminToken,
  revokeAdminToken,
  timingSafeStringEqual,
  verifyAdminToken,
  verifyPasswordHash,
} from './auth.ts';
import { store } from './store.ts';
import { computeBill, DepartmentName, PaymentMethod } from '../src/types.ts';

const PORT = Number(process.env.PORT) || 3000;

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

function getStripeStatus() {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || '';
  const wh = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
  let mode: 'live' | 'test' | 'unconfigured' = 'unconfigured';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) {
    mode = 'live';
  } else if (key.startsWith('sk_test_') || key.startsWith('rk_test_') || key.length > 0) {
    mode = 'test';
  }
  return {
    configured: key.length > 0,
    webhookConfigured: wh.length > 0,
    mode,
  };
}

function resolveAppOrigin(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && (envUrl.startsWith('https://') || envUrl.startsWith('http://'))) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

/** Express 4 does not forward rejected promises from async handlers; wrap them. */
function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

function csvSafeCell(value: string | number | boolean | undefined | null): string {
  const raw = String(value ?? '');
  const escaped = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${escaped.replace(/"/g, '""')}"`;
}

/**
 * Builds the Express app with all /api/* routes registered. Does not call
 * listen() or attach static/dev middleware — callers (the local dev server,
 * the Vercel serverless entrypoint) handle that themselves.
 */
export async function buildApp(): Promise<express.Express> {
  await store.init();

  const app = express();
  app.set('trust proxy', 1);

  // Stripe Webhook Endpoint MUST receive raw body before express.json()
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json' }),
    asyncHandler(async (req: Request, res: Response) => {
      const stripe = getStripeClient();
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
      const sig = req.headers['stripe-signature'];

      let event: Stripe.Event;
      try {
        if (stripe && webhookSecret) {
          if (typeof sig !== 'string') {
            return res.status(400).json({ error: 'Missing Stripe signature header.' });
          }
          event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
        } else if (stripe && !webhookSecret && process.env.NODE_ENV !== 'production' && Buffer.isBuffer(req.body)) {
          // Unsigned fallback only if webhook secret is unset in local dev
          event = JSON.parse(req.body.toString('utf-8')) as Stripe.Event;
        } else {
          return res.status(400).json({ error: 'Stripe webhook is not configured on the server.' });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid webhook signature';
        return res.status(400).json({ error: msg });
      }

      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        const billId = session.metadata?.billId;
        const amountTotal = (session.amount_total || 0) / 100;
        if (billId && amountTotal > 0) {
          const result = store.recordPayment({
            billId,
            amount: amountTotal,
            method: 'Stripe Card',
            receivedBy: 'Stripe Webhook',
            reference: session.id.slice(-10).toUpperCase(),
            stripeEventId: event.id,
            stripePaymentIntentId:
              typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
          });
          if (result) {
            await store.flush();
          }
        }
      } else if (event.type === 'payment_intent.succeeded') {
        const pi = event.data.object as Stripe.PaymentIntent;
        const billId = pi.metadata?.billId;
        const amount = (pi.amount_received || pi.amount || 0) / 100;
        if (billId && amount > 0) {
          const result = store.recordPayment({
            billId,
            amount,
            method: 'Stripe Card',
            receivedBy: 'Stripe PaymentIntent',
            reference: pi.id.slice(-10).toUpperCase(),
            stripeEventId: event.id,
            stripePaymentIntentId: pi.id,
          });
          if (result) {
            await store.flush();
          }
        }
      }

      return res.json({ received: true });
    })
  );

  // JSON parser for all remaining routes
  app.use(express.json({ limit: '1mb' }));

  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const MAX_LOGIN_ATTEMPTS = 15;

  const SESSION_COOKIE_NAME = 'svc_admin_session';
  const SESSION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

  function isHttpsRequest(req: Request): boolean {
    if (req.secure) return true;
    const forwardedProto = req.headers['x-forwarded-proto'];
    if (typeof forwardedProto === 'string') {
      return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
    }
    return false;
  }

  function setSessionCookie(req: Request, res: Response, token: string): void {
    const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE_SECONDS}; HttpOnly`;
    const attrs = isHttpsRequest(req) ? `${base}; Secure; SameSite=None; Partitioned` : base;
    res.setHeader('Set-Cookie', attrs);
  }

  function clearSessionCookie(req: Request, res: Response): void {
    const base = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly`;
    const attrs = isHttpsRequest(req) ? `${base}; Secure; SameSite=None; Partitioned` : base;
    res.setHeader('Set-Cookie', attrs);
  }

  function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
    if (!cookieHeader || typeof cookieHeader !== 'string') return null;
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      if (part.slice(0, idx).trim() !== name) continue;
      const raw = part.slice(idx + 1).trim();
      if (!raw) return null;
      try {
        return decodeURIComponent(raw) || null;
      } catch {
        return raw || null;
      }
    }
    return null;
  }

  function extractBearerToken(req: Request): string | null {
    const auth = req.headers.authorization;
    if (!auth || typeof auth !== 'string') return null;
    if (!auth.startsWith('Bearer ')) return null;
    const token = auth.slice(7).trim();
    return token || null;
  }

  function extractSessionAuth(
    req: Request
  ): { token: string; source: 'bearer' | 'cookie' } | null {
    const bearer = extractBearerToken(req);
    if (bearer) return { token: bearer, source: 'bearer' };
    const cookieToken = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
    if (cookieToken) return { token: cookieToken, source: 'cookie' };
    return null;
  }

  function isSafeCookieMutationRequest(req: Request): boolean {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }
    const xrw = req.headers['x-requested-with'];
    if (typeof xrw === 'string' && xrw.trim().length > 0) {
      return true;
    }
    const origin = req.headers.origin;
    const hostHeader = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    if (typeof origin === 'string' && typeof hostHeader === 'string' && hostHeader.trim()) {
      try {
        const originHost = new URL(origin).host;
        const expectedHost = hostHeader.split(',')[0].trim();
        if (originHost === expectedHost) {
          return true;
        }
      } catch {
        return false;
      }
    }
    return false;
  }

  function requireAdmin(req: Request, res: Response, next: NextFunction): void {
    const auth = extractSessionAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const session = verifyAdminToken(auth.token);
    if (!session) {
      if (auth.source === 'cookie') {
        clearSessionCookie(req, res);
      }
      res.status(401).json({ error: 'Invalid or expired admin session' });
      return;
    }
    if (auth.source === 'cookie' && !isSafeCookieMutationRequest(req)) {
      res.status(403).json({ error: 'Forbidden cross-origin request' });
      return;
    }
    next();
  }

  // Admin auth status (public — returns only non-sensitive status & provided username)
  app.get('/api/auth/status', asyncHandler(async (req: Request, res: Response) => {
    const envCreds = getEnvAdminCredentials();
    const claimed = envCreds ? null : await store.refreshAdminCredential();
    const auth = extractSessionAuth(req);
    const session = auth ? verifyAdminToken(auth.token) : null;
    if (auth?.source === 'cookie') {
      if (session) {
        // Refresh sliding 30-day cookie window on valid visit/refresh
        setSessionCookie(req, res, auth.token);
      } else {
        clearSessionCookie(req, res);
      }
    }
    const needsSetup = !envCreds && !claimed;
    const adminUsername = envCreds
      ? envCreds.username
      : claimed
        ? claimed.username
        : getDefaultAdminUsername();

    res.json({
      authenticated: Boolean(session),
      username: session?.sub ?? null,
      needsSetup,
      adminUsername,
    });
  }));

  // One-time first-run admin setup (locked once claimed or when ADMIN_PASSWORD is set)
  app.post('/api/auth/setup', asyncHandler(async (req: Request, res: Response) => {
    if (getEnvAdminCredentials() || (await store.refreshAdminCredential())) {
      return res.status(409).json({
        error: 'Admin credentials are already configured. Please sign in.',
      });
    }
    const { password } = req.body || {};
    const resolvedUsername = getDefaultAdminUsername();

    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        error: 'Password must be between 6 and 128 characters.',
      });
    }

    const passwordHash = hashPassword(password);
    const record = await store.claimAdminCredential(resolvedUsername, passwordHash);
    const token = issueAdminToken(record.username);
    setSessionCookie(req, res, token);
    return res.status(201).json({
      token,
      username: record.username,
    });
  }));

  // Admin sign in (no registration — provided admin account only)
  app.post('/api/auth/login', asyncHandler(async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (entry && now < entry.resetAt && entry.count >= MAX_LOGIN_ATTEMPTS) {
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
      });
    }

    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const envCreds = getEnvAdminCredentials();
    const claimed = envCreds ? null : await store.refreshAdminCredential();

    if (!envCreds && !claimed) {
      return res.status(409).json({
        error: 'Admin password has not been set up yet.',
      });
    }

    const submittedUser = username.trim().toLowerCase();
    let valid = false;
    let resolvedUsername = '';

    if (envCreds) {
      const userMatch = timingSafeStringEqual(
        submittedUser,
        envCreds.username.toLowerCase()
      );
      const passMatch = timingSafeStringEqual(password, envCreds.password);
      valid = userMatch && passMatch;
      resolvedUsername = envCreds.username;
    } else if (claimed) {
      const userMatch = timingSafeStringEqual(
        submittedUser,
        claimed.username.toLowerCase()
      );
      const passMatch = verifyPasswordHash(password, claimed.passwordHash);
      valid = userMatch && passMatch;
      resolvedUsername = claimed.username;
    }

    if (!valid) {
      const current =
        entry && now < entry.resetAt
          ? { count: entry.count + 1, resetAt: entry.resetAt }
          : { count: 1, resetAt: now + LOGIN_WINDOW_MS };
      loginAttempts.set(ip, current);
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    loginAttempts.delete(ip);
    const token = issueAdminToken(resolvedUsername);
    setSessionCookie(req, res, token);
    return res.json({
      token,
      username: resolvedUsername,
    });
  }));

  // Admin sign out (revokes current token and clears HttpOnly cookie)
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const auth = extractSessionAuth(req);
    if (auth?.source === 'cookie' && !isSafeCookieMutationRequest(req)) {
      return res.status(403).json({ error: 'Forbidden cross-origin request' });
    }
    const bearer = extractBearerToken(req);
    const cookieToken = parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME);
    if (bearer) revokeAdminToken(bearer);
    if (cookieToken) revokeAdminToken(cookieToken);
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  // All remaining /api/* routes require a verified admin session
  app.use('/api', requireAdmin);

  // Health & full initial state
  app.get('/api/state', (_req: Request, res: Response) => {
    res.json({
      state: store.getState(),
      stripe: getStripeStatus(),
    });
  });

  app.get('/api/stripe/status', (_req: Request, res: Response) => {
    res.json(getStripeStatus());
  });

  // Create a floor/building (department) with payout details + initial vacant units
  app.post('/api/departments', asyncHandler(async (req: Request, res: Response) => {
    try {
      const result = store.addDepartment(req.body || {});
      await store.flush();
      return res.status(201).json({ ...result, state: store.getState() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to add floor / building';
      return res.status(400).json({ error: msg });
    }
  }));

  // Update department automation rules
  app.patch('/api/departments/:id', asyncHandler(async (req: Request, res: Response) => {
    const deptId = decodeURIComponent(req.params.id) as DepartmentName;
    if (!store.getState().departments.some((d) => d.id === deptId)) {
      return res.status(400).json({ error: 'Invalid department' });
    }
    const { payoutMode, stripeDestinationId, bankAccountLabel, autoDeductStripeFee, managerName } =
      req.body || {};
    const updated = store.updateDepartmentConfig(deptId, {
      ...(payoutMode && ['instant', 'daily_batch', 'manual'].includes(payoutMode)
        ? { payoutMode }
        : {}),
      ...(typeof stripeDestinationId === 'string'
        ? { stripeDestinationId: stripeDestinationId.trim() }
        : {}),
      ...(typeof bankAccountLabel === 'string'
        ? { bankAccountLabel: bankAccountLabel.trim() }
        : {}),
      ...(typeof autoDeductStripeFee === 'boolean' ? { autoDeductStripeFee } : {}),
      ...(typeof managerName === 'string' ? { managerName: managerName.trim() } : {}),
    });
    if (!updated) return res.status(404).json({ error: 'Department not found' });
    await store.flush();
    res.json({ department: updated, state: store.getState() });
  }));

  // Create a unit (adds the floor/department first when it does not exist yet)
  app.post('/api/units', asyncHandler(async (req: Request, res: Response) => {
    const { code, department, monthlyRent, defaultParkingFee, parkingVehicleType } = req.body || {};
    const rent = Number(monthlyRent);
    const parking = Number(defaultParkingFee);
    if (typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Unit code is required' });
    }
    if (typeof department !== 'string' || !department.trim()) {
      return res.status(400).json({ error: 'Floor is required' });
    }
    if (!Number.isFinite(rent) || rent < 0 || !Number.isFinite(parking) || parking < 0) {
      return res.status(400).json({ error: 'Valid rent and parking fee are required' });
    }
    const unit = store.createUnit({
      code,
      department,
      monthlyRent: rent,
      defaultParkingFee: parking,
      parkingVehicleType: typeof parkingVehicleType === 'string' ? parkingVehicleType : undefined,
    });
    if (!unit) return res.status(409).json({ error: 'A unit with that code already exists' });
    await store.flush();
    res.json({ unit, state: store.getState() });
  }));

  // Update unit rent & notes
  app.patch('/api/units/:id', asyncHandler(async (req: Request, res: Response) => {
    const unit = store.updateUnit(req.params.id, req.body || {});
    if (!unit) return res.status(404).json({ error: 'Unit not found' });
    await store.flush();
    res.json({ unit, state: store.getState() });
  }));

  // Upsert tenant
  app.post('/api/tenants', asyncHandler(async (req: Request, res: Response) => {
    const { id, fullName, unitId, contactNumber, email, moveInDate, status, notes } =
      req.body || {};
    const isMovingOutExisting = typeof id === 'string' && id.trim().length > 0 && status === 'Moved out';
    if (!isMovingOutExisting && (typeof fullName !== 'string' || !fullName.trim())) {
      return res.status(400).json({ error: 'Full name is required' });
    }
    const tenant = store.upsertTenant({
      id,
      fullName: typeof fullName === 'string' ? fullName : '',
      unitId: unitId || null,
      contactNumber: contactNumber || '',
      email: email || '',
      moveInDate: moveInDate || new Date().toISOString().slice(0, 10),
      status: status === 'Moved out' ? 'Moved out' : 'Active',
      notes: notes || '',
    });
    await store.flush();
    res.json({ tenant, state: store.getState() });
  }));

  // Delete all tenants history (tenants, tenant bills, and tenant payment/payout history; keeps units & floors vacant)
  app.delete('/api/tenants/history', asyncHandler(async (_req: Request, res: Response) => {
    store.clearAllTenantsHistory();
    await store.flush();
    res.json({ ok: true, state: store.getState() });
  }));

  // Generate bills for a month
  app.post('/api/bills/generate', asyncHandler(async (req: Request, res: Response) => {
    const { month, electricRate, waterRate } = req.body || {};
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Valid month (YYYY-MM) is required' });
    }
    const result = store.generateBillsForMonth(
      month,
      Number(electricRate) > 0 ? Number(electricRate) : undefined,
      Number(waterRate) > 0 ? Number(waterRate) : undefined
    );
    await store.flush();
    res.json({ ...result, state: store.getState() });
  }));

  // Sync carry-over unpaid balances from prior month into target month bills (and create any missing bills)
  app.post('/api/bills/sync-previous', asyncHandler(async (req: Request, res: Response) => {
    const { month, electricRate, waterRate } = req.body || {};
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Valid month (YYYY-MM) is required' });
    }
    const result = store.syncCarryOverForMonth(
      month,
      Number(electricRate) > 0 ? Number(electricRate) : undefined,
      Number(waterRate) > 0 ? Number(waterRate) : undefined
    );
    await store.flush();
    res.json({ ...result, state: store.getState() });
  }));

  // Update a bill's readings / fees
  app.patch('/api/bills/:id', asyncHandler(async (req: Request, res: Response) => {
    const bill = store.updateBill(req.params.id, req.body || {});
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    await store.flush();
    res.json({ bill, state: store.getState() });
  }));

  // Re-pull previous balance + meter readings from the unit's last bill
  app.post('/api/bills/:id/refresh-previous', asyncHandler(async (req: Request, res: Response) => {
    const bill = store.refreshPrevious(req.params.id);
    if (!bill) {
      return res.status(404).json({ error: 'No earlier bill found for this unit.' });
    }
    await store.flush();
    res.json({ bill, state: store.getState() });
  }));

  // Record a manual / cash / bank / GCash payment
  app.post('/api/payments', asyncHandler(async (req: Request, res: Response) => {
    const { billId, amount, method, receivedBy, reference } = req.body || {};
    const numAmount = Number(amount);
    if (!billId || !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid billId and positive amount are required' });
    }
    const validMethods: PaymentMethod[] = [
      'Cash',
      'Bank Transfer',
      'GCash',
      'Stripe Card',
      'Stripe Link',
    ];
    const safeMethod: PaymentMethod = validMethods.includes(method) ? method : 'Cash';
    const result = store.recordPayment({
      billId,
      amount: numAmount,
      method: safeMethod,
      receivedBy: typeof receivedBy === 'string' && receivedBy.trim() ? receivedBy.trim() : 'SVC Treasury',
      reference: typeof reference === 'string' ? reference.trim() : undefined,
    });
    if (!result) return res.status(404).json({ error: 'Bill not found' });
    await store.flush();
    res.json({ ...result, state: store.getState() });
  }));

  // Delete a transaction (reverses payment on bill)
  app.delete('/api/transactions/:id', asyncHandler(async (req: Request, res: Response) => {
    const ok = store.deleteTransaction(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Transaction not found' });
    await store.flush();
    res.json({ ok: true, state: store.getState() });
  }));

  // Extra billing (non-tenant / external business, e.g., jeepney parking, water, electricity)
  app.post('/api/extra-bills', asyncHandler(async (req: Request, res: Response) => {
    const {
      month,
      customerName,
      category,
      vehicleOrRef,
      parkingFee,
      electric,
      water,
      unpaidElectric,
      unpaidWater,
      previousBalance,
      previousBalanceLabel,
      otherFee,
      otherFeeLabel,
      notes,
    } = req.body || {};

    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Valid month (YYYY-MM) is required' });
    }
    if (typeof customerName !== 'string' || !customerName.trim()) {
      return res.status(400).json({ error: 'Name / business label is required' });
    }

    const extraBill = store.createExtraBill({
      month,
      customerName,
      category: typeof category === 'string' && category.trim() ? category : 'Jeepney Parking',
      vehicleOrRef: typeof vehicleOrRef === 'string' ? vehicleOrRef : '',
      parkingFee: Number(parkingFee) || 0,
      electric: electric && typeof electric === 'object' ? electric : undefined,
      water: water && typeof water === 'object' ? water : undefined,
      unpaidElectric: Number(unpaidElectric) || 0,
      unpaidWater: Number(unpaidWater) || 0,
      previousBalance: Number(previousBalance) || 0,
      previousBalanceLabel: typeof previousBalanceLabel === 'string' ? previousBalanceLabel : undefined,
      otherFee: Number(otherFee) || 0,
      otherFeeLabel: typeof otherFeeLabel === 'string' ? otherFeeLabel : '',
      notes: typeof notes === 'string' ? notes : '',
    });
    await store.flush();
    res.status(201).json({ extraBill, state: store.getState() });
  }));

  app.post('/api/extra-bills/carry-forward', asyncHandler(async (req: Request, res: Response) => {
    const { month } = req.body || {};
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Valid month (YYYY-MM) is required' });
    }
    const result = store.carryForwardExtraBills(month);
    await store.flush();
    res.json({ ...result, state: store.getState() });
  }));

  app.patch('/api/extra-bills/:id', asyncHandler(async (req: Request, res: Response) => {
    const extraBill = store.updateExtraBill(req.params.id, req.body || {});
    if (!extraBill) return res.status(404).json({ error: 'Extra bill not found' });
    await store.flush();
    res.json({ extraBill, state: store.getState() });
  }));

  app.delete('/api/extra-bills/:id', asyncHandler(async (req: Request, res: Response) => {
    const ok = store.deleteExtraBill(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Extra bill not found' });
    await store.flush();
    res.json({ ok: true, state: store.getState() });
  }));

  app.post('/api/extra-bills/:id/payment', asyncHandler(async (req: Request, res: Response) => {
    const { amount, method, receivedBy, reference } = req.body || {};
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid positive amount is required' });
    }
    const validMethods: PaymentMethod[] = ['Cash', 'Bank Transfer', 'GCash'];
    const safeMethod: PaymentMethod = validMethods.includes(method) ? method : 'Cash';
    const result = store.recordExtraPayment({
      extraBillId: req.params.id,
      amount: numAmount,
      method: safeMethod,
      receivedBy: typeof receivedBy === 'string' && receivedBy.trim() ? receivedBy.trim() : 'SVC Treasury',
      reference: typeof reference === 'string' ? reference.trim() : undefined,
    });
    if (!result) return res.status(404).json({ error: 'Extra bill not found' });
    await store.flush();
    res.json({ ...result, state: store.getState() });
  }));

  // Create real Stripe Checkout Session for a bill
  app.post('/api/stripe/checkout', asyncHandler(async (req: Request, res: Response) => {
    const stripe = getStripeClient();
    if (!stripe) {
      return res.status(400).json({
        error: 'STRIPE_NOT_CONFIGURED',
        message:
          'STRIPE_SECRET_KEY is not configured. Add STRIPE_SECRET_KEY in AI Studio Secrets to generate live Stripe Checkout sessions.',
      });
    }

    const { billId, customAmount } = req.body || {};
    const bill = store.getState().bills.find((b) => b.id === billId);
    if (!bill) return res.status(404).json({ error: 'Bill not found' });

    const computed = computeBill(bill);
    const chargeAmount =
      typeof customAmount === 'number' && customAmount > 0
        ? Math.min(customAmount, computed.remainingBalance || computed.totalDue)
        : computed.remainingBalance > 0
          ? computed.remainingBalance
          : computed.totalDue;

    if (chargeAmount <= 0) {
      return res.status(400).json({ error: 'This bill has zero remaining balance.' });
    }

    try {
      const origin = resolveAppOrigin(req);
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: 'php',
              product_data: {
                name: `SVC Unit ${bill.displayCode} — ${bill.monthLabel}`,
                description: `${bill.department} · Tenant: ${bill.tenantName} (Rent + Utilities)`,
              },
              unit_amount: Math.round(chargeAmount * 100),
            },
            quantity: 1,
          },
        ],
        metadata: {
          billId: bill.id,
          unitCode: bill.unitCode,
          displayCode: bill.displayCode,
          department: bill.department,
          tenantName: bill.tenantName,
          month: bill.month,
        },
        success_url: `${origin}/?stripe_session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/?stripe_cancelled=1`,
      });

      store.updateBill(bill.id, {
        stripeCheckoutUrl: session.url || '',
        stripeSessionId: session.id,
      });
      await store.flush();

      return res.json({
        url: session.url,
        sessionId: session.id,
        state: store.getState(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stripe checkout error';
      return res.status(500).json({ error: 'STRIPE_API_ERROR', message: msg });
    }
  }));

  // Verify returning Stripe Checkout Session and settle bill idempotently
  app.post('/api/stripe/verify-session', asyncHandler(async (req: Request, res: Response) => {
    const stripe = getStripeClient();
    const { sessionId } = req.body || {};
    if (!stripe || typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
      return res.status(400).json({ error: 'Invalid session or Stripe not configured' });
    }

    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.payment_status !== 'paid') {
        return res.json({ settled: false, status: session.payment_status });
      }
      const billId = session.metadata?.billId;
      const amount = (session.amount_total || 0) / 100;
      if (!billId || amount <= 0) {
        return res.status(400).json({ error: 'Session metadata missing billId' });
      }
      const result = store.recordPayment({
        billId,
        amount,
        method: 'Stripe Card',
        receivedBy: 'Stripe Checkout',
        reference: session.id.slice(-10).toUpperCase(),
        stripeEventId: `sess_${session.id}`,
        stripePaymentIntentId:
          typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
      });
      if (result) {
        await store.flush();
      }
      return res.json({ settled: true, state: store.getState() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify Stripe session';
      return res.status(500).json({ error: msg });
    }
  }));

  // Execute Department Payout (Stripe Transfer/Payout or Bank Payout)
  app.post('/api/payouts', asyncHandler(async (req: Request, res: Response) => {
    const { department, amount, method, month } = req.body || {};
    if (!store.getState().departments.some((d) => d.id === department)) {
      return res.status(400).json({ error: 'Invalid department' });
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid positive payout amount is required' });
    }

    const deptConfig = store.getState().departments.find((d) => d.id === department);
    let stripePayoutId: string | undefined;

    if (method === 'Stripe Payout') {
      const stripe = getStripeClient();
      if (!stripe) {
        return res.status(400).json({
          error: 'STRIPE_NOT_CONFIGURED',
          message:
            'STRIPE_SECRET_KEY is not configured. Add STRIPE_SECRET_KEY in Secrets to send live Stripe payouts, or choose Bank Payout.',
        });
      }
      try {
        if (deptConfig?.stripeDestinationId?.startsWith('acct_')) {
          const transfer = await stripe.transfers.create({
            amount: Math.round(numAmount * 100),
            currency: 'php',
            destination: deptConfig.stripeDestinationId,
            description: `SVC Automated Department Payout — ${department}`,
          });
          stripePayoutId = transfer.id;
        } else {
          const payout = await stripe.payouts.create({
            amount: Math.round(numAmount * 100),
            currency: 'php',
            description: `SVC Department Payout — ${department}`,
          });
          stripePayoutId = payout.id;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stripe payout API error';
        return res.status(500).json({ error: 'STRIPE_API_ERROR', message: msg });
      }
    }

    const txn = store.recordPayout({
      department,
      amount: numAmount,
      method: method === 'Stripe Payout' ? 'Stripe Payout' : 'Bank Payout',
      stripePayoutId,
      month,
    });

    await store.flush();

    return res.json({ transaction: txn, state: store.getState() });
  }));

  // Sandbox Stripe Webhook Trigger (explicitly marked as Sandbox Test for preview verification when STRIPE_SECRET_KEY is not yet set)
  app.post('/api/stripe/sandbox-webhook', asyncHandler(async (req: Request, res: Response) => {
    const { billId, amount, method } = req.body || {};
    const bill = store.getState().bills.find((b) => b.id === billId);
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    const computed = computeBill(bill);
    const payAmount =
      typeof amount === 'number' && amount > 0
        ? amount
        : computed.remainingBalance > 0
          ? computed.remainingBalance
          : computed.totalDue;

    const eventId = `evt_sandbox_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const piId = `pi_sandbox_${Math.random().toString(36).slice(2, 10)}`;

    const result = store.recordPayment({
      billId: bill.id,
      amount: payAmount,
      method: method === 'Stripe Link' ? 'Stripe Link' : 'Stripe Card',
      receivedBy: 'Stripe Sandbox Webhook',
      reference: `SBX-${bill.unitCode}-${String(Date.now()).slice(-4)}`,
      stripeEventId: eventId,
      stripePaymentIntentId: piId,
      isSandbox: true,
    });

    if (!result) return res.status(400).json({ error: 'Failed to process sandbox event' });

    await store.flush();

    return res.json({ ...result, state: store.getState() });
  }));

  // CSV export of transactions
  app.get('/api/transactions/export', (req: Request, res: Response) => {
    const deptFilter = typeof req.query.department === 'string' ? req.query.department : 'All';
    const monthFilter = typeof req.query.month === 'string' ? req.query.month : 'All';
    const rows = store.getState().transactions.filter((t) => {
      if (deptFilter !== 'All' && t.department !== deptFilter) return false;
      if (monthFilter !== 'All' && t.month !== monthFilter) return false;
      return true;
    });

    const header = [
      'Transaction ID',
      'Type',
      'Date',
      'Month',
      'Department',
      'Unit',
      'Tenant / Recipient',
      'Method',
      'Gross Amount (PHP)',
      'Stripe Fee (PHP)',
      'Net Amount (PHP)',
      'Status',
      'Reference',
    ];
    const lines = [
      header.map(csvSafeCell).join(','),
      ...rows.map((t) =>
        [
          t.id,
          t.type,
          t.createdAt,
          t.monthLabel,
          t.department,
          t.displayCode || '-',
          t.tenantName || t.receivedBy,
          t.method,
          t.amount.toFixed(2),
          t.stripeFee.toFixed(2),
          t.netAmount.toFixed(2),
          t.status,
          t.reference,
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="svc-transactions-report.csv"');
    res.send(lines.join('\n'));
  });

  // Unknown /api routes -> JSON 404 (never SPA/HTML fallback, so fetch().json() works)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Central error handler -> JSON errors (async route errors arrive here via asyncHandler)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    if (res.headersSent) return;
    const e = err as (Error & { status?: number; statusCode?: number }) | undefined;
    const status = e?.statusCode ?? e?.status ?? 500;
    res.status(status).json({
      error: status < 500 ? e?.message || 'Bad request' : 'Internal server error',
    });
  });

  return app;
}
