import React, { useState } from 'react';
import { StickyNote, Target, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_META, LifeCategory, MonthlyGoal, NoteItem } from '../types';
import {
  addGoal,
  addNote,
  deleteGoal,
  deleteNote,
  updateGoalProgress,
} from '../lib/store';

interface Props {
  notes: NoteItem[];
  goals: MonthlyGoal[];
  onRefresh: () => void;
}

export const NotesGoalsView: React.FC<Props> = ({
  notes,
  goals,
  onRefresh,
}) => {
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCat, setNoteCat] = useState<LifeCategory>('university');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState(10);
  const [goalUnit, setGoalUnit] = useState('units');
  const [goalCat, setGoalCat] = useState<LifeCategory>('self_dev');

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    await addNote({
      title: noteTitle.trim(),
      content: noteContent.trim(),
      category: noteCat,
      pinned: false,
    });
    setNoteTitle('');
    setNoteContent('');
    onRefresh();
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await addGoal({
      title: goalTitle.trim(),
      category: goalCat,
      current_value: 0,
      target_value: Math.max(1, goalTarget),
      unit: goalUnit.trim() || '%',
    });
    setGoalTitle('');
    onRefresh();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Monthly Goals */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Target size={18} color="#c084fc" />
            Monthly Goals
          </span>
        </div>

        <form
          onSubmit={handleAddGoal}
          style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
        >
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Monthly goal (e.g. Finish React course, Read 3 books...)"
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
          />
          <input
            type="number"
            className="input"
            style={{ width: 95 }}
            min={1}
            value={goalTarget}
            onChange={(e) => setGoalTarget(Number(e.target.value))}
          />
          <input
            className="input"
            style={{ width: 120 }}
            placeholder="Unit (lessons/books)"
            value={goalUnit}
            onChange={(e) => setGoalUnit(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 130 }}
            value={goalCat}
            onChange={(e) => setGoalCat(e.target.value as LifeCategory)}
          >
            <option value="self_dev">Self-Dev</option>
            <option value="university">University</option>
            <option value="work">Work</option>
            <option value="life">Life</option>
          </select>
          <button type="submit" className="btn btn-primary">
            <Plus size={16} /> Add Goal
          </button>
        </form>

        <div className="grid-2">
          {goals.map((g) => {
            const pct = Math.min(
              100,
              Math.round((g.current_value / g.target_value) * 100)
            );
            return (
              <div
                key={g.id}
                style={{ padding: 14, borderRadius: 12, background: '#FAF9F6', border: '1px solid #E6E4DE' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <strong style={{ fontSize: 14 }}>{g.title}</strong>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '4px 8px' }}
                    onClick={async () => {
                      await deleteGoal(g.id);
                      onRefresh();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: '#94a3b8',
                    marginBottom: 8,
                  }}
                >
                  <span style={{ color: CATEGORY_META[g.category].color }}>
                    {CATEGORY_META[g.category].label}
                  </span>
                  <span>
                    {g.current_value} / {g.target_value} {g.unit} ({pct}%)
                  </span>
                </div>

                <div className="progress-track" style={{ marginBottom: 10 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${pct}%`,
                      background: CATEGORY_META[g.category].color,
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: '4px 12px', fontSize: 13 }}
                    onClick={async () => {
                      await updateGoalProgress(
                        g.id,
                        Math.min(g.target_value, g.current_value + 1)
                      );
                      onRefresh();
                    }}
                  >
                    +1 Progress
                  </button>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: '4px 10px', fontSize: 13 }}
                    onClick={async () => {
                      await updateGoalProgress(
                        g.id,
                        Math.max(0, g.current_value - 1)
                      );
                      onRefresh();
                    }}
                  >
                    -1
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Notes / Brain Dump */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StickyNote size={18} color="#fbbf24" />
            Quick Notes & Brain Dump
          </span>
        </div>

        <form
          onSubmit={handleAddNote}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              placeholder="Note title or idea..."
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
            />
            <select
              className="select"
              style={{ width: 150 }}
              value={noteCat}
              onChange={(e) => setNoteCat(e.target.value as LifeCategory)}
            >
              <option value="university">University</option>
              <option value="work">Work</option>
              <option value="self_dev">Self-Dev</option>
              <option value="life">Life</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="Details or link (optional)..."
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={16} /> Save
            </button>
          </div>
        </form>

        <div className="grid-3">
          {notes.map((n) => (
            <div
              key={n.id}
              style={{
                padding: 14,
                borderRadius: 12,
                background: '#FAF9F6',
                border: '1px solid #E6E4DE',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <span
                    className="badge"
                    style={{
                      background: CATEGORY_META[n.category].bg,
                      color: CATEGORY_META[n.category].color,
                    }}
                  >
                    {CATEGORY_META[n.category].label}
                  </span>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '3px 7px' }}
                    onClick={async () => {
                      await deleteNote(n.id);
                      onRefresh();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <strong style={{ fontSize: 14, display: 'block', marginBottom: 4 }}>
                  {n.title}
                </strong>
                {n.content && (
                  <p style={{ fontSize: 12, color: '#4A4945', lineHeight: 1.5 }}>
                    {n.content}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
