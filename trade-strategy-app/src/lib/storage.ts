export type TradeAction = 'buy' | 'sell' | 'watch';

export interface SavedStock {
  id: string;
  name: string;
  code?: string;
  createdAt: number;
}

export interface StrategyItem {
  id: string;
  stockId?: string;
  stockName: string;
  stockCode?: string;
  action: TradeAction;
  content: string;
  done: boolean;
  updatedAt: number;
}

export interface DailyPlan {
  date: string; // YYYY-MM-DD
  items: StrategyItem[];
  otherStocksRule: string;
}

export interface StrategySettings {
  skipWeekends: boolean;
}

const STOCKS_KEY = 'trade_strategy_stocks_v1';
const PLANS_KEY = 'trade_strategy_plans_v1';
const SETTINGS_KEY = 'trade_strategy_settings_v1';

export const DEFAULT_OTHER_RULE = '统一不处理';

export function loadSavedStocks(): SavedStock[] {
  try {
    const raw = localStorage.getItem(STOCKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedStock[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedStocks(stocks: SavedStock[]): void {
  localStorage.setItem(STOCKS_KEY, JSON.stringify(stocks));
}

export function addOrFindStock(name: string, code?: string): { stock: SavedStock; all: SavedStock[] } {
  const trimmedName = name.trim();
  const trimmedCode = code?.trim() || undefined;
  const current = loadSavedStocks();

  const existing = current.find(
    (s) => s.name.toLowerCase() === trimmedName.toLowerCase(),
  );
  if (existing) {
    if (trimmedCode && !existing.code) {
      const updated = current.map((s) =>
        s.id === existing.id ? { ...s, code: trimmedCode } : s,
      );
      saveSavedStocks(updated);
      return { stock: { ...existing, code: trimmedCode }, all: updated };
    }
    return { stock: existing, all: current };
  }

  const created: SavedStock = {
    id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmedName,
    code: trimmedCode,
    createdAt: Date.now(),
  };
  const next = [created, ...current];
  saveSavedStocks(next);
  return { stock: created, all: next };
}

export function removeSavedStock(id: string): SavedStock[] {
  const next = loadSavedStocks().filter((s) => s.id !== id);
  saveSavedStocks(next);
  return next;
}

export function loadAllPlans(): Record<string, DailyPlan> {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DailyPlan>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAllPlans(plans: Record<string, DailyPlan>): void {
  localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
}

export function getPlanForDate(plans: Record<string, DailyPlan>, date: string): DailyPlan {
  return (
    plans[date] ?? {
      date,
      items: [],
      otherStocksRule: DEFAULT_OTHER_RULE,
    }
  );
}

export function loadSettings(): StrategySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { skipWeekends: true };
    const parsed = JSON.parse(raw) as Partial<StrategySettings>;
    return {
      skipWeekends: parsed.skipWeekends ?? true,
    };
  } catch {
    return { skipWeekends: true };
  }
}

export function saveSettings(settings: StrategySettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
