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

export function computeStats(records: SleepRecord[]): HealthStats {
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

  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  let earlyStreak = 0;
  for (const r of sorted) {
    if (r.delta > 0) {
      earlyStreak += 1;
    } else {
      break;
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
