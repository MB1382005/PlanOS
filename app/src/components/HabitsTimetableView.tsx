import React, { useState } from 'react';
import { Flame, Plus, Trash2, Calendar, CheckCircle2, Circle } from 'lucide-react';
import {
  CATEGORY_META,
  DAYS_AR,
  Habit,
  LifeCategory,
  TimetableSlot,
} from '../types';
import {
  addHabit,
  addTimetableSlot,
  deleteHabit,
  deleteTimetableSlot,
  toggleHabitToday,
} from '../lib/store';

interface Props {
  habits: Habit[];
  timetable: TimetableSlot[];
  onRefresh: () => void;
  section?: 'habits' | 'timetable' | 'both';
}

export const HabitsTimetableView: React.FC<Props> = ({
  habits,
  timetable,
  onRefresh,
  section = 'both',
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());

  const [habitTitle, setHabitTitle] = useState('');
  const [habitCat, setHabitCat] = useState<LifeCategory>('self_dev');

  const [slotTitle, setSlotTitle] = useState('');
  const [slotTime, setSlotTime] = useState('09:00');
  const [slotLoc, setSlotLoc] = useState('');
  const [slotCat, setSlotCat] = useState<LifeCategory>('university');

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitTitle.trim()) return;
    await addHabit({
      title: habitTitle.trim(),
      category: habitCat,
      streak: 0,
      last_completed_date: null,
    });
    setHabitTitle('');
    onRefresh();
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotTitle.trim()) return;
    await addTimetableSlot({
      day_of_week: selectedDay,
      start_time: slotTime,
      title: slotTitle.trim(),
      location: slotLoc.trim(),
      category: slotCat,
    });
    setSlotTitle('');
    setSlotLoc('');
    onRefresh();
  };

  const daySlots = timetable
    .filter((s) => s.day_of_week === selectedDay)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Habits Section */}
      {(section === 'both' || section === 'habits') && (
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={18} color="#f59e0b" />
            Daily Habits & Streaks
          </span>
        </div>

        <form
          onSubmit={handleAddHabit}
          style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
        >
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="New daily habit (e.g. Drink 2L water, Gym, Read...)"
            value={habitTitle}
            onChange={(e) => setHabitTitle(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 150 }}
            value={habitCat}
            onChange={(e) => setHabitCat(e.target.value as LifeCategory)}
          >
            <option value="self_dev">Self-Dev</option>
            <option value="life">Life</option>
            <option value="university">University</option>
            <option value="work">Work</option>
          </select>
          <button type="submit" className="btn btn-primary">
            <Plus size={16} /> Add
          </button>
        </form>

        <div className="grid-2">
          {habits.map((h) => {
            const doneToday = h.last_completed_date === todayStr;
            return (
              <div
                key={h.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: doneToday ? '#F0FDF4' : '#FAF9F6',
                  border: doneToday
                    ? '1px solid #BBF7D0'
                    : '1px solid #E6E4DE',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    onClick={async () => {
                      await toggleHabitToday(h);
                      onRefresh();
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: doneToday ? '#10b981' : '#94a3b8',
                    }}
                  >
                    {doneToday ? <CheckCircle2 size={22} /> : <Circle size={22} />}
                  </button>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{h.title}</div>
                    <div style={{ fontSize: 11, color: CATEGORY_META[h.category].color }}>
                      {CATEGORY_META[h.category].label}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    className="badge"
                    style={{ background: '#FFFBEB', color: '#B45309' }}
                  >
                    🔥 {h.streak}d
                  </span>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '4px 8px' }}
                    onClick={async () => {
                      await deleteHabit(h.id);
                      onRefresh();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Weekly Timetable Section */}
      {(section === 'both' || section === 'timetable') && (
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={18} color="#38bdf8" />
            Weekly Timetable (University Classes & Recurring Schedule)
          </span>
        </div>

        <div className="pill-tabs" style={{ marginBottom: 14 }}>
          {DAYS_AR.map((dayName, idx) => (
            <button
              key={idx}
              className={`pill-tab ${selectedDay === idx ? 'active' : ''}`}
              onClick={() => setSelectedDay(idx)}
            >
              {dayName}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleAddSlot}
          style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
        >
          <input
            type="time"
            className="input"
            style={{ width: 130 }}
            value={slotTime}
            onChange={(e) => setSlotTime(e.target.value)}
          />
          <input
            className="input"
            style={{ flex: 1, minWidth: 180 }}
            placeholder="Lecture / Meeting / Class title"
            value={slotTitle}
            onChange={(e) => setSlotTitle(e.target.value)}
          />
          <input
            className="input"
            style={{ width: 150 }}
            placeholder="Room / Location (optional)"
            value={slotLoc}
            onChange={(e) => setSlotLoc(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 130 }}
            value={slotCat}
            onChange={(e) => setSlotCat(e.target.value as LifeCategory)}
          >
            <option value="university">University</option>
            <option value="work">Work</option>
            <option value="self_dev">Self-Dev</option>
            <option value="life">Life</option>
          </select>
          <button type="submit" className="btn btn-primary">
            <Plus size={16} /> Add to {DAYS_AR[selectedDay]}
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {daySlots.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#94a3b8', padding: 20, fontSize: 13 }}>
              No recurring schedule items for {DAYS_AR[selectedDay]}
            </div>
          ) : (
            daySlots.map((slot) => (
              <div
                key={slot.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: '#FAF9F6',
                  border: '1px solid #E6E4DE',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    className="badge"
                    style={{ background: '#FFFFFF', color: '#191919', border: '1px solid #E6E4DE' }}
                  >
                    {slot.start_time.slice(0, 5)}
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{slot.title}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>
                      {CATEGORY_META[slot.category].label}
                      {slot.location ? ` • 📍 ${slot.location}` : ''}
                    </div>
                  </div>
                </div>
                <button
                  className="btn btn-danger"
                  style={{ padding: '4px 8px' }}
                  onClick={async () => {
                    await deleteTimetableSlot(slot.id);
                    onRefresh();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
      )}
    </div>
  );
};
