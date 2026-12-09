export interface SleepRecord {
  id: string;
  date: string; // YYYY-MM-DD
  bedtime: string; // HH:MM
  wakeTime?: string; // HH:MM
  durationMinutes?: number;
  delta: number;
  label: string;
  source: 'ocr' | 'manual';
  createdAt: number;
}

const STORAGE_KEY = 'sleep_health_records_v1';
const MINUTE_STEP_KEY = 'sleep_health_minute_step_v1';

export type MinuteStep = 1 | 10;

export function loadMinuteStep(): MinuteStep {
  try {
    const raw = localStorage.getItem(MINUTE_STEP_KEY);
    return raw === '10' ? 10 : 1;
  } catch {
    return 1;
  }
}

export function saveMinuteStep(step: MinuteStep): void {
  localStorage.setItem(MINUTE_STEP_KEY, String(step));
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadRecords(): SleepRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SleepRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

export function saveRecords(records: SleepRecord[]): void {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
}

export function upsertRecord(record: SleepRecord): SleepRecord[] {
  const existing = loadRecords().filter((r) => r.date !== record.date);
  const updated = [record, ...existing].sort((a, b) => b.date.localeCompare(a.date));
  saveRecords(updated);
  return updated;
}

export function deleteRecord(id: string): SleepRecord[] {
  const updated = loadRecords().filter((r) => r.id !== id);
  saveRecords(updated);
  return updated;
}

export interface HealthStats {
  totalHealth: number;
  totalGained: number;
  totalLost: number;
  earlyDays: number;
  lateDays: number;
  earlyStreak: number;
}

function diffCalendarDays(laterDate: string, earlierDate: string): number {
  const [y1, m1, d1] = laterDate.split('-').map(Number);
  const [y2, m2, d2] = earlierDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / 86_400_000);
}

export function computeStats(records: SleepRecord[], todayStr = getTodayDateString()): HealthStats {
  let totalHealth = 0;
  let totalGained = 0;
  let totalLost = 0;
  let earlyDays = 0;
  let lateDays = 0;

  for (const r of records) {
    totalHealth += r.delta;
    if (r.delta > 0) {
      totalGained += r.delta;
      earlyDays += 1;
    } else if (r.delta < 0) {
      totalLost += Math.abs(r.delta);
      lateDays += 1;
    }
  }

  // 真正的连续自然日连胜：从今天或昨天开始往前连续每天都早睡（中间漏记或熬夜即中断）
  const byDate = new Map<string, SleepRecord>();
  for (const r of records) {
    byDate.set(r.date, r);
  }

  const sortedDates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));
  let earlyStreak = 0;

  if (sortedDates.length > 0) {
    const latestDate = sortedDates[0];
    const gapFromToday = diffCalendarDays(todayStr, latestDate);

    // 仅当最近一次打卡在今天或昨天（且早睡加分）时，连胜有效
    if (gapFromToday >= 0 && gapFromToday <= 1) {
      let expectedDate = latestDate;
      for (const date of sortedDates) {
        const gap = diffCalendarDays(expectedDate, date);
        if (gap !== 0) break;
        const rec = byDate.get(date);
        if (!rec || rec.delta <= 0) break;
        earlyStreak += 1;
        // 往前推 1 天
        const [y, m, d] = date.split('-').map(Number);
        const prev = new Date(Date.UTC(y, m - 1, d - 1));
        expectedDate = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}-${String(prev.getUTCDate()).padStart(2, '0')}`;
      }
    }
  }

  return {
    totalHealth,
    totalGained,
    totalLost,
    earlyDays,
    lateDays,
    earlyStreak,
  };
}
