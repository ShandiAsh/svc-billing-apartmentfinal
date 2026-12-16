import React, { useState } from 'react';
import { Building2, X } from 'lucide-react';
import { DepartmentConfig, Tenant, Unit } from '../types';

interface TenantDrawerProps {
  tenant: Tenant | null;
  units: Unit[];
  tenants?: Tenant[];
  departments: DepartmentConfig[];
  onClose: () => void;
  onAddFloorBuilding?: () => void;
  onSave: (input: {
    id?: string;
    fullName: string;
    unitId: string | null;
    contactNumber: string;
    email: string;
    moveInDate: string;
    status: 'Active' | 'Moved out';
    notes: string;
  }) => Promise<void>;
}

export const TenantDrawer: React.FC<TenantDrawerProps> = ({
  tenant,
  units,
  tenants = [],
  departments,
  onClose,
  onAddFloorBuilding,
  onSave,
}) => {
  const [fullName, setFullName] = useState(tenant?.fullName || '');
  const [unitId, setUnitId] = useState(tenant?.unitId || '');
  const [contactNumber, setContactNumber] = useState(tenant?.contactNumber || '');
  const [moveInDate, setMoveInDate] = useState(
    tenant?.moveInDate || new Date().toISOString().slice(0, 10)
  );
  const [email, setEmail] = useState(tenant?.email || '');
  const [status, setStatus] = useState<'Active' | 'Moved out'>(
    tenant?.status || 'Active'
  );
  const [notes, setNotes] = useState(tenant?.notes || '');
  const [saving, setSaving] = useState(false);

  const isMovingOut = status === 'Moved out';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() && !(tenant && isMovingOut)) return;
    setSaving(true);
    try {
      await onSave({
        id: tenant?.id,
        fullName: fullName.trim() || tenant?.fullName || '',
        unitId: isMovingOut ? null : unitId || null,
        contactNumber,
        email,
        moveInDate,
        status,
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[420px] bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {tenant ? 'Edit tenant' : 'Add tenant'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tenant details and the unit they occupy.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tenant drawer"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full name
            </label>
            <input
              type="text"
              required={!(tenant && isMovingOut)}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. MS. IRISH"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-700">
                Unit
              </label>
              {onAddFloorBuilding && (
                <button
                  type="button"
                  onClick={onAddFloorBuilding}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#282366] hover:underline cursor-pointer"
                >
                  <Building2 className="w-3 h-3" />
                  Add floor / building
                </button>
              )}
            </div>
            <select
              value={isMovingOut ? '' : unitId}
              disabled={isMovingOut}
              onChange={(e) => setUnitId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500"
            >
              <option value="">
                {isMovingOut ? 'Unassigned (unit will be available)' : 'Unassigned'}
              </option>
              {departments.map((dept) => {
                const deptUnits = units.filter((u) => u.department === dept.id);
                if (deptUnits.length === 0) return null;
                return (
                  <optgroup key={dept.id} label={dept.id}>
                    {deptUnits.map((u) => {
                      const occupant = u.tenantId
                        ? tenants.find((t) => t.id === u.tenantId && t.status === 'Active')
                        : undefined;
                      const isCurrent = Boolean(tenant && u.id === tenant.unitId);
                      const statusNote = isCurrent
                        ? 'Current'
                        : occupant
                          ? `Occupied · ${occupant.fullName}`
                          : 'Available';
                      return (
                        <option key={u.id} value={u.id}>
                          {u.code} · {u.label} ({statusNote})
                        </option>
                      );
                    })}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact number
              </label>
              <input
                type="text"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="0917..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Move-in date
              </label>
              <input
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'Active' | 'Moved out')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="Active">Active</option>
              <option value="Moved out">Moved out</option>
            </select>
            {isMovingOut && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
                Saving as <strong>Moved out</strong> removes this tenant from the Tenants list and makes their floor/unit available again. All billing records remain unchanged.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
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
            {saving
              ? 'Saving...'
              : tenant && isMovingOut
                ? 'Move out & remove'
                : 'Save tenant'}
          </button>
        </div>
      </form>
    </div>
  );
};
