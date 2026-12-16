import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseMonthValue(value: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec((value || '').trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year >= 1970 && year <= 9999 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function formatMonthValue(year: number, month: number): string {
  const clampedYear = Math.max(1970, Math.min(9999, year));
  const clampedMonth = Math.max(1, Math.min(12, month));
  return `${String(clampedYear).padStart(4, '0')}-${String(clampedMonth).padStart(2, '0')}`;
}

interface MonthPickerProps {
  value: string;
  onChange: (month: string) => void;
  className?: string;
  ariaLabel?: string;
}

export const MonthPicker: React.FC<MonthPickerProps> = ({
  value,
  onChange,
  className = '',
  ariaLabel = 'Select billing month',
}) => {
  const { year, month } = parseMonthValue(value);
  const currentYear = new Date().getFullYear();

  const minYear = Math.min(2020, year - 5);
  const maxYear = Math.max(currentYear + 20, year + 15);
  const years: number[] = [];
  for (let y = minYear; y <= maxYear; y++) {
    years.push(y);
  }

  const handleStep = (delta: number) => {
    let nextMonth = month + delta;
    let nextYear = year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    onChange(formatMonthValue(nextYear, nextMonth));
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center h-[38px] bg-white border border-slate-200 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-[#282366]/20 focus-within:border-[#282366] ${className}`}
    >
      <button
        type="button"
        onClick={() => handleStep(-1)}
        title="Previous month"
        aria-label="Previous month"
        className="h-full px-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-r border-slate-200 transition-colors shrink-0 cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <select
        value={month}
        onChange={(e) => onChange(formatMonthValue(year, Number(e.target.value)))}
        aria-label="Month"
        className="h-full flex-1 min-w-0 px-2.5 text-sm font-medium text-slate-800 bg-transparent focus:outline-none cursor-pointer"
      >
        {MONTH_NAMES.map((label, idx) => (
          <option key={label} value={idx + 1}>
            {label}
          </option>
        ))}
      </select>

      <select
        value={year}
        onChange={(e) => onChange(formatMonthValue(Number(e.target.value), month))}
        aria-label="Year"
        className="h-full px-2.5 text-sm font-medium text-slate-800 bg-transparent border-l border-slate-200 focus:outline-none tabular-nums shrink-0 cursor-pointer"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => handleStep(1)}
        title="Next month"
        aria-label="Next month"
        className="h-full px-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 border-l border-slate-200 transition-colors shrink-0 cursor-pointer"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
};
