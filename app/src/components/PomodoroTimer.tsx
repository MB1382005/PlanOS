import React, { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Timer } from 'lucide-react';
import { triggerAlarmNotification } from '../lib/alarm';

export const PomodoroTimer: React.FC = () => {
  const [minutes, setMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          triggerAlarmNotification(
            'Focus Session Complete! 🎯',
            'Great work! Take a 5-minute break and keep going.'
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const selectPreset = (m: number) => {
    setRunning(false);
    setMinutes(m);
    setSecondsLeft(m * 60);
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="card">
      <div className="card-title">
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Timer size={18} color="#818cf8" />
          Focus Timer (Pomodoro)
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[25, 50].map((m) => (
            <button
              key={m}
              className={`pill-tab ${minutes === m ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => selectPreset(m)}
            >
              {m}m
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          fontSize: 42,
          fontWeight: 800,
          textAlign: 'center',
          letterSpacing: 2,
          margin: '12px 0',
          color: running ? '#818cf8' : '#f1f5f9',
        }}
      >
        {mm}:{ss}
      </div>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        <button
          className="btn btn-primary"
          onClick={() => setRunning((r) => !r)}
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? 'Pause' : 'Start Focus'}
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => selectPreset(minutes)}
          title="Reset"
        >
          <RotateCcw size={16} />
        </button>
      </div>
    </div>
  );
};
