import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Unit, VEHICLE_TYPES } from '../types';

interface UnitDrawerProps {
  unit: Unit;
  onClose: () => void;
  onSave: (
    unitId: string,
    patch: Partial<Pick<Unit, 'monthlyRent' | 'defaultParkingFee' | 'parkingVehicleType' | 'notes'>>
  ) => Promise<void>;
}

const PRESET_VEHICLE_OPTIONS = VEHICLE_TYPES.filter((v) => v !== 'Other');

export const UnitDrawer: React.FC<UnitDrawerProps> = ({ unit, onClose, onSave }) => {
  const initialVehicle = unit.parkingVehicleType?.trim() || '';
  const isInitialPreset =
    !initialVehicle || PRESET_VEHICLE_OPTIONS.includes(initialVehicle as (typeof PRESET_VEHICLE_OPTIONS)[number]);

  const [monthlyRent, setMonthlyRent] = useState(String(unit.monthlyRent));
  const [defaultParkingFee, setDefaultParkingFee] = useState(
    String(unit.defaultParkingFee)
  );
  const [vehicleSelect, setVehicleSelect] = useState(
    !initialVehicle ? 'None' : isInitialPreset ? initialVehicle : 'Other'
  );
  const [customVehicleType, setCustomVehicleType] = useState(
    !isInitialPreset ? initialVehicle : ''
  );
  const [notes, setNotes] = useState(unit.notes || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const resolvedVehicleType =
        vehicleSelect === 'None'
          ? ''
          : vehicleSelect === 'Other'
            ? customVehicleType.trim() || 'Other'
            : vehicleSelect;
      await onSave(unit.id, {
        monthlyRent: Math.max(0, Number(monthlyRent) || 0),
        defaultParkingFee: Math.max(0, Number(defaultParkingFee) || 0),
        parkingVehicleType: resolvedVehicleType,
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
        className="w-full max-w-[400px] bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {unit.code} · {unit.label}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {unit.department} · Monthly rent &amp; parking used when bills are generated.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close unit drawer"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Monthly rent (PHP)
            </label>
            <input
              type="number"
              value={monthlyRent}
              onChange={(e) => setMonthlyRent(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
            />
            <p className="text-xs text-slate-400 mt-1">
              Applied to each new bill for this unit.
            </p>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Parking Area &amp; Vehicle
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parking fee (PHP)
                </label>
                <input
                  type="number"
                  min={0}
                  value={defaultParkingFee}
                  onChange={(e) => setDefaultParkingFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vehicle type
                </label>
                <select
                  value={vehicleSelect}
                  onChange={(e) => setVehicleSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                >
                  {VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {vehicleSelect === 'Other' && (
              <div>
                <label className="block text-xs text-slate-500 mb-1">
                  Specify vehicle type
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={customVehicleType}
                  onChange={(e) => setCustomVehicleType(e.target.value)}
                  placeholder="e.g. Electric Scooter, Compact Hatchback"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#282366]/20 focus:border-[#282366]"
                />
              </div>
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
              placeholder="Optional unit notes"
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
            {saving ? 'Saving...' : 'Save unit'}
          </button>
        </div>
      </form>
    </div>
  );
};
