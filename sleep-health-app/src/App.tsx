import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  HeartCrack,
  HelpCircle,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  SCORE_REFERENCE_TABLE,
  calculateSleepScore,
  computeDurationMinutes,
  formatDuration,
} from './lib/sleepScore';
import { ParsedSleepResult, recognizeSleepScreenshot } from './lib/sleepOcr';
import {
  MinuteStep,
  SleepRecord,
  computeStats,
  deleteRecord,
  getTodayDateString,
  loadMinuteStep,
  loadRecords,
  saveMinuteStep,
  upsertRecord,
} from './lib/storage';
import SoftTimePicker from './components/SoftTimePicker';

interface OcrDraft {
  date: string;
  bedtime: string;
  wakeTime: string;
  previewUrl?: string;
  ocrMeta?: ParsedSleepResult | null;
  ocrError?: string;
}

const QUICK_BEDTIMES = [
  '22:00',
  '22:30',
  '23:00',
  '23:30',
  '00:00',
  '00:30',
  '01:00',
  '01:30',
];

function shiftTimeByMinutes(timeStr: string, deltaMinutes: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '22:30';
  const total = (h * 60 + m + deltaMinutes + 24 * 60) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export default function App() {
  const [records, setRecords] = useState<SleepRecord[]>(() => loadRecords());

  // 首页直接手动打卡状态（优先），默认记住上次入睡时间
  const [todayStr, setTodayStr] = useState<string>(() => getTodayDateString());
  const [manualDate, setManualDate] = useState<string>(() => getTodayDateString());
  const [manualBedtime, setManualBedtime] = useState<string>(() => {
    const existing = loadRecords();
    return existing[0]?.bedtime ?? '22:30';
  });

  // 跨天或从手机后台切回前台时，自动把日期更新为今天
  useEffect(() => {
    const syncToday = () => {
      const latestToday = getTodayDateString();
      setTodayStr((prevToday) => {
        if (latestToday !== prevToday) {
          setManualDate((prevManual) => (prevManual === prevToday ? latestToday : prevManual));
          return latestToday;
        }
        return prevToday;
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncToday);
    const timer = window.setInterval(syncToday, 60_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncToday);
      window.clearInterval(timer);
    };
  }, []);

  // 图片导入状态（次要）
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [ocrDraft, setOcrDraft] = useState<OcrDraft | null>(null);

  const [showRules, setShowRules] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [minuteStep, setMinuteStep] = useState<MinuteStep>(() => loadMinuteStep());
  const [timePickerTarget, setTimePickerTarget] = useState<'manual' | 'ocrBed' | 'ocrWake' | null>(
    null,
  );
  const [floatingDelta, setFloatingDelta] = useState<{ key: number; delta: number } | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [undoRecord, setUndoRecord] = useState<SleepRecord | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const undoTimerRef = useRef<number | null>(null);
  const deleteConfirmTimerRef = useRef<number | null>(null);
  const modalPushedRef = useRef(false);

  const anyModalOpen = timePickerTarget !== null || ocrDraft !== null || showRules || showSettings;

  // 安卓物理返回键 / 浏览器返回时，优先关闭当前弹窗而不是直接退出 App
  useEffect(() => {
    if (anyModalOpen && !modalPushedRef.current) {
      window.history.pushState({ sleepModal: true }, '');
      modalPushedRef.current = true;
    } else if (!anyModalOpen && modalPushedRef.current) {
      modalPushedRef.current = false;
      if (window.history.state?.sleepModal) {
        window.history.back();
      }
    }
  }, [anyModalOpen]);

  useEffect(() => {
    const handlePopState = () => {
      if (timePickerTarget !== null) {
        setTimePickerTarget(null);
      } else if (ocrDraft !== null) {
        if (ocrDraft.previewUrl) URL.revokeObjectURL(ocrDraft.previewUrl);
        setOcrDraft(null);
      } else if (showRules) {
        setShowRules(false);
      } else if (showSettings) {
        setShowSettings(false);
      }
      modalPushedRef.current = false;
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [timePickerTarget, ocrDraft, showRules, showSettings]);

  const stats = useMemo(() => computeStats(records, todayStr), [records, todayStr]);
  const hasTodayRecord = useMemo(
    () => records.some((r) => r.date === todayStr),
    [records, todayStr],
  );

  const manualScore = useMemo(() => {
    try {
      return calculateSleepScore(manualBedtime);
    } catch {
      return null;
    }
  }, [manualBedtime]);

  const manualDateExists = useMemo(
    () => records.some((r) => r.date === manualDate),
    [records, manualDate],
  );

  const ocrScore = useMemo(() => {
    if (!ocrDraft?.bedtime) return null;
    try {
      return calculateSleepScore(ocrDraft.bedtime);
    } catch {
      return null;
    }
  }, [ocrDraft?.bedtime]);

  const ocrDateExists = useMemo(
    () => (ocrDraft ? records.some((r) => r.date === ocrDraft.date) : false),
    [ocrDraft, records],
  );

  const recent7 = useMemo(() => {
    return [...records].slice(0, 7).reverse();
  }, [records]);

  const handleChangeMinuteStep = (step: MinuteStep) => {
    setMinuteStep(step);
    saveMinuteStep(step);
  };

  const handleManualSave = () => {
    if (!manualScore) return;
    const newRecord: SleepRecord = {
      id: `${manualDate}-${Date.now()}`,
      date: manualDate,
      bedtime: manualScore.bedtime,
      delta: manualScore.delta,
      label: manualScore.label,
      source: 'manual',
      createdAt: Date.now(),
    };
    setRecords(upsertRecord(newRecord));
    setFloatingDelta({ key: Date.now(), delta: manualScore.delta });
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setIsScanning(true);
    setScanProgress(5);

    try {
      const parsed = await recognizeSleepScreenshot(file, (p) => {
        setScanProgress(Math.max(10, p));
      });

      if (parsed) {
        setOcrDraft({
          date: manualDate || getTodayDateString(),
          bedtime: parsed.bedtime,
          wakeTime: parsed.wakeTime ?? '',
          previewUrl,
          ocrMeta: parsed,
        });
      } else {
        setOcrDraft({
          date: manualDate || getTodayDateString(),
          bedtime: '23:00',
          wakeTime: '07:00',
          previewUrl,
          ocrMeta: null,
          ocrError: '未自动检测到睡眠时间，请对照截图手动微调',
        });
      }
    } catch {
      setOcrDraft({
        date: manualDate || getTodayDateString(),
        bedtime: '23:00',
        wakeTime: '07:00',
        previewUrl,
        ocrMeta: null,
        ocrError: '图片识别遇到问题，请手动选择入睡时间',
      });
    } finally {
      setIsScanning(false);
      setScanProgress(0);
    }
  };

  const closeOcrDraft = () => {
    if (ocrDraft?.previewUrl) {
      URL.revokeObjectURL(ocrDraft.previewUrl);
    }
    setOcrDraft(null);
  };

  const handleConfirmOcrDraft = () => {
    if (!ocrDraft || !ocrScore) return;
    const durationMinutes = computeDurationMinutes(ocrDraft.bedtime, ocrDraft.wakeTime || undefined);

    const newRecord: SleepRecord = {
      id: `${ocrDraft.date}-${Date.now()}`,
      date: ocrDraft.date,
      bedtime: ocrScore.bedtime,
      wakeTime: ocrDraft.wakeTime || undefined,
      durationMinutes,
      delta: ocrScore.delta,
      label: ocrScore.label,
      source: 'ocr',
      createdAt: Date.now(),
    };

    setRecords(upsertRecord(newRecord));
    setManualBedtime(ocrScore.bedtime);
    setFloatingDelta({ key: Date.now(), delta: ocrScore.delta });
    closeOcrDraft();
  };

  const handleRequestDelete = (record: SleepRecord) => {
    if (pendingDeleteId !== record.id) {
      setPendingDeleteId(record.id);
      if (deleteConfirmTimerRef.current) window.clearTimeout(deleteConfirmTimerRef.current);
      deleteConfirmTimerRef.current = window.setTimeout(() => {
        setPendingDeleteId((curr) => (curr === record.id ? null : curr));
      }, 3000);
      return;
    }

    setPendingDeleteId(null);
    setRecords(deleteRecord(record.id));
    setUndoRecord(record);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoRecord(null);
    }, 5000);
  };

  const handleUndoDelete = () => {
    if (!undoRecord) return;
    setRecords(upsertRecord(undoRecord));
    setUndoRecord(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  };

  const healthColorClass =
    stats.totalHealth > 0
      ? 'text-emerald-600'
      : stats.totalHealth < 0
        ? 'text-rose-500'
        : 'text-slate-800';

  const heroSurfaceClass =
    stats.totalHealth > 0
      ? 'from-emerald-50 via-white to-teal-50/70 border-emerald-200/80'
      : stats.totalHealth < 0
        ? 'from-rose-50 via-white to-orange-50/60 border-rose-200/80'
        : 'from-white via-white to-emerald-50/40 border-slate-200/80';

  return (
    <div className="min-h-screen bg-[#f4f7f6] text-slate-800 pb-16">
      <div className="mx-auto max-w-md px-4 pt-5">
        {/* Top Bar */}
        <header className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 shadow-sm shadow-emerald-200 flex items-center justify-center">
              <Sun className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">早睡健康值</h1>
              <p className="text-xs text-slate-500">早睡攒金币 · 熬夜扣血量</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="flex items-center gap-1 rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs active:scale-95 transition"
            >
              <HelpCircle className="h-3.5 w-3.5 text-emerald-500" />
              计分规则
            </button>
            <button
              type="button"
              aria-label="设置"
              onClick={() => setShowSettings(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-600 shadow-xs active:scale-95 transition"
            >
              <Settings className="h-4 w-4 text-slate-500" />
            </button>
          </div>
        </header>

        {/* Hero Health Balance Card */}
        <section
          className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br p-5 shadow-sm mb-4 ${heroSurfaceClass}`}
        >
          {floatingDelta && (
            <div
              key={floatingDelta.key}
              className={`animate-float-delta pointer-events-none absolute left-1/2 top-14 z-20 flex items-center gap-1.5 rounded-full px-4 py-1.5 text-lg font-extrabold shadow-lg ${
                floatingDelta.delta >= 0
                  ? 'bg-emerald-500 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {floatingDelta.delta >= 0 ? (
                <Coins className="h-5 w-5" />
              ) : (
                <HeartCrack className="h-5 w-5" />
              )}
              {floatingDelta.delta > 0 ? `+${floatingDelta.delta}` : floatingDelta.delta}
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span className="flex items-center gap-1.5 font-medium">
              {stats.totalHealth >= 0 ? (
                <Coins className="h-4 w-4 text-emerald-500" />
              ) : (
                <HeartCrack className="h-4 w-4 text-rose-500" />
              )}
              当前累计健康值
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                hasTodayRecord
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {hasTodayRecord ? '今日已打卡' : '今日待记录'}
            </span>
          </div>

          <div className={`text-5xl font-black tracking-tight tabular-nums mb-4 ${healthColorClass}`}>
            {stats.totalHealth > 0 ? `+${stats.totalHealth}` : stats.totalHealth}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/90 border border-slate-100 p-2.5 shadow-2xs">
              <div className="flex items-center gap-1 text-[11px] text-slate-500 mb-0.5">
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                早睡连胜
              </div>
              <div className="text-base font-extrabold text-slate-800 tabular-nums">
                {stats.earlyStreak} <span className="text-xs font-normal text-slate-400">天</span>
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 border border-slate-100 p-2.5 shadow-2xs">
              <div className="text-[11px] text-slate-500 mb-0.5">累计加分</div>
              <div className="text-base font-extrabold text-emerald-600 tabular-nums">
                {stats.totalGained > 0 ? `+${stats.totalGained}` : '0'}
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 border border-slate-100 p-2.5 shadow-2xs">
              <div className="text-[11px] text-slate-500 mb-0.5">累计扣血</div>
              <div className="text-base font-extrabold text-rose-500 tabular-nums">
                {stats.totalLost > 0 ? `-${stats.totalLost}` : '0'}
              </div>
            </div>
          </div>
        </section>

        {/* Primary Card: Fast Manual Sleep Entry */}
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-sm mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">快速记录入睡时间</h2>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                {manualDate === todayStr ? '昨晚' : '补录'}
              </span>
            </div>
            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="rounded-xl bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-500"
            />
          </div>

          {/* Interactive Time Stepper + Direct Time Picker */}
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 border border-slate-200/70 p-2.5 mb-3">
            <button
              type="button"
              onClick={() => setManualBedtime((t) => shiftTimeByMinutes(t, -10))}
              className="flex h-11 w-14 flex-col items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 shadow-2xs active:scale-95 transition"
            >
              <Minus className="h-3.5 w-3.5" />
              <span className="text-[10px] font-semibold">10分</span>
            </button>

            <button
              type="button"
              onClick={() => setTimePickerTarget('manual')}
              className="flex flex-col items-center flex-1 rounded-2xl py-1 hover:bg-white/70 active:scale-[0.98] transition-all duration-200"
            >
              <span className="text-3xl font-black tracking-tight text-slate-900 tabular-nums">
                {manualBedtime}
              </span>
              {manualScore && (
                <span
                  className={`mt-0.5 text-xs font-bold transition-colors duration-300 ${
                    manualScore.delta > 0
                      ? 'text-emerald-600'
                      : manualScore.delta < 0
                        ? 'text-rose-500'
                        : 'text-slate-500'
                  }`}
                >
                  {manualScore.label} ·{' '}
                  {manualScore.delta > 0
                    ? `+${manualScore.delta} 健康值`
                    : manualScore.delta < 0
                      ? `${manualScore.delta} 血量`
                      : '0 分'}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setManualBedtime((t) => shiftTimeByMinutes(t, 10))}
              className="flex h-11 w-14 flex-col items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 shadow-2xs active:scale-95 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="text-[10px] font-semibold">10分</span>
            </button>
          </div>

          {/* 1-Tap Preset Chips */}
          <div className="grid grid-cols-4 gap-1.5 mb-3.5">
            {QUICK_BEDTIMES.map((t) => {
              const s = calculateSleepScore(t);
              const selected = manualBedtime === t;
              const isLoss = s.delta < 0;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setManualBedtime(t)}
                  className={`rounded-xl py-2.5 px-1 text-center border transition active:scale-95 ${
                    selected
                      ? isLoss
                        ? 'bg-rose-500 border-rose-500 text-white shadow-sm'
                        : 'bg-emerald-500 border-emerald-500 text-white shadow-sm'
                      : 'bg-slate-50 border-slate-200/70 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-sm font-bold tabular-nums">{t}</div>
                </button>
              );
            })}
          </div>

          {manualDateExists && (
            <p className="mb-2.5 text-center text-[11px] text-amber-600">
              {manualDate} 已有记录，再次点击将更新当天数据
            </p>
          )}

          {/* Primary Save Button */}
          <button
            type="button"
            onClick={handleManualSave}
            className={`w-full rounded-2xl py-3.5 text-base font-bold text-white shadow-md active:scale-[0.98] transition mb-2.5 ${
              manualScore && manualScore.delta < 0
                ? 'bg-rose-500 shadow-rose-200'
                : 'bg-emerald-500 shadow-emerald-200'
            }`}
          >
            {manualScore
              ? `记录入睡 (${manualScore.delta > 0 ? `+${manualScore.delta}` : manualScore.delta})`
              : '确认记录'}
          </button>

          {/* Secondary Action: Screenshot OCR Import */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-slate-50 border border-slate-200 py-2.5 text-xs font-semibold text-slate-600 active:scale-[0.98] transition disabled:opacity-60"
          >
            {isScanning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                正在识别截图 {scanProgress}%
              </>
            ) : (
              <>
                <Camera className="h-4 w-4 text-emerald-500" />
                或导入睡眠截图自动识别
              </>
            )}
          </button>
        </section>

        {/* 7-Day Trend */}
        {recent7.length > 0 && (
          <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-sm mb-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                <TrendingUp className="h-4 w-4 text-emerald-500" />
                近期入睡结算
              </h2>
            </div>

            <div className="grid grid-cols-7 gap-1.5 items-end h-28 pt-2">
              {recent7.map((r) => {
                const maxAbs = 120;
                const heightPct = Math.max(14, Math.min(100, (Math.abs(r.delta) / maxAbs) * 100));
                const isGain = r.delta >= 0;
                return (
                  <div key={r.id} className="flex flex-col items-center justify-end h-full gap-1">
                    <span
                      className={`text-[10px] font-bold tabular-nums ${
                        r.delta > 0
                          ? 'text-emerald-600'
                          : r.delta < 0
                            ? 'text-rose-500'
                            : 'text-slate-400'
                      }`}
                    >
                      {r.delta > 0 ? `+${r.delta}` : r.delta}
                    </span>
                    <div className="w-full flex items-end justify-center h-16">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-5 rounded-t-lg transition-all ${
                          r.delta === 0
                            ? 'bg-slate-300'
                            : isGain
                              ? 'bg-gradient-to-t from-emerald-500 to-emerald-400'
                              : 'bg-gradient-to-t from-rose-500 to-rose-400'
                        }`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {r.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* History List */}
        <section>
          <div className="flex items-center justify-between mb-2.5 px-1">
            <h2 className="text-sm font-bold text-slate-800">历史记录</h2>
            <span className="text-xs text-slate-400">共 {records.length} 天</span>
          </div>

          {records.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-7 text-center">
              <Sun className="mx-auto h-9 w-9 text-emerald-300 mb-2" />
              <p className="text-sm font-semibold text-slate-600 mb-1">还没有睡眠记录</p>
              <p className="text-xs text-slate-400">
                在上方点选昨晚入睡时间，立刻攒下第一笔绿色健康值
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {records.map((r) => {
                const isGain = r.delta > 0;
                const isLoss = r.delta < 0;
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-2xl bg-white border border-slate-200/70 px-4 py-3 shadow-2xs"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                          isGain
                            ? 'bg-emerald-50 text-emerald-600'
                            : isLoss
                              ? 'bg-rose-50 text-rose-500'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {isGain ? (
                          <Coins className="h-5 w-5" />
                        ) : isLoss ? (
                          <HeartCrack className="h-5 w-5" />
                        ) : (
                          <Clock className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 tabular-nums">
                            {r.bedtime} 入睡
                          </span>
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            {r.label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                          {r.date}
                          {r.wakeTime ? ` · 起床 ${r.wakeTime}` : ''}
                          {r.durationMinutes ? ` (${formatDuration(r.durationMinutes)})` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-lg font-extrabold tabular-nums ${
                          isGain
                            ? 'text-emerald-600'
                            : isLoss
                              ? 'text-rose-500'
                              : 'text-slate-400'
                        }`}
                      >
                        {r.delta > 0 ? `+${r.delta}` : r.delta}
                      </span>
                      <button
                        type="button"
                        aria-label="删除记录"
                        onClick={() => handleRequestDelete(r)}
                        className={`rounded-xl transition-all duration-200 ${
                          pendingDeleteId === r.id
                            ? 'bg-rose-500 px-2.5 py-1 text-xs font-bold text-white shadow-xs'
                            : 'p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500'
                        }`}
                      >
                        {pendingDeleteId === r.id ? '确认删除' : <Trash2 className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Modal after OCR */}
      {ocrDraft && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/35 backdrop-blur-xs p-3">
          <div className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">确认截图识别结果</h3>
              <button
                type="button"
                onClick={closeOcrDraft}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {ocrDraft.previewUrl && (
              <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 max-h-44 flex items-center justify-center">
                <img
                  src={ocrDraft.previewUrl}
                  alt="睡眠截图预览"
                  className="max-h-44 w-auto object-contain"
                />
              </div>
            )}

            {ocrDraft.ocrError ? (
              <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
                {ocrDraft.ocrError}
              </div>
            ) : (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                已自动识别入睡时间（如有偏差可直接修改）
              </div>
            )}

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">日期</label>
                <input
                  type="date"
                  value={ocrDraft.date}
                  onChange={(e) => setOcrDraft({ ...ocrDraft, date: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500"
                />
                {ocrDateExists && (
                  <p className="mt-1 text-[11px] text-amber-600">
                    该日期已有记录，确认后将覆盖原记录
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">入睡时间（计分依据）</label>
                  <button
                    type="button"
                    onClick={() => setTimePickerTarget('ocrBed')}
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-left text-base font-bold text-slate-900 tabular-nums active:scale-[0.98] transition"
                  >
                    {ocrDraft.bedtime}
                  </button>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">起床时间（选填）</label>
                  <button
                    type="button"
                    onClick={() => setTimePickerTarget('ocrWake')}
                    className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-left text-base text-slate-700 tabular-nums active:scale-[0.98] transition"
                  >
                    {ocrDraft.wakeTime || '点击选择'}
                  </button>
                </div>
              </div>
            </div>

            {ocrScore && (
              <div
                className={`mb-5 rounded-2xl border p-4 flex items-center justify-between ${
                  ocrScore.delta > 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : ocrScore.delta < 0
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-700">
                    本次结算 · {ocrScore.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {ocrScore.delta > 0
                      ? '获得绿色金币健康值'
                      : ocrScore.delta < 0
                        ? '扣除红色血量值'
                        : '不加不减'}
                  </div>
                </div>
                <div
                  className={`text-3xl font-black tabular-nums ${
                    ocrScore.delta > 0
                      ? 'text-emerald-600'
                      : ocrScore.delta < 0
                        ? 'text-rose-500'
                        : 'text-slate-500'
                  }`}
                >
                  {ocrScore.delta > 0 ? `+${ocrScore.delta}` : ocrScore.delta}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleConfirmOcrDraft}
              className={`w-full rounded-2xl py-3.5 text-base font-bold text-white shadow-md transition active:scale-[0.98] ${
                ocrScore && ocrScore.delta < 0
                  ? 'bg-rose-500 shadow-rose-200'
                  : 'bg-emerald-500 shadow-emerald-200'
              }`}
            >
              确认入账
            </button>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRules && (
        <div
          onClick={() => setShowRules(false)}
          className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/35 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900">计分规则（合并结算）</h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              以 <strong className="text-slate-800">00:00</strong> 为基准，每 10 分钟变动 10 分。
              22:00 及之前入睡封顶 <span className="text-emerald-600 font-semibold">+120</span>；
              超过 00:00 每晚 10 分钟扣 <span className="text-rose-500 font-semibold">-10</span>，
              所有加减合并累计到总健康值。
            </p>

            <div className="overflow-hidden rounded-2xl border border-slate-200 mb-4">
              {SCORE_REFERENCE_TABLE.map((row, idx) => (
                <div
                  key={row.time}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    idx !== 0 ? 'border-t border-slate-100' : ''
                  }`}
                >
                  <span className="text-slate-700 tabular-nums">{row.time}</span>
                  <span
                    className={`font-bold tabular-nums ${
                      row.delta > 0
                        ? 'text-emerald-600'
                        : row.delta < 0
                          ? 'text-rose-500'
                          : 'text-slate-400'
                    }`}
                  >
                    {row.delta > 0 ? `+${row.delta}` : row.delta}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="w-full rounded-2xl bg-slate-100 py-3 text-sm font-semibold text-slate-700 active:scale-[0.98] transition"
            >
              知道了
            </button>
          </div>
        </div>
      )}
      {/* Settings Modal */}
      {showSettings && (
        <div
          onClick={() => setShowSettings(false)}
          className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/35 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">偏好设置</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5 mb-4">
              <div className="text-sm font-semibold text-slate-800 mb-2.5">时间滚轮刻度</div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => handleChangeMinuteStep(1)}
                  className={`rounded-lg py-2.5 text-xs font-bold transition-all duration-200 ${
                    minuteStep === 1
                      ? 'bg-emerald-500 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  1 分钟 / 格（精细）
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeMinuteStep(10)}
                  className={`rounded-lg py-2.5 text-xs font-bold transition-all duration-200 ${
                    minuteStep === 10
                      ? 'bg-emerald-500 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  10 分钟 / 格（快捷）
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="w-full rounded-2xl bg-slate-100 py-3 text-sm font-semibold text-slate-700 active:scale-[0.98] transition"
            >
              完成
            </button>
          </div>
        </div>
      )}

      {/* Undo Delete Toast */}
      {undoRecord && (
        <div className="animate-sheet-up fixed inset-x-0 bottom-5 z-40 mx-auto flex max-w-md items-center justify-between px-4">
          <div className="flex w-full items-center justify-between rounded-2xl bg-slate-900/95 px-4 py-3 text-sm text-white shadow-xl">
            <span className="text-xs text-slate-200">
              已删除 {undoRecord.date}（{undoRecord.bedtime}）记录
            </span>
            <button
              type="button"
              onClick={handleUndoDelete}
              className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white active:scale-95 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              撤销
            </button>
          </div>
        </div>
      )}

      {/* Soft Custom Time Picker */}
      <SoftTimePicker
        open={timePickerTarget !== null}
        value={
          timePickerTarget === 'ocrBed'
            ? ocrDraft?.bedtime || '23:00'
            : timePickerTarget === 'ocrWake'
              ? ocrDraft?.wakeTime || '07:00'
              : manualBedtime
        }
        title={timePickerTarget === 'ocrWake' ? '选择起床时间' : '选择入睡时间'}
        showScorePreview={timePickerTarget !== 'ocrWake'}
        minuteStep={minuteStep}
        onConfirm={(val) => {
          if (timePickerTarget === 'manual') {
            setManualBedtime(val);
          } else if (timePickerTarget === 'ocrBed' && ocrDraft) {
            setOcrDraft({ ...ocrDraft, bedtime: val });
          } else if (timePickerTarget === 'ocrWake' && ocrDraft) {
            setOcrDraft({ ...ocrDraft, wakeTime: val });
          }
        }}
        onClose={() => setTimePickerTarget(null)}
      />
    </div>
  );
}
