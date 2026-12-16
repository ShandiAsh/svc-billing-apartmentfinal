import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { SVC_LOGO_URL } from './BillingSlip';

interface AdminLoginViewProps {
  needsSetup: boolean;
  adminUsername: string;
  initialNotice?: string | null;
  onAuthenticated: (token: string, username: string) => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  needsSetup,
  adminUsername,
  initialNotice,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState(adminUsername || 'admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice || null);

  useEffect(() => {
    if (adminUsername) {
      setUsername(adminUsername);
    }
  }, [adminUsername]);

  useEffect(() => {
    if (initialNotice) {
      setError(initialNotice);
    }
  }, [initialNotice]);

  const constantUsername = adminUsername || 'admin';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = (needsSetup ? constantUsername : username).trim();
    if (!trimmedUser) {
      setError('Administrator username is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    if (needsSetup) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setError(null);
    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SVC-Billing-Admin',
        },
        body: JSON.stringify({
          username: trimmedUser,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }
      if (typeof data.token !== 'string' || !data.token) {
        throw new Error('Server did not issue a session token.');
      }
      onAuthenticated(data.token, data.username || trimmedUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900">
      <div className="w-full max-w-[420px] space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <img
            src={SVC_LOGO_URL}
            alt="SVC Crest Logo"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover border border-slate-200 shadow-sm"
          />
          <div>
            <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              SVC Property &amp; Department Billing
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              {needsSetup ? 'Initialize admin password' : 'Admin sign in'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {needsSetup
                ? 'Constant admin account — no registration needed. Set a password or add ADMIN_PASSWORD in Secrets.'
                : 'Authorized administrator access only.'}
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4"
        >
          {/* Constant Admin Account Banner */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#282366] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-[#F7C325]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Admin Account
                </div>
                <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                  {constantUsername}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
              Admin Only
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {!needsSetup && (
            <div>
              <label
                htmlFor="admin-username"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={constantUsername}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              {needsSetup ? 'Admin password' : 'Password'}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'Minimum 6 characters' : 'Enter password'}
                className="w-full pl-9 pr-10 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-confirm-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Confirm password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#282366] hover:bg-[#1f1b52] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {submitting
              ? needsSetup
                ? 'Saving...'
                : 'Signing in...'
              : needsSetup
                ? 'Save admin password & sign in'
                : 'Sign in'}
          </button>

          <p className="text-[11px] text-slate-400 text-center pt-1">
            {needsSetup
              ? 'To keep one permanent password across every push and deployment, set ADMIN_USERNAME & ADMIN_PASSWORD in Settings → Secrets.'
              : 'Public registration is disabled. Authorized administrator access only.'}
          </p>
        </form>
      </div>
    </div>
  );
};
