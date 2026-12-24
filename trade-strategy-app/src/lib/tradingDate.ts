const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isWeekend(d: Date): boolean {
  const day = d.getDay();
  return day === 0 || day === 6;
}

/**
 * 以每日 15:30（A股收盘）作为翻页分界线：
 * - 15:30 之前：展示今天（若开启跳过周末且今天为周末，则顺延至下周一）
 * - 15:30 及之后：自动翻页到明天（若开启跳过周末且明天为周末，则顺延至下周一）
 */
export function getTargetStrategyDate(now = new Date(), skipWeekends = true): string {
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const minutesOfDay = now.getHours() * 60 + now.getMinutes();
  const isAfterClose = minutesOfDay >= 15 * 60 + 30;

  if (isAfterClose) {
    target.setDate(target.getDate() + 1);
  }

  if (skipWeekends) {
    while (isWeekend(target)) {
      target.setDate(target.getDate() + 1);
    }
  }

  return toDateString(target);
}

export function isAfterMarketClose(now = new Date()): boolean {
  return now.getHours() * 60 + now.getMinutes() >= 15 * 60 + 30;
}

export function stepStrategyDate(
  dateStr: string,
  direction: -1 | 1,
  skipWeekends = true,
): string {
  const d = parseDateString(dateStr);
  d.setDate(d.getDate() + direction);
  if (skipWeekends) {
    while (isWeekend(d)) {
      d.setDate(d.getDate() + direction);
    }
  }
  return toDateString(d);
}

export function formatDateHeader(dateStr: string): {
  monthDay: string;
  weekday: string;
  year: number;
} {
  const d = parseDateString(dateStr);
  return {
    monthDay: `${d.getMonth() + 1}月${d.getDate()}日`,
    weekday: WEEKDAYS[d.getDay()],
    year: d.getFullYear(),
  };
}

export function getPageStatusTag(
  dateStr: string,
  targetDateStr: string,
  now = new Date(),
): { text: string; tone: 'active' | 'history' | 'future' } {
  if (dateStr === targetDateStr) {
    return {
      text: isAfterMarketClose(now) ? '15:30 已翻页 · 次日策略' : '今日执行中',
      tone: 'active',
    };
  }
  if (dateStr < targetDateStr) {
    return { text: '历史复盘', tone: 'history' };
  }
  return { text: '提前规划', tone: 'future' };
}
