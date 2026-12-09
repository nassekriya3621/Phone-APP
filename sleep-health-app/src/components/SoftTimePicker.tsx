import { useEffect, useRef, useState } from 'react';
import { calculateSleepScore } from '../lib/sleepScore';

interface SoftTimePickerProps {
  open: boolean;
  value: string; // HH:MM
  title?: string;
  showScorePreview?: boolean;
  minuteStep?: 1 | 10;
  onConfirm: (value: string) => void;
  onClose: () => void;
}

// 入睡时间跨午夜连续排列：12, 13, ..., 22, 23, 00, 01, 02, ..., 11
const BEDTIME_HOURS = [
  ...Array.from({ length: 12 }, (_, i) => i + 12),
  ...Array.from({ length: 12 }, (_, i) => i),
];
const STANDARD_HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES_1 = Array.from({ length: 60 }, (_, i) => i);
const MINUTES_10 = [0, 10, 20, 30, 40, 50];
const ITEM_HEIGHT = 44;

interface WheelColumnProps {
  items: number[];
  selected: number;
  suffix: string;
  onSelect: (val: number) => void;
}

function WheelColumn({ items, selected, suffix, onSelect }: WheelColumnProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  const selectedIndex = Math.max(0, items.indexOf(selected));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isProgrammaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'smooth' });
      window.setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 260);
    }
  }, [selectedIndex]);

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    const el = containerRef.current;
    if (!el) return;
    if (scrollTimerRef.current) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const idx = Math.round(el.scrollTop / ITEM_HEIGHT);
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      if (items[clamped] !== selected) {
        onSelect(items[clamped]);
      }
      el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="relative h-[220px] flex-1 overflow-hidden">
      {/* Top & bottom soft fade masks */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-20 bg-gradient-to-b from-white via-white/85 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-white via-white/85 to-transparent" />

      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="no-scrollbar h-full overflow-y-auto snap-y snap-mandatory"
        style={{ paddingTop: ITEM_HEIGHT * 2, paddingBottom: ITEM_HEIGHT * 2 }}
      >
        {items.map((item, idx) => {
          const isSelected = idx === selectedIndex;
          const dist = Math.abs(idx - selectedIndex);
          return (
            <button
              key={item}
              type="button"
              onClick={() => onSelect(item)}
              style={{ height: ITEM_HEIGHT }}
              className={`flex w-full items-center justify-center snap-center transition-all duration-200 tabular-nums ${
                isSelected
                  ? 'text-2xl font-extrabold text-slate-900 scale-105'
                  : dist === 1
                    ? 'text-base font-medium text-slate-400'
                    : 'text-sm text-slate-300'
              }`}
            >
              {String(item).padStart(2, '0')}
              <span className={`ml-1 text-xs font-medium ${isSelected ? 'text-slate-500' : 'text-slate-300'}`}>
                {suffix}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SoftTimePicker({
  open,
  value,
  title = '选择入睡时间',
  showScorePreview = true,
  minuteStep = 1,
  onConfirm,
  onClose,
}: SoftTimePickerProps) {
  const [hour, setHour] = useState(22);
  const [minute, setMinute] = useState(30);

  useEffect(() => {
    if (!open) return;
    const [h, m] = value.split(':').map(Number);
    setHour(Number.isNaN(h) ? 22 : Math.max(0, Math.min(23, h)));
    const safeMin = Number.isNaN(m) ? 30 : Math.max(0, Math.min(59, m));
    if (minuteStep === 10) {
      const snapped = Math.min(50, Math.round(safeMin / 10) * 10);
      setMinute(snapped);
    } else {
      setMinute(safeMin);
    }
  }, [open, value, minuteStep]);

  if (!open) return null;

  const hourOptions = showScorePreview ? BEDTIME_HOURS : STANDARD_HOURS;
  const minuteOptions = minuteStep === 10 ? MINUTES_10 : MINUTES_1;
  const formatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const previewScore = showScorePreview ? calculateSleepScore(formatted) : null;
  const isLoss = previewScore ? previewScore.delta < 0 : false;

  return (
    <div
      onClick={onClose}
      className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/30 backdrop-blur-xs p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 px-5 pt-3 pb-5 shadow-2xl shadow-slate-900/10"
      >
        {/* Soft handle */}
        <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-slate-200" />

        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          {previewScore && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold transition-colors duration-300 ${
                previewScore.delta > 0
                  ? 'bg-emerald-50 text-emerald-600'
                  : previewScore.delta < 0
                    ? 'bg-rose-50 text-rose-500'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {previewScore.label} ·{' '}
              {previewScore.delta > 0 ? `+${previewScore.delta}` : previewScore.delta}
            </span>
          )}
        </div>

        {/* Soft Wheel Area */}
        <div className="relative flex items-center justify-center my-2">
          {/* Center soft capsule highlight */}
          <div
            className={`pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 h-[44px] rounded-2xl border transition-colors duration-300 ${
              isLoss
                ? 'bg-rose-50/80 border-rose-200/70'
                : 'bg-emerald-50/75 border-emerald-200/60'
            }`}
          />

          <WheelColumn items={hourOptions} selected={hour} suffix="时" onSelect={setHour} />
          <span className="z-10 pb-0.5 text-xl font-bold text-slate-300">:</span>
          <WheelColumn items={minuteOptions} selected={minute} suffix="分" onSelect={setMinute} />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-slate-100 py-3 text-sm font-semibold text-slate-600 active:scale-[0.98] transition"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(formatted);
              onClose();
            }}
            className={`col-span-2 rounded-2xl py-3 text-sm font-bold text-white shadow-sm active:scale-[0.98] transition-all duration-300 ${
              isLoss ? 'bg-rose-500 shadow-rose-200' : 'bg-emerald-500 shadow-emerald-200'
            }`}
          >
            确定 ({formatted})
          </button>
        </div>
      </div>
    </div>
  );
}
