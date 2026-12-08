export interface ScoreResult {
  bedtime: string;
  delta: number;
  kind: 'gain' | 'neutral' | 'loss';
  label: string;
  offsetMinutes: number;
}

/**
 * 规则（整数好算 · 合并结算）：
 * - 22:00 及之前入睡：+120 绿色健康值（封顶）
 * - 22:00 ~ 00:00：每晚 10 分钟少 10 分（22:30 -> +90，23:00 -> +60，23:50 -> +10，00:00 -> 0）
 * - 00:00 之后入睡：每过 10 分钟 -10 红色血量（00:10 -> -10，00:30 -> -30，01:00 -> -60）
 *
 * 12:00 作为昼夜分界：12:00~23:59 视为当晚，00:00~11:59 视为次日凌晨。
 */
export function calculateSleepScore(bedtime: string): ScoreResult {
  const [hStr, mStr] = bedtime.split(':');
  const hour = Number.parseInt(hStr, 10);
  const minute = Number.parseInt(mStr, 10);

  if (Number.isNaN(hour) || Number.isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`无效的入睡时间: ${bedtime}`);
  }

  const normalized = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const offsetMinutes = hour >= 12 ? (hour - 24) * 60 + minute : hour * 60 + minute;

  const tenMinBlocks = Math.floor(offsetMinutes / 10);
  const rawDelta = Math.min(120, -tenMinBlocks * 10);
  const delta = rawDelta === 0 ? 0 : rawDelta;

  let kind: ScoreResult['kind'] = 'neutral';
  let label = '刚好踩点';

  if (delta >= 100) {
    kind = 'gain';
    label = '早睡冠军';
  } else if (delta > 0) {
    kind = 'gain';
    label = '早睡达标';
  } else if (delta === 0) {
    kind = 'neutral';
    label = '零点踩线';
  } else if (delta >= -30) {
    kind = 'loss';
    label = '轻度熬夜';
  } else if (delta >= -60) {
    kind = 'loss';
    label = '熬夜扣血';
  } else {
    kind = 'loss';
    label = '重度熬夜';
  }

  return {
    bedtime: normalized,
    delta,
    kind,
    label,
    offsetMinutes,
  };
}

export function computeDurationMinutes(bedtime: string, wakeTime?: string): number | undefined {
  if (!wakeTime) return undefined;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if ([bh, bm, wh, wm].some(Number.isNaN)) return undefined;

  let diff = wh * 60 + wm - (bh * 60 + bm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

export function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}小时${m}分钟`;
}

export const SCORE_REFERENCE_TABLE = [
  { time: '22:00 及之前', delta: 120 },
  { time: '22:30', delta: 90 },
  { time: '23:00', delta: 60 },
  { time: '23:30', delta: 30 },
  { time: '00:00', delta: 0 },
  { time: '00:10', delta: -10 },
  { time: '00:30', delta: -30 },
  { time: '01:00', delta: -60 },
];
