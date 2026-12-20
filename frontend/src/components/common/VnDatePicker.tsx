import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function formatYmdToDmy(ymd: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return d && m && y ? `${d}/${m}/${y}` : ymd;
}

export function dateToYmd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function buildCalendarCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ ymd: string; day: number } | null> = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const ymd = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({ ymd, day });
  }
  return cells;
}

interface VnDateInputProps {
  value: string;
  onChange: (ymd: string) => void;
  ariaLabel: string;
  disabled?: boolean;
}

export function VnDateInput({ value, onChange, ariaLabel, disabled }: VnDateInputProps) {
  const [open, setOpen] = useState(false);
  const initialDate = value ? new Date(`${value}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!value) return;
    const d = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const cells = buildCalendarCells(viewYear, viewMonth);
  const today = new Date();
  const todayYmd = dateToYmd(today);
  const atMaxMonth = viewYear > today.getFullYear() || (viewYear === today.getFullYear() && viewMonth >= today.getMonth());

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (atMaxMonth) return;
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 text-left text-sm text-slate-800 transition hover:border-slate-300 disabled:bg-slate-50 disabled:text-slate-400"
      >
        <span>{value ? formatYmdToDmy(value) : 'dd/mm/yyyy'}</span>
        <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 top-12 z-40 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={prevMonth} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Tháng trước">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-slate-800">
              Tháng {String(viewMonth + 1).padStart(2, '0')} / {viewYear}
            </span>
            <button type="button" disabled={atMaxMonth} onClick={nextMonth} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30" aria-label="Tháng sau">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold text-slate-400">
            {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} />;
              const isFuture = cell.ymd > todayYmd;
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  disabled={isFuture}
                  onClick={() => { if (!isFuture) { onChange(cell.ymd); setOpen(false); } }}
                  className={`h-8 rounded-lg text-xs font-semibold transition ${
                    isFuture
                      ? 'cursor-not-allowed text-slate-300'
                      : cell.ymd === value
                        ? 'bg-brand-600 text-white shadow-sm'
                        : cell.ymd === todayYmd
                          ? 'border border-brand-500 text-brand-700 hover:bg-brand-50'
                          : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface VnMultiDatePickerProps {
  selectedDates: string[];
  onChange: (dates: string[]) => void;
}

export function VnMultiDatePicker({ selectedDates, onChange }: VnMultiDatePickerProps) {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const selectedSet = new Set(selectedDates);
  const todayYmd = dateToYmd(now);
  const atMaxMonth = viewYear > now.getFullYear() || (viewYear === now.getFullYear() && viewMonth >= now.getMonth());
  const cells = buildCalendarCells(viewYear, viewMonth);

  const toggleDate = (ymd: string) => {
    if (ymd > todayYmd) return;
    if (selectedSet.has(ymd)) {
      onChange(selectedDates.filter((d) => d !== ymd));
    } else {
      onChange([...selectedDates, ymd].sort());
    }
  };

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (atMaxMonth) return;
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  const summaryText =
    selectedDates.length === 0
      ? 'Chọn các ngày cần xuất (dd/mm/yyyy)...'
      : selectedDates.length <= 2
        ? selectedDates.map(formatYmdToDmy).join(', ')
        : `Đã chọn ${selectedDates.length} ngày (${formatYmdToDmy(selectedDates[0])}…)`;

  return (
    <div ref={containerRef} className="relative md:col-span-2">
      <button
        type="button"
        aria-label="Chọn nhiều ngày tùy chỉnh"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-11 w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 text-left text-sm transition ${
          selectedDates.length === 0 ? 'border-amber-300 text-slate-500' : 'border-brand-300 font-medium text-slate-800'
        }`}
      >
        <span className="truncate">{summaryText}</span>
        <Calendar className="h-4 w-4 shrink-0 text-brand-600" />
      </button>

      {open && (
        <div className="absolute left-0 top-12 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <button type="button" onClick={prevMonth} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" aria-label="Tháng trước">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-slate-800">
              Tháng {String(viewMonth + 1).padStart(2, '0')} / {viewYear}
            </span>
            <button type="button" disabled={atMaxMonth} onClick={nextMonth} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30" aria-label="Tháng sau">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <p className="mb-2 text-[11px] text-slate-500">
            Nhấn vào từng ngày muốn xuất (tối đa đến hôm nay, có thể chọn nhiều ngày không liên tiếp).
          </p>
          <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold text-slate-400">
            {WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} />;
              const isFuture = cell.ymd > todayYmd;
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  disabled={isFuture}
                  onClick={() => toggleDate(cell.ymd)}
                  className={`h-8 rounded-lg text-xs font-semibold transition ${
                    isFuture
                      ? 'cursor-not-allowed text-slate-300'
                      : selectedSet.has(cell.ymd)
                        ? 'bg-brand-600 text-white shadow-sm'
                        : cell.ymd === todayYmd
                          ? 'border border-brand-500 text-brand-700 hover:bg-brand-50'
                          : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t pt-2.5">
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={selectedDates.length === 0}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600 disabled:opacity-40"
            >
              <X className="h-3.5 w-3.5" /> Xóa tất cả
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-700"
            >
              Xong ({selectedDates.length} ngày)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
