export type LifeCategory = 'work' | 'university' | 'self_dev' | 'life';
export type ActivityCategory = 'work' | 'university' | 'self_dev' | 'distraction' | 'neutral';
export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in_progress' | 'done';
export type DeviceType = 'laptop' | 'phone';

export interface Task {
  id: string;
  title: string;
  notes?: string;
  category: LifeCategory;
  priority: Priority;
  status: TaskStatus;
  due_date: string;
  due_time?: string | null;
  alarm_enabled: boolean;
  is_recurring: boolean;
  points: number;
  completed_at?: string | null;
  created_at?: string;
}

export interface ActivitySummary {
  app_name: string;
  device_type: DeviceType;
  category: ActivityCategory;
  seconds: number;
  top_title?: string;
}

export interface DeviceStatus {
  device_id: string;
  device_type: DeviceType;
  current_app: string;
  current_title: string;
  current_category: ActivityCategory;
  is_idle: boolean;
  last_seen: string;
}

export interface AppRule {
  id?: string;
  pattern: string;
  category: ActivityCategory;
  label?: string;
}

export const CATEGORY_META: Record<
  LifeCategory,
  { label: string; color: string; bg: string }
> = {
  work: { label: 'Work', color: '#818cf8', bg: 'rgba(99, 102, 241, 0.16)' },
  university: { label: 'University', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  self_dev: { label: 'Self-Dev', color: '#c084fc', bg: 'rgba(168, 85, 247, 0.16)' },
  life: { label: 'Life', color: '#34d399', bg: 'rgba(16, 185, 129, 0.16)' },
};

export const ACTIVITY_CAT_META: Record<
  ActivityCategory,
  { label: string; color: string }
> = {
  work: { label: 'Work', color: '#818cf8' },
  university: { label: 'University / Study', color: '#38bdf8' },
  self_dev: { label: 'Self-Dev', color: '#c084fc' },
  distraction: { label: 'Distraction', color: '#ef4444' },
  neutral: { label: 'Neutral', color: '#94a3b8' },
};

export interface Habit {
  id: string;
  title: string;
  category: LifeCategory;
  streak: number;
  last_completed_date?: string | null;
}

export interface TimetableSlot {
  id: string;
  day_of_week: number; // 0=Sun..6=Sat
  start_time: string;
  end_time?: string;
  title: string;
  location?: string;
  category: LifeCategory;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: LifeCategory;
  pinned: boolean;
  created_at: string;
}

export interface MonthlyGoal {
  id: string;
  title: string;
  category: LifeCategory;
  current_value: number;
  target_value: number;
  unit: string;
}

export type MoodType = 'great' | 'good' | 'okay' | 'tired';

export interface DailyJournal {
  journal_date: string;
  mood: MoodType;
  reflection: string;
  score: number;
}

export const DAYS_AR = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];
