import { createWorker } from 'tesseract.js';
import { computeDurationMinutes } from './sleepScore';

export interface ParsedSleepResult {
  bedtime: string;
  wakeTime?: string;
  durationMinutes?: number;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
  candidates: Array<{ bedtime: string; wakeTime?: string; durationMinutes?: number }>;
}

/**
 * 从 OCR 文本中提取最可能是“实际睡眠时间段”的入睡/起床时间。
 * 针对三星健康、小米运动、华为运动健康、苹果健康等截图优化：
 * 1) 优先匹配 HH:MM - HH:MM 形式的时间区间
 * 2) 通过睡眠时长（2~16 小时）自动排除“就寝时间指导 23:00 - 23:40”这类短时间窗口
 */
export function parseSleepText(rawText: string): ParsedSleepResult | null {
  const normalized = rawText
    .replace(/[：]/g, ':')
    .replace(/[—–~至到]/g, '-')
    .replace(/\s+/g, ' ');

  const rangeRegex = /\b([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-3]):([0-5]\d)\b/g;

  interface Candidate {
    bedtime: string;
    wakeTime?: string;
    durationMinutes?: number;
    score: number;
    index: number;
  }

  const candidates: Candidate[] = [];
  let match: RegExpExecArray | null;

  while ((match = rangeRegex.exec(normalized)) !== null) {
    const startH = Number(match[1]);
    const startM = Number(match[2]);
    const endH = Number(match[3]);
    const endM = Number(match[4]);

    const bedtime = `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
    const wakeTime = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
    const durationMinutes = computeDurationMinutes(bedtime, wakeTime) ?? 0;

    let score = 0;

    // 正常睡眠时长（2小时 ~ 16小时）大幅加分，过滤“就寝指导 23:00-23:40”
    if (durationMinutes >= 180 && durationMinutes <= 900) {
      score += 120;
    } else if (durationMinutes >= 120 && durationMinutes <= 960) {
      score += 80;
    } else {
      score -= 60;
    }

    // 常见入睡时间段（19:00 ~ 05:59）加分
    if (startH >= 19 || startH <= 5) {
      score += 30;
    }

    // 常见起床时间段（04:00 ~ 13:59）加分
    if (endH >= 4 && endH <= 13) {
      score += 20;
    }

    // 出现在截图越靠上的位置，轻微加分
    score += Math.max(0, 15 - Math.floor(match.index / 30));

    candidates.push({
      bedtime,
      wakeTime,
      durationMinutes,
      score,
      index: match.index,
    });
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    return {
      bedtime: best.bedtime,
      wakeTime: best.wakeTime,
      durationMinutes: best.durationMinutes,
      rawText,
      confidence: best.score >= 140 ? 'high' : 'medium',
      candidates: candidates.map(({ bedtime, wakeTime, durationMinutes }) => ({
        bedtime,
        wakeTime,
        durationMinutes,
      })),
    };
  }

  // 兜底：若没有时间区间，寻找单个常见入睡时间（19:00~05:59）
  const singleRegex = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
  const singles: string[] = [];
  while ((match = singleRegex.exec(normalized)) !== null) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h >= 19 || h <= 5) {
      singles.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }

  if (singles.length > 0) {
    return {
      bedtime: singles[0],
      rawText,
      confidence: 'low',
      candidates: singles.map((bedtime) => ({ bedtime })),
    };
  }

  return null;
}

/**
 * 预处理图片：适度放大并增强对比度，提升细灰字（如 23:00 - 07:10）的识别率
 */
async function preprocessImageForOcr(file: File): Promise<string | File> {
  if (typeof document === 'undefined') return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const scale = img.width < 900 ? 2 : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }

        ctx.filter = 'grayscale(100%) contrast(150%)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };

    img.src = url;
  });
}

export async function recognizeSleepScreenshot(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<ParsedSleepResult | null> {
  const imageSource = await preprocessImageForOcr(file);
  const baseUrl =
    typeof window !== 'undefined'
      ? new URL('./tesseract/', window.location.href).href
      : undefined;

  const worker = await createWorker('eng', 1, {
    ...(baseUrl
      ? {
          workerPath: `${baseUrl}worker.min.js`,
          corePath: baseUrl,
          langPath: baseUrl,
          workerBlobURL: false,
        }
      : {}),
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageSource);
    return parseSleepText(data.text);
  } finally {
    await worker.terminate();
  }
}
