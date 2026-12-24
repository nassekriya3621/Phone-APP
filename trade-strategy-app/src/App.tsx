import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  DEFAULT_OTHER_RULE,
  DailyPlan,
  SavedStock,
  StrategyItem,
  StrategySettings,
  TradeAction,
  addOrFindStock,
  getPlanForDate,
  loadAllPlans,
  loadSavedStocks,
  loadSettings,
  removeSavedStock,
  saveAllPlans,
  saveSettings,
} from './lib/storage';
import {
  formatDateHeader,
  getPageStatusTag,
  getTargetStrategyDate,
  stepStrategyDate,
} from './lib/tradingDate';

const ACTION_META: Record<
  TradeAction,
  { label: string; pillClass: string; activeBtnClass: string }
> = {
  buy: {
    label: '买入',
    pillClass: 'bg-rose-50 text-rose-600 border-rose-200/80',
    activeBtnClass: 'bg-rose-500 text-white border-rose-500 shadow-xs',
  },
  sell: {
    label: '卖出',
    pillClass: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    activeBtnClass: 'bg-emerald-500 text-white border-emerald-500 shadow-xs',
  },
  watch: {
    label: '观察',
    pillClass: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
    activeBtnClass: 'bg-indigo-500 text-white border-indigo-500 shadow-xs',
  },
};

interface StrategyEditorState {
  mode: 'add' | 'edit';
  editItemId?: string;
  stockName: string;
  stockCode: string;
  action: TradeAction;
  content: string;
  showNewStockInput: boolean;
}

export default function App() {
  const [settings, setSettings] = useState<StrategySettings>(() => loadSettings());
  const [now, setNow] = useState<Date>(() => new Date());
  const [targetDate, setTargetDate] = useState<string>(() =>
    getTargetStrategyDate(new Date(), loadSettings().skipWeekends),
  );
  const [activeDate, setActiveDate] = useState<string>(() =>
    getTargetStrategyDate(new Date(), loadSettings().skipWeekends),
  );

  const [savedStocks, setSavedStocks] = useState<SavedStock[]>(() => loadSavedStocks());
  const [plans, setPlans] = useState<Record<string, DailyPlan>>(() => loadAllPlans());

  const [editor, setEditor] = useState<StrategyEditorState | null>(null);
  const [showStockManager, setShowStockManager] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [newStockName, setNewStockName] = useState('');
  const [newStockCode, setNewStockCode] = useState('');

  const touchStartX = useRef<number | null>(null);
  const modalPushedRef = useRef(false);

  // 监听手机时间：跨过每日 15:30（A股收盘）自动翻页到次日策略
  useEffect(() => {
    const syncClock = () => {
      const currentNow = new Date();
      setNow(currentNow);
      const nextTarget = getTargetStrategyDate(currentNow, settings.skipWeekends);
      setTargetDate((prevTarget) => {
        if (nextTarget !== prevTarget) {
          setActiveDate((prevActive) => (prevActive === prevTarget ? nextTarget : prevActive));
          return nextTarget;
        }
        return prevTarget;
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };

    syncClock();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncClock);
    const timer = window.setInterval(syncClock, 30_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncClock);
      window.clearInterval(timer);
    };
  }, [settings.skipWeekends]);

  // 安卓物理返回键优先关闭当前弹窗
  const anyModalOpen = editor !== null || showStockManager || showSettings;

  useEffect(() => {
    if (anyModalOpen && !modalPushedRef.current) {
      window.history.pushState({ tradeModal: true }, '');
      modalPushedRef.current = true;
    } else if (!anyModalOpen && modalPushedRef.current) {
      modalPushedRef.current = false;
      if (window.history.state?.tradeModal) {
        window.history.back();
      }
    }
  }, [anyModalOpen]);

  useEffect(() => {
    const handlePopState = () => {
      if (editor !== null) {
        setEditor(null);
      } else if (showStockManager) {
        setShowStockManager(false);
      } else if (showSettings) {
        setShowSettings(false);
      }
      modalPushedRef.current = false;
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [editor, showStockManager, showSettings]);

  const currentPlan = useMemo(() => getPlanForDate(plans, activeDate), [plans, activeDate]);
  const headerInfo = useMemo(() => formatDateHeader(activeDate), [activeDate]);
  const statusTag = useMemo(
    () => getPageStatusTag(activeDate, targetDate, now),
    [activeDate, targetDate, now],
  );

  const updateCurrentPlan = (updater: (plan: DailyPlan) => DailyPlan) => {
    setPlans((prev) => {
      const base = getPlanForDate(prev, activeDate);
      const updated = updater(base);
      const next = { ...prev, [activeDate]: updated };
      saveAllPlans(next);
      return next;
    });
  };

  const handleFlipPage = (direction: -1 | 1) => {
    setActiveDate((prev) => stepStrategyDate(prev, direction, settings.skipWeekends));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const dx = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 65) {
      handleFlipPage(dx < 0 ? 1 : -1);
    }
  };

  const openAddEditor = () => {
    setEditor({
      mode: 'add',
      stockName: '',
      stockCode: '',
      action: 'buy',
      content: '',
      showNewStockInput: savedStocks.length === 0,
    });
  };

  const openEditEditor = (item: StrategyItem) => {
    setEditor({
      mode: 'edit',
      editItemId: item.id,
      stockName: item.stockName,
      stockCode: item.stockCode ?? '',
      action: item.action,
      content: item.content,
      showNewStockInput: false,
    });
  };

  const handleSaveStrategy = () => {
    if (!editor) return;
    const cleanName = editor.stockName.trim();
    const cleanContent = editor.content.trim();
    if (!cleanName || !cleanContent) return;

    // 自动把新股票存入标的库，下次直接点选
    const { stock, all } = addOrFindStock(cleanName, editor.stockCode);
    setSavedStocks(all);

    updateCurrentPlan((plan) => {
      if (editor.mode === 'edit' && editor.editItemId) {
        return {
          ...plan,
          items: plan.items.map((item) =>
            item.id === editor.editItemId
              ? {
                  ...item,
                  stockId: stock.id,
                  stockName: stock.name,
                  stockCode: stock.code,
                  action: editor.action,
                  content: cleanContent,
                  updatedAt: Date.now(),
                }
              : item,
          ),
        };
      }

      const created: StrategyItem = {
        id: `str-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        stockId: stock.id,
        stockName: stock.name,
        stockCode: stock.code,
        action: editor.action,
        content: cleanContent,
        done: false,
        updatedAt: Date.now(),
      };
      return {
        ...plan,
        items: [...plan.items, created],
      };
    });

    setEditor(null);
  };

  const handleDeleteStrategy = (id: string) => {
    updateCurrentPlan((plan) => ({
      ...plan,
      items: plan.items.filter((item) => item.id !== id),
    }));
    if (editor?.editItemId === id) {
      setEditor(null);
    }
  };

  const handleToggleDone = (id: string) => {
    updateCurrentPlan((plan) => ({
      ...plan,
      items: plan.items.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item,
      ),
    }));
  };

  const handleOtherRuleChange = (value: string) => {
    updateCurrentPlan((plan) => ({
      ...plan,
      otherStocksRule: value,
    }));
  };

  const handleAddStockInManager = () => {
    const cleanName = newStockName.trim();
    if (!cleanName) return;
    const { all } = addOrFindStock(cleanName, newStockCode);
    setSavedStocks(all);
    setNewStockName('');
    setNewStockCode('');
  };

  const handleRemoveStockInManager = (id: string) => {
    setSavedStocks(removeSavedStock(id));
  };

  const handleToggleSkipWeekends = (skipWeekends: boolean) => {
    const next = { ...settings, skipWeekends };
    setSettings(next);
    saveSettings(next);
    const recalculated = getTargetStrategyDate(new Date(), skipWeekends);
    setTargetDate(recalculated);
    setActiveDate(recalculated);
  };

  const canSaveEditor = Boolean(editor?.stockName.trim() && editor?.content.trim());

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="min-h-screen bg-[#f5f7fb] text-slate-800 pb-24"
    >
      <div className="mx-auto max-w-md px-4 pt-5">
        {/* Top Bar */}
        <header className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 shadow-sm shadow-indigo-200 flex items-center justify-center">
              <TrendingUp className="h-5 w-5 text-white" />
            </div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">交易策</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStockManager(true)}
              className="flex items-center gap-1 rounded-full bg-white border border-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-2xs active:scale-95 transition"
            >
              <Bookmark className="h-3.5 w-3.5 text-indigo-500" />
              标的库 ({savedStocks.length})
            </button>
            <button
              type="button"
              aria-label="设置"
              onClick={() => setShowSettings(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white border border-slate-200/80 text-slate-500 shadow-2xs active:scale-95 transition"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Daily Page Flipper Card */}
        <section className="rounded-3xl bg-white border border-slate-200/80 p-3.5 shadow-xs mb-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="上一页"
              onClick={() => handleFlipPage(-1)}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-50 text-slate-600 hover:bg-slate-100 active:scale-95 transition"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div className="flex flex-col items-center">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-black tracking-tight text-slate-900 tabular-nums">
                  {headerInfo.monthDay}
                </span>
                <span className="text-xs font-semibold text-slate-400">{headerInfo.weekday}</span>
              </div>
              <span
                className={`mt-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  statusTag.tone === 'active'
                    ? 'bg-indigo-50 text-indigo-600'
                    : statusTag.tone === 'history'
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-amber-50 text-amber-600'
                }`}
              >
                {statusTag.text}
              </span>
            </div>

            <button
              type="button"
              aria-label="下一页"
              onClick={() => handleFlipPage(1)}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-50 text-slate-600 hover:bg-slate-100 active:scale-95 transition"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {activeDate !== targetDate && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex justify-center">
              <button
                type="button"
                onClick={() => setActiveDate(targetDate)}
                className="flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-600 active:scale-95 transition"
              >
                <RotateCcw className="h-3 w-3" />
                回到当前执行页 ({formatDateHeader(targetDate).monthDay})
              </button>
            </div>
          )}
        </section>

        {/* Daily Strategy Rows */}
        <section key={activeDate} className="animate-page-fade mb-4">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <h2 className="text-sm font-bold text-slate-800">
              当日执行策略
              <span className="ml-1.5 text-xs font-medium text-slate-400">
                {currentPlan.items.length} 只标的
              </span>
            </h2>
            <button
              type="button"
              onClick={openAddEditor}
              className="flex items-center gap-1 rounded-full bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs shadow-indigo-200 active:scale-95 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              添加策略
            </button>
          </div>

          {currentPlan.items.length === 0 ? (
            <button
              type="button"
              onClick={openAddEditor}
              className="w-full rounded-3xl border border-dashed border-slate-300 bg-white/80 py-9 px-5 text-center active:scale-[0.99] transition"
            >
              <Layers className="mx-auto h-9 w-9 text-indigo-300 mb-2" />
              <div className="text-sm font-semibold text-slate-700 mb-1">
                暂无需要执行的个股策略
              </div>
              <div className="text-xs text-slate-400">
                点击添加股票或 ETF，仅显示当天需执行的标的
              </div>
            </button>
          ) : (
            <div className="space-y-2.5">
              {currentPlan.items.map((item) => {
                const meta = ACTION_META[item.action];
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl bg-white border px-3.5 py-3 shadow-2xs transition-all duration-200 ${
                      item.done
                        ? 'border-slate-200/60 opacity-65'
                        : 'border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {/* Done Checkbox */}
                      <button
                        type="button"
                        aria-label="标记已执行"
                        onClick={() => handleToggleDone(item.id)}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                          item.done
                            ? 'bg-indigo-500 border-indigo-500 text-white'
                            : 'border-slate-300 bg-white hover:border-indigo-400'
                        }`}
                      >
                        {item.done && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </button>

                      {/* Row Main Content (Tap to Edit) */}
                      <button
                        type="button"
                        onClick={() => openEditEditor(item)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center flex-wrap gap-1.5 mb-1">
                          <span
                            className={`text-sm font-extrabold ${
                              item.done ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {item.stockName}
                          </span>
                          {item.stockCode && (
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {item.stockCode}
                            </span>
                          )}
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.pillClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p
                          className={`text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            item.done ? 'line-through text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {item.content}
                        </p>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bottom Large Box: Other Stocks Rule */}
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-slate-800">其他股票处理</h2>
            {currentPlan.otherStocksRule !== DEFAULT_OTHER_RULE && (
              <button
                type="button"
                onClick={() => handleOtherRuleChange(DEFAULT_OTHER_RULE)}
                className="text-[11px] font-medium text-indigo-500 active:opacity-70"
              >
                恢复默认
              </button>
            )}
          </div>
          <textarea
            rows={3}
            value={currentPlan.otherStocksRule}
            onChange={(e) => handleOtherRuleChange(e.target.value)}
            placeholder={DEFAULT_OTHER_RULE}
            className="w-full resize-none rounded-2xl bg-slate-50 border border-slate-200/80 px-3.5 py-3 text-sm leading-relaxed text-slate-700 outline-none focus:border-indigo-400 focus:bg-white transition"
          />
        </section>
      </div>

      {/* Add / Edit Strategy Sheet */}
      {editor && (
        <div
          onClick={() => setEditor(null)}
          className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/30 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editor.mode === 'add' ? '添加交易策略' : '编辑交易策略'}
              </h3>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Saved Stocks Prominent List */}
            {savedStocks.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-500">常用标的列表</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditor({
                        ...editor,
                        showNewStockInput: !editor.showNewStockInput,
                      })
                    }
                    className="flex items-center gap-1 text-xs font-semibold text-indigo-500 active:opacity-70"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {editor.showNewStockInput ? '收起新标的' : '输入新标的'}
                  </button>
                </div>

                <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                  {savedStocks.map((stk) => {
                    const selected = editor.stockName.trim() === stk.name;
                    return (
                      <button
                        key={stk.id}
                        type="button"
                        onClick={() =>
                          setEditor({
                            ...editor,
                            stockName: stk.name,
                            stockCode: stk.code ?? '',
                            showNewStockInput: false,
                          })
                        }
                        className={`w-full flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all duration-200 active:scale-[0.99] ${
                          selected
                            ? 'bg-indigo-50/90 border-indigo-400 shadow-2xs'
                            : 'bg-slate-50/90 border-slate-200/80 hover:bg-slate-100/80'
                        }`}
                      >
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <span
                            className={`text-base font-bold truncate ${
                              selected ? 'text-indigo-700' : 'text-slate-800'
                            }`}
                          >
                            {stk.name}
                          </span>
                          {stk.code && (
                            <span
                              className={`text-xs font-medium tabular-nums ${
                                selected ? 'text-indigo-400' : 'text-slate-400'
                              }`}
                            >
                              {stk.code}
                            </span>
                          )}
                        </div>
                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                            selected
                              ? 'bg-indigo-500 border-indigo-500 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* New Stock Input (auto-expanded when empty, or toggled via 输入新标的) */}
            {(savedStocks.length === 0 || editor.showNewStockInput) && (
            <div className="grid grid-cols-3 gap-2 mb-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  股票 / ETF 名称
                </label>
                <input
                  type="text"
                  value={editor.stockName}
                  onChange={(e) => setEditor({ ...editor, stockName: e.target.value })}
                  placeholder="例如：机器人ETF"
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-400 focus:bg-white transition"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  代码（选填）
                </label>
                <input
                  type="text"
                  value={editor.stockCode}
                  onChange={(e) => setEditor({ ...editor, stockCode: e.target.value })}
                  placeholder="562500"
                  className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-400 focus:bg-white transition tabular-nums"
                />
              </div>
            </div>
            )}

            {/* Action Direction */}
            <div className="mb-3.5">
              <label className="block text-xs font-semibold text-slate-500 mb-1.5">操作方向</label>
              <div className="grid grid-cols-3 gap-2">
                {(['buy', 'sell', 'watch'] as TradeAction[]).map((act) => {
                  const meta = ACTION_META[act];
                  const active = editor.action === act;
                  return (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setEditor({ ...editor, action: act })}
                      className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                        active
                          ? meta.activeBtnClass
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Strategy Content */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                明日交易策略
              </label>
              <textarea
                rows={3}
                value={editor.content}
                onChange={(e) => setEditor({ ...editor, content: e.target.value })}
                placeholder="例如：回踩 5 日线加仓 2 成，放量跌破前低止损"
                className="w-full resize-none rounded-2xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:bg-white transition"
              />
            </div>

            <div className="flex items-center gap-2.5">
              {editor.mode === 'edit' && editor.editItemId && (
                <button
                  type="button"
                  onClick={() => handleDeleteStrategy(editor.editItemId!)}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-500 active:scale-95 transition"
                  aria-label="删除策略"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                disabled={!canSaveEditor}
                onClick={handleSaveStrategy}
                className="flex-1 rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white shadow-sm shadow-indigo-200 active:scale-[0.98] transition disabled:opacity-40"
              >
                保存策略
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Stocks Library Sheet */}
      {showStockManager && (
        <div
          onClick={() => setShowStockManager(false)}
          className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/30 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl max-h-[85vh] overflow-y-auto"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">常用标的库</h3>
              <button
                type="button"
                onClick={() => setShowStockManager(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-2 mb-4">
              <input
                type="text"
                value={newStockName}
                onChange={(e) => setNewStockName(e.target.value)}
                placeholder="名称（如机器人ETF）"
                className="col-span-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
              />
              <input
                type="text"
                value={newStockCode}
                onChange={(e) => setNewStockCode(e.target.value)}
                placeholder="代码"
                className="col-span-1 rounded-xl bg-slate-50 border border-slate-200 px-2 py-2 text-xs text-slate-700 outline-none focus:border-indigo-400 focus:bg-white tabular-nums"
              />
              <button
                type="button"
                disabled={!newStockName.trim()}
                onClick={handleAddStockInManager}
                className="col-span-1 rounded-xl bg-indigo-500 text-xs font-bold text-white disabled:opacity-40 active:scale-95 transition"
              >
                保存
              </button>
            </div>

            {savedStocks.length === 0 ? (
              <div className="rounded-2xl bg-slate-50 py-8 text-center text-xs text-slate-400">
                还没有保存常用标的，添加一次以后就能直接点选
              </div>
            ) : (
              <div className="space-y-2">
                {savedStocks.map((stk) => (
                  <div
                    key={stk.id}
                    className="flex items-center justify-between rounded-2xl bg-slate-50 border border-slate-200/60 px-3.5 py-2.5"
                  >
                    <div>
                      <span className="text-sm font-bold text-slate-800">{stk.name}</span>
                      {stk.code && (
                        <span className="ml-2 text-xs text-slate-400 tabular-nums">{stk.code}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStockInManager(stk.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Settings Sheet */}
      {showSettings && (
        <div
          onClick={() => setShowSettings(false)}
          className="animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/30 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up w-full max-w-md rounded-[28px] bg-white border border-slate-100 p-5 shadow-2xl"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">翻页设置</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 px-3.5 py-3 mb-3 flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-indigo-500 shrink-0" />
              <div className="text-xs text-indigo-900 leading-relaxed">
                每天 <strong>15:30</strong>（A股收盘后）自动翻页到下一个执行日，方便晚上制定次日策略。
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3.5 mb-4">
              <div className="text-sm font-semibold text-slate-800 mb-2.5">翻页日历模式</div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => handleToggleSkipWeekends(true)}
                  className={`rounded-lg py-2.5 text-xs font-bold transition ${
                    settings.skipWeekends
                      ? 'bg-indigo-500 text-white shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  A股交易日（跳周末）
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSkipWeekends(false)}
                  className={`rounded-lg py-2.5 text-xs font-bold transition ${
                    !settings.skipWeekends
                      ? 'bg-indigo-500 text-white shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  自然日（含周末）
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
    </div>
  );
}
