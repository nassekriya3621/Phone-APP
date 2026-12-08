import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  HeartCrack,
  HelpCircle,
  Loader2,
  Moon,
  PenLine,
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
  SleepRecord,
  computeStats,
  deleteRecord,
  getTodayDateString,
  loadRecords,
  upsertRecord,
} from './lib/storage';

interface DraftEntry {
  date: string;
  bedtime: string;
  wakeTime: string;
  source: 'ocr' | 'manual';
  previewUrl?: string;
  ocrMeta?: ParsedSleepResult | null;
  ocrError?: string;
}

export default function App() {
  const [records, setRecords] = useState<SleepRecord[]>(() => loadRecords());
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [draft, setDraft] = useState<DraftEntry | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [floatingDelta, setFloatingDelta] = useState<{ key: number; delta: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => computeStats(records), [records]);
  const todayStr = getTodayDateString();
  const hasTodayRecord = useMemo(
    () => records.some((r) => r.date === todayStr),
    [records, todayStr],
  );

  const draftScore = useMemo(() => {
    if (!draft?.bedtime) return null;
    try {
      return calculateSleepScore(draft.bedtime);
    } catch {
      return null;
    }
  }, [draft?.bedtime]);

  const draftDateExists = useMemo(
    () => (draft ? records.some((r) => r.date === draft.date) : false),
    [draft, records],
  );

  const recent7 = useMemo(() => {
    return [...records].slice(0, 7).reverse();
  }, [records]);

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
        setDraft({
          date: getTodayDateString(),
          bedtime: parsed.bedtime,
          wakeTime: parsed.wakeTime ?? '',
          source: 'ocr',
          previewUrl,
          ocrMeta: parsed,
        });
      } else {
        setDraft({
          date: getTodayDateString(),
          bedtime: '23:00',
          wakeTime: '07:00',
          source: 'ocr',
          previewUrl,
          ocrMeta: null,
          ocrError: '未自动检测到睡眠时间，请对照截图手动选择入睡时间',
        });
      }
    } catch {
      setDraft({
        date: getTodayDateString(),
        bedtime: '23:00',
        wakeTime: '07:00',
        source: 'ocr',
        previewUrl,
        ocrMeta: null,
        ocrError: '图片识别遇到问题，请手动输入入睡时间',
      });
    } finally {
      setIsScanning(false);
      setScanProgress(0);
    }
  };

  const openManualEntry = () => {
    setDraft({
      date: getTodayDateString(),
      bedtime: '22:30',
      wakeTime: '07:00',
      source: 'manual',
    });
  };

  const closeDraft = () => {
    if (draft?.previewUrl) {
      URL.revokeObjectURL(draft.previewUrl);
    }
    setDraft(null);
  };

  const handleConfirmDraft = () => {
    if (!draft || !draftScore) return;
    const durationMinutes = computeDurationMinutes(draft.bedtime, draft.wakeTime || undefined);

    const newRecord: SleepRecord = {
      id: `${draft.date}-${Date.now()}`,
      date: draft.date,
      bedtime: draftScore.bedtime,
      wakeTime: draft.wakeTime || undefined,
      durationMinutes,
      delta: draftScore.delta,
      label: draftScore.label,
      source: draft.source,
      createdAt: Date.now(),
    };

    const updated = upsertRecord(newRecord);
    setRecords(updated);
    setFloatingDelta({ key: Date.now(), delta: draftScore.delta });
    closeDraft();
  };

  const handleDelete = (id: string) => {
    setRecords(deleteRecord(id));
  };

  const healthColorClass =
    stats.totalHealth > 0
      ? 'text-emerald-400'
      : stats.totalHealth < 0
        ? 'text-rose-400'
        : 'text-slate-200';

  const heroGlowClass =
    stats.totalHealth > 0
      ? 'from-emerald-950/80 via-slate-900 to-slate-900 border-emerald-500/30'
      : stats.totalHealth < 0
        ? 'from-rose-950/80 via-slate-900 to-slate-900 border-rose-500/30'
        : 'from-slate-800/80 via-slate-900 to-slate-900 border-slate-700/60';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24">
      <div className="mx-auto max-w-md px-4 pt-5">
        {/* Top Bar */}
        <header className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Moon className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">早睡健康值</h1>
              <p className="text-xs text-slate-400">早睡攒金币 · 熬夜扣血量</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="flex items-center gap-1 rounded-full bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs text-slate-300 active:scale-95 transition"
          >
            <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
            计分规则
          </button>
        </header>

        {/* Hero Health Balance Card */}
        <section
          className={`relative overflow-hidden rounded-3xl border bg-gradient-to-br p-6 shadow-xl mb-5 ${heroGlowClass}`}
        >
          {floatingDelta && (
            <div
              key={floatingDelta.key}
              className={`animate-float-delta pointer-events-none absolute left-1/2 top-16 z-20 flex items-center gap-1.5 rounded-full px-4 py-1.5 text-lg font-extrabold shadow-lg ${
                floatingDelta.delta >= 0
                  ? 'bg-emerald-500 text-slate-950'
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

          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="flex items-center gap-1.5">
              {stats.totalHealth >= 0 ? (
                <Coins className="h-4 w-4 text-emerald-400" />
              ) : (
                <HeartCrack className="h-4 w-4 text-rose-400" />
              )}
              当前累计健康值
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                hasTodayRecord
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
              }`}
            >
              {hasTodayRecord ? '今日已打卡' : '今日待导入'}
            </span>
          </div>

          <div className={`text-5xl font-black tracking-tight tabular-nums mb-5 ${healthColorClass}`}>
            {stats.totalHealth > 0 ? `+${stats.totalHealth}` : stats.totalHealth}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-400 mb-1">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                早睡连胜
              </div>
              <div className="text-lg font-bold text-white tabular-nums">
                {stats.earlyStreak} <span className="text-xs font-normal text-slate-400">天</span>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3">
              <div className="text-[11px] text-slate-400 mb-1">累计加分</div>
              <div className="text-lg font-bold text-emerald-400 tabular-nums">
                +{stats.totalGained}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3">
              <div className="text-[11px] text-slate-400 mb-1">累计扣血</div>
              <div className="text-lg font-bold text-rose-400 tabular-nums">
                -{stats.totalLost}
              </div>
            </div>
          </div>
        </section>

        {/* Action Buttons */}
        <section className="grid grid-cols-3 gap-3 mb-6">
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
            className="col-span-2 flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 px-4 py-4 text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/20 active:scale-[0.98] transition disabled:opacity-60"
          >
            {isScanning ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                识别中 {scanProgress}%
              </>
            ) : (
              <>
                <Camera className="h-5 w-5" />
                导入睡眠截图
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isScanning}
            onClick={openManualEntry}
            className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-slate-900 border border-slate-800 px-3 py-3 text-xs font-medium text-slate-200 active:scale-[0.98] transition"
          >
            <PenLine className="h-4 w-4 text-slate-300" />
            手动记录
          </button>
        </section>

        {/* 7-Day Trend */}
        {recent7.length > 0 && (
          <section className="rounded-3xl bg-slate-900/90 border border-slate-800/80 p-4 mb-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
                近期入睡结算
              </h2>
              <span className="text-[11px] text-slate-500">绿增红扣</span>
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
                          ? 'text-emerald-400'
                          : r.delta < 0
                            ? 'text-rose-400'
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
                            ? 'bg-slate-600'
                            : isGain
                              ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                              : 'bg-gradient-to-t from-rose-600 to-rose-400'
                        }`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 tabular-nums">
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
          <div className="flex items-center justify-between mb-3 px-1">
            <h2 className="text-sm font-semibold text-slate-200">历史记录</h2>
            <span className="text-xs text-slate-500">共 {records.length} 天</span>
          </div>

          {records.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
              <Moon className="mx-auto h-10 w-10 text-slate-700 mb-3" />
              <p className="text-sm font-medium text-slate-300 mb-1">还没有睡眠记录</p>
              <p className="text-xs text-slate-500">
                点击上方“导入睡眠截图”，自动识别入睡时间并结算健康值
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
                    className="flex items-center justify-between rounded-2xl bg-slate-900/90 border border-slate-800/80 px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                          isGain
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : isLoss
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-slate-800 text-slate-400'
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
                          <span className="text-sm font-bold text-white tabular-nums">
                            {r.bedtime} 入睡
                          </span>
                          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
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

                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-lg font-extrabold tabular-nums ${
                          isGain
                            ? 'text-emerald-400'
                            : isLoss
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {r.delta > 0 ? `+${r.delta}` : r.delta}
                      </span>
                      <button
                        type="button"
                        aria-label="删除记录"
                        onClick={() => handleDelete(r.id)}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-800 hover:text-rose-400 transition"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Modal after OCR / Manual */}
      {draft && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">
                {draft.source === 'ocr' ? '确认识别结果' : '手动记录睡眠'}
              </h3>
              <button
                type="button"
                onClick={closeDraft}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {draft.previewUrl && (
              <div className="mb-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 max-h-44 flex items-center justify-center">
                <img
                  src={draft.previewUrl}
                  alt="睡眠截图预览"
                  className="max-h-44 w-auto object-contain"
                />
              </div>
            )}

            {draft.ocrError ? (
              <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-300">
                {draft.ocrError}
              </div>
            ) : (
              draft.source === 'ocr' && (
                <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  已自动识别入睡时间（如有偏差可直接修改）
                </div>
              )
            )}

            <div className="space-y-3 mb-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">日期</label>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
                {draftDateExists && (
                  <p className="mt-1 text-[11px] text-amber-400">
                    该日期已有记录，确认后将覆盖原记录（避免同一天重复加分）
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">入睡时间（计分依据）</label>
                  <input
                    type="time"
                    value={draft.bedtime}
                    onChange={(e) => setDraft({ ...draft, bedtime: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-base font-bold text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">起床时间（选填）</label>
                  <input
                    type="time"
                    value={draft.wakeTime}
                    onChange={(e) => setDraft({ ...draft, wakeTime: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-base text-slate-200 outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            {draftScore && (
              <div
                className={`mb-5 rounded-2xl border p-4 flex items-center justify-between ${
                  draftScore.delta > 0
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : draftScore.delta < 0
                      ? 'bg-rose-500/10 border-rose-500/30'
                      : 'bg-slate-800/70 border-slate-700'
                }`}
              >
                <div>
                  <div className="text-xs text-slate-300">本次结算 · {draftScore.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {draftScore.delta > 0
                      ? '获得绿色金币健康值'
                      : draftScore.delta < 0
                        ? '扣除红色血量值'
                        : '不加不减'}
                  </div>
                </div>
                <div
                  className={`text-3xl font-black tabular-nums ${
                    draftScore.delta > 0
                      ? 'text-emerald-400'
                      : draftScore.delta < 0
                        ? 'text-rose-400'
                        : 'text-slate-300'
                  }`}
                >
                  {draftScore.delta > 0 ? `+${draftScore.delta}` : draftScore.delta}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleConfirmDraft}
              className={`w-full rounded-2xl py-3.5 text-base font-bold transition active:scale-[0.98] ${
                draftScore && draftScore.delta < 0
                  ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                  : 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
              }`}
            >
              确认入账
            </button>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRules && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-white">计分规则（合并结算）</h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              以 <strong className="text-slate-200">00:00</strong> 为基准，每 10 分钟变动 10 分。
              22:00 及之前入睡封顶 <span className="text-emerald-400 font-semibold">+120</span>；
              超过 00:00 每晚 10 分钟扣 <span className="text-rose-400 font-semibold">-10</span>，
              所有加减合并累计到总健康值。
            </p>

            <div className="overflow-hidden rounded-2xl border border-slate-800 mb-4">
              {SCORE_REFERENCE_TABLE.map((row, idx) => (
                <div
                  key={row.time}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    idx !== 0 ? 'border-t border-slate-800/80' : ''
                  }`}
                >
                  <span className="text-slate-300 tabular-nums">{row.time}</span>
                  <span
                    className={`font-bold tabular-nums ${
                      row.delta > 0
                        ? 'text-emerald-400'
                        : row.delta < 0
                          ? 'text-rose-400'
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
              className="w-full rounded-2xl bg-slate-800 py-3 text-sm font-semibold text-white"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
