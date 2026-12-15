import React, { useMemo, useState } from 'react';
import { Building2, X } from 'lucide-react';
import { PayoutMode, VEHICLE_TYPES } from '../types';

interface FloorBuildingDrawerProps {
  onClose: () => void;
  onSave: (input: {
    name: string;
    code: string;
    managerName: string;
    bankAccountLabel: string;
    payoutMode: PayoutMode;
    unitCount: number;
    unitPrefix: string;
    monthlyRent: number;
    defaultParkingFee: number;
    parkingVehicleType: string;
  }) => Promise<void>;
}

function suggestPrefix(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/);
  const raw = words
    .map((w) => (/^\d/.test(w) ? w.replace(/[^0-9a-zA-Z]/g, '').slice(0, 2) : w[0]))
    .join('')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  return raw || 'FL';
}

export const FloorBuildingDrawer: React.FC<FloorBuildingDrawerProps> = ({
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [customPrefix, setCustomPrefix] = useState('');
  const [prefixTouched, setPrefixTouched] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [managerName, setManagerName] = useState('');
  const [bankAccountLabel, setBankAccountLabel] = useState('');
  const [payoutMode, setPayoutMode] = useState<PayoutMode>('instant');
  const [unitCount, setUnitCount] = useState('4');
  const [monthlyRent, setMonthlyRent] = useState('5500');
  const [defaultParkingFee, setDefaultParkingFee] = useState('0');
  const [parkingVehicleType, setParkingVehicleType] = useState('None');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unitPrefix = useMemo(() => {
    if (prefixTouched) return customPrefix.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return suggestPrefix(name);
  }, [prefixTouched, customPrefix, name]);

  const deptCode = useMemo(() => {
    if (codeTouched) return customCode.toUpperCase();
    const prefix = suggestPrefix(name);
    return prefix ? `DEPT-${prefix}` : '';
  }, [codeTouched, customCode, name]);

  const parsedUnitCount = Math.min(30, Math.max(0, Math.floor(Number(unitCount) || 0)));

  const previewUnits = useMemo(() => {
    if (!unitPrefix || parsedUnitCount <= 0) return [];
    const list: string[] = [];
    for (let i = 1; i <= Math.min(parsedUnitCount, 5); i++) {
      list.push(`${unitPrefix}${i}`);
    }
    if (parsedUnitCount > 5) {
      list.push(`… ${unitPrefix}${parsedUnitCount}`);
    }
    return list;
  }, [unitPrefix, parsedUnitCount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a floor or building name.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({
        name: trimmed,
        code: deptCode,
        managerName: managerName.trim(),
        bankAccountLabel: bankAccountLabel.trim(),
        payoutMode,
        unitCount: parsedUnitCount,
        unitPrefix,
        monthlyRent: Math.max(0, Number(monthlyRent) || 0),
        defaultParkingFee: Math.max(0, Number(defaultParkingFee) || 0),
        parkingVehicleType: parkingVehicleType === 'None' ? '' : parkingVehicleType,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add floor / building');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[440px] bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-slate-100 text-[#282366] mt-0.5">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Add floor / building
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Create a new floor or building and set up its tenant units.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close floor or building drawer"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Floor / Building name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 5th Floor or Annex Building"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department code
              </label>
              <input
                type="text"
                value={deptCode}
                onChange={(e) => {
                  setCodeTouched(true);
                  setCustomCode(e.target.value);
                }}
                placeholder="DEPT-5F"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payout rule
              </label>
              <select
                value={payoutMode}
                onChange={(e) => setPayoutMode(e.target.value as PayoutMode)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="instant">Instant Auto-Payout</option>
                <option value="daily_batch">Daily Batch</option>
                <option value="manual">Manual Release</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Floor / Building lead
              </label>
              <input
                type="text"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bank / settlement label
              </label>
              <input
                type="text"
                value={bankAccountLabel}
                onChange={(e) => setBankAccountLabel(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Units for tenants
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically create vacant units on this floor/building so you can assign tenants right away.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Number of units
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={unitCount}
                  onChange={(e) => setUnitCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit code prefix
                </label>
                <input
                  type="text"
                  value={unitPrefix}
                  onChange={(e) => {
                    setPrefixTouched(true);
                    setCustomPrefix(e.target.value);
                  }}
                  placeholder="5F"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default rent (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={monthlyRent}
                  onChange={(e) => setMonthlyRent(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parking fee (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={defaultParkingFee}
                  onChange={(e) => setDefaultParkingFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vehicle type
                </label>
                <select
                  value={parkingVehicleType}
                  onChange={(e) => setParkingVehicleType(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {previewUnits.length > 0 && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Units to be created ({parsedUnitCount})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {previewUnits.map((code) => (
                    <span
                      key={code}
                      className="px-2 py-0.5 text-xs font-mono font-medium bg-white border border-slate-200 rounded text-slate-700"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center gap-3">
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
            {saving ? 'Adding...' : 'Save floor / building'}
          </button>
        </div>
      </form>
    </div>
  );
};
