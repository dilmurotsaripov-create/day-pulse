import { useState } from 'react';
import { formatLongDate, WEEKDAYS_SHORT } from '../lib/dates';
import { habitRisk, isDone, isScheduled, sortHabitsForDay, streak } from '../lib/habits';
import { TOPICS, topicLabel } from '../lib/topics';
import type { DateKey, Habit, TopicId } from '../lib/types';

interface Props {
  habits: Habit[];
  checkins: Record<string, DateKey[]>;
  date: DateKey;
  today: DateKey;
  onToggle: (h: Habit, date: DateKey) => void;
  onAdd: (h: Omit<Habit, 'id' | 'createdAt'>) => void;
  onDelete: (id: string) => void;
  onBackToToday: () => void;
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function HabitsPanel({ habits, checkins, date, today, onToggle, onAdd, onDelete, onBackToToday }: Props) {
  const [adding, setAdding] = useState(false);
  const scheduled = sortHabitsForDay(habits.filter((h) => isScheduled(h, date)), checkins, date);
  const others = habits.filter((h) => !isScheduled(h, date));
  const doneCount = scheduled.filter((h) => isDone(checkins, h.id, date)).length;
  const isFuture = date > today;

  return (
    <section className="card" aria-labelledby="habits-title">
      <div className="card-head">
        <div>
          <h2 id="habits-title">Привычки</h2>
          <p className="muted small">
            {date === today ? 'Сегодня' : formatLongDate(date)} · выполнено {doneCount} из {scheduled.length}
          </p>
        </div>
        <button className="btn small" onClick={() => setAdding((v) => !v)}>
          {adding ? 'Отмена' : '+ Привычка'}
        </button>
      </div>

      {date !== today && (
        <button className="link small" onClick={onBackToToday}>
          ← вернуться к сегодня
        </button>
      )}

      {adding && (
        <HabitForm
          onSubmit={(h) => {
            onAdd(h);
            setAdding(false);
          }}
        />
      )}

      {scheduled.length > 0 && (
        <div className="progress" aria-hidden>
          <div style={{ width: `${(doneCount / scheduled.length) * 100}%` }} />
        </div>
      )}

      <ul className="habit-list">
        {scheduled.map((h) => {
          const done = isDone(checkins, h.id, date);
          const risk = habitRisk(h, checkins, date);
          return (
            <li key={h.id} className={`habit ${done ? 'done' : ''} ${!done && risk.atRisk ? 'risk' : ''}`}>
              <button
                className="check"
                onClick={() => onToggle(h, date)}
                disabled={isFuture}
                aria-pressed={done}
                aria-label={`${done ? 'Снять отметку' : 'Отметить'}: ${h.name}`}
              >
                {done ? '✓' : ''}
              </button>
              <div className="habit-body">
                <div className="habit-name">
                  <span>{h.emoji}</span> {h.name}
                </div>
                <div className="habit-meta small">
                  <span title="Серия выполнений подряд">🔥 {streak(h, checkins, date)}</span>
                  {h.topic && <span className="tag">{topicLabel(h.topic)}</span>}
                </div>
                {!done && (
                  <div className={`habit-risk small ${risk.atRisk ? 'warn' : 'muted'}`} title="Оценка по истории отметок в этот день недели">
                    {risk.atRisk ? '⚠️ Зона риска: ' : ''}
                    {risk.explanation}
                  </div>
                )}
              </div>
              <button className="icon-btn" onClick={() => onDelete(h.id)} aria-label={`Удалить привычку ${h.name}`} title="Удалить">
                ×
              </button>
            </li>
          );
        })}
      </ul>

      {scheduled.length === 0 && <p className="empty">На этот день привычек нет. Добавьте первую — например, «Учить Go» по будням.</p>}
      {isFuture && scheduled.length > 0 && <p className="muted small">Будущие дни нельзя отметить заранее.</p>}

      {others.length > 0 && (
        <details className="others">
          <summary className="small muted">Не запланированы на этот день ({others.length})</summary>
          <ul className="plain small">
            {others.map((h) => (
              <li key={h.id}>
                {h.emoji} {h.name} — {WEEK_ORDER.filter((d) => h.days.includes(d)).map((d) => WEEKDAYS_SHORT[d]).join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function HabitForm({ onSubmit }: { onSubmit: (h: Omit<Habit, 'id' | 'createdAt'>) => void }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('✨');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [topic, setTopic] = useState<TopicId | ''>('');

  const toggleDay = (d: number) => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  const valid = name.trim().length > 0 && days.length > 0;

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ name: name.trim(), emoji: emoji || '✨', days, topic: topic || undefined });
      }}
    >
      <div className="row">
        <input className="emoji-input" value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 2))} aria-label="Эмодзи" />
        <input placeholder="Название привычки" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div className="days" role="group" aria-label="Дни недели">
        {WEEK_ORDER.map((d) => (
          <button type="button" key={d} className={`day ${days.includes(d) ? 'on' : ''}`} onClick={() => toggleDay(d)} aria-pressed={days.includes(d)}>
            {WEEKDAYS_SHORT[d]}
          </button>
        ))}
      </div>
      <label className="small">
        Связанная тема новостей (необязательно)
        <select value={topic} onChange={(e) => setTopic(e.target.value as TopicId | '')}>
          <option value="">— нет —</option>
          {TOPICS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.label}
            </option>
          ))}
        </select>
      </label>
      <button className="btn primary" disabled={!valid}>
        Добавить
      </button>
    </form>
  );
}
