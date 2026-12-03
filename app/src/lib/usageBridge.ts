import { Capacitor, registerPlugin } from '@capacitor/core';
import { ActivitySummary, Task } from '../types';

export interface AndroidUsageApp {
  packageName: string;
  appName: string;
  totalTimeInForegroundMs: number;
}

interface UsageStatsPluginInterface {
  hasUsagePermission(): Promise<{ granted: boolean }>;
  requestUsagePermission(): Promise<void>;
  getTodayUsage(): Promise<{ apps: AndroidUsageApp[]; currentApp?: string }>;
}

const UsageStats = registerPlugin<UsageStatsPluginInterface>('UsageStats');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function checkAndroidUsagePermission(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await UsageStats.hasUsagePermission();
    return res.granted;
  } catch {
    return false;
  }
}

export async function openAndroidUsageSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await UsageStats.requestUsagePermission();
  } catch {
    // ignore
  }
}

export async function fetchAndroidUsageToday(): Promise<{
  apps: AndroidUsageApp[];
  currentApp?: string;
} | null> {
  if (!isAndroidNative()) return null;
  try {
    return await UsageStats.getTodayUsage();
  } catch {
    return null;
  }
}

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m} min`;
  return `${sec}s`;
}

/**
 * Computes a 0-100 Daily Productivity Score:
 * - Up to 50 pts from completed tasks
 * - Up to 50 pts from productive focus hours (target 4h = 50 pts)
 * - Penalty up to -25 pts for excessive distraction (> 30 mins)
 */
export function calculateDailyScore(
  tasks: Task[],
  activities: ActivitySummary[]
): {
  score: number;
  taskScore: number;
  focusScore: number;
  distractionPenalty: number;
  productiveSeconds: number;
  distractionSeconds: number;
} {
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === 'done').length;
  const taskScore = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 50) : 25;

  const productiveSeconds = activities
    .filter((a) => ['work', 'university', 'self_dev'].includes(a.category))
    .reduce((acc, a) => acc + a.seconds, 0);

  const distractionSeconds = activities
    .filter((a) => a.category === 'distraction')
    .reduce((acc, a) => acc + a.seconds, 0);

  // Target: 4 hours (14400s) of focused work/study/self-dev = 50 pts
  const focusScore = Math.min(50, Math.round((productiveSeconds / 14400) * 50));

  // Penalty after 30 mins (1800s) of distraction: -1 pt per 6 mins, max -25
  const excessDistraction = Math.max(0, distractionSeconds - 1800);
  const distractionPenalty = Math.min(25, Math.floor(excessDistraction / 360));

  const score = Math.max(0, Math.min(100, taskScore + focusScore - distractionPenalty));

  return {
    score,
    taskScore,
    focusScore,
    distractionPenalty,
    productiveSeconds,
    distractionSeconds,
  };
}
