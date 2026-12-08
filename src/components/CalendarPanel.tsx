import { useEffect, useState } from 'react';
import { BUSY_DAY_MINUTES, busyMinutes, eventsOn, formatLongDate, formatMinutes, fromKey, monthGrid, MONTHS } from '../lib/dates';
import { isDone, isScheduled } from '../lib/habits';
import { loadOnThisDay, type OnThisDayItem } from '../lib/news';
import type { CalendarEvent, DateKey, EventCategory, Habit } from '../lib/types';

interface Props {
  events: CalendarEvent[];
  habits: Habit[];
  checkins: Record<string, DateKey[]>;
  selected: DateKey;
  today: DateKey;
  onSelect: (d: DateKey) => void;
  onAdd: (e: Omit<CalendarEvent, 'id'>) => void;
  onDelete: (id: string) => void;
}

export const CATEGORY: Record<EventCategory, { label: string; color: string }> = {
  work: { label: 'Работа', color: 'var(--c-work)' },
  study: { label: 'Учёба', color: 'var(--c-study)' },
  sport: { label: 'Спорт', color: 'var(--c-sport)' },
  personal: { label: 'Личное', color: 'var(--c-personal)' },
};

const HEAD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function CalendarPanel({ events, habits, checkins, selected, today, onSelect, onAdd, onDelete }: Props) {
  const sel = fromKey(selected);
  const [view, setView] = useState({ y: sel.getFullYear(), m: sel.getMonth() });
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const d = fromKey(selected);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  }, [selected]);

  const shift = (delta: number) =>
    setView(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  const grid = monthGrid(view.y, view.m);
  const dayEvents = eventsOn(events, selected);
  const busy = busyMinutes(events, selected);

  return (
    <section className="card" aria-labelledby="cal-title">
      <div className="card-head">
        <h2 id="cal-title">
          {MONTHS[view.m]} {view.y}
        </h2>
        <div className="row tight">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Предыдущий месяц">‹</button>
          <button className="btn small" onClick={() => onSelect(today)}>Сегодня</button>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Следующий месяц">›</button>
        </div>
      </div>

      <div className="cal" role="grid" aria-label="Календарь месяца">
        {HEAD.map((h) => (
          <div key={h} className="cal-head small muted">{h}</div>
        ))}
        {grid.map((d) => {
          const inMonth = fromKey(d).getMonth() === view.m;
          const evs = eventsOn(events, d);
          const sched = habits.filter((h) => isScheduled(h, d));
          const done = sched.filter((h) => isDone(checkins, h.id, d)).length;
          const ratio = sched.length && d <= today ? done / sched.length : null;
          return (
            <button
              key={d}
              className={`cal-day ${inMonth ? '' : 'out'} ${d === today ? 'today' : ''} ${d === selected ? 'sel' : ''}`}
              onClick={() => onSelect(d)}
              aria-label={`${formatLongDate(d)}: событий ${evs.length}${ratio !== null ? `, привычки ${done} из ${sched.length}` : ''}`}
            >
              <span className="num">{fromKey(d).getDate()}</span>
              <span className="dots">
                {evs.slice(0, 3).map((e) => (
                  <i key={e.id} style={{ background: CATEGORY[e.category].color }} />
                ))}
              </span>
              {ratio !== null && <span className="habit-bar" style={{ ['--r' as string]: ratio }} title={`Привычки: ${done}/${sched.length}`} />}
            </button>
          );
        })}
      </div>

      <div className="day-panel">
        <div className="card-head">
          <div>
            <h3 className="cap">{formatLongDate(selected)}</h3>
            <p className="muted small">
              Занято {formatMinutes(busy)}
              {busy > 0 && ` · загрузка ${Math.round(Math.min(1, busy / BUSY_DAY_MINUTES) * 100)}%`}
            </p>
          </div>
          <button className="btn small" onClick={() => setAdding((v) => !v)}>
            {adding ? 'Отмена' : '+ Событие'}
          </button>
        </div>
        {adding && (
          <EventForm
            date={selected}
            onSubmit={(e) => {
              onAdd(e);
              setAdding(false);
            }}
          />
        )}
        <ul className="events">
          {dayEvents.map((e) => (
            <li key={e.id} style={{ borderLeftColor: CATEGORY[e.category].color }}>
              <span className="time">{e.start}</span>
              <span className="ev-title">{e.title}</span>
              <span className="muted small">{formatMinutes(e.minutes)} · {CATEGORY[e.category].label}</span>
              <button className="icon-btn" onClick={() => onDelete(e.id)} aria-label={`Удалить событие ${e.title}`}>×</button>
            </li>
          ))}
        </ul>
        {dayEvents.length === 0 && !adding && <p className="empty">Событий нет — свободный день.</p>}
        <OnThisDay date={selected} />
      </div>
    </section>
  );
}

function EventForm({ date, onSubmit }: { date: DateKey; onSubmit: (e: Omit<CalendarEvent, 'id'>) => void }) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('10:00');
  const [minutes, setMinutes] = useState(60);
  const [category, setCategory] = useState<EventCategory>('work');
  const valid = title.trim() && /^\d{2}:\d{2}$/.test(start) && minutes > 0;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit({ date, title: title.trim(), start, minutes, category });
      }}
    >
      <input placeholder="Название события" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      <div className="row">
        <label className="small">
          Начало
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="small">
          Минут
          <input type="number" min={5} max={720} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </label>
        <label className="small">
          Тип
          <select value={category} onChange={(e) => setCategory(e.target.value as EventCategory)}>
            {Object.entries(CATEGORY).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>
      </div>
      <button className="btn primary" disabled={!valid}>Добавить</button>
    </form>
  );
}

function OnThisDay({ date }: { date: DateKey }) {
  const [items, setItems] = useState<OnThisDayItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const d = fromKey(date);
    setItems(null);
    setFailed(false);
    loadOnThisDay(d.getMonth() + 1, d.getDate())
      .then((r) => alive && setItems(r))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [date]);

  return (
    <details className="otd">
      <summary className="small">📜 В этот день в истории (Википедия)</summary>
      {failed && <p className="muted small">Википедия недоступна — блок пропущен, остальное работает.</p>}
      {!failed && !items && <p className="muted small">Загрузка…</p>}
      <ul className="plain small">
        {items?.map((it) => (
          <li key={it.year + it.text}>
            <b>{it.year}</b> — {it.url ? <a href={it.url} target="_blank" rel="noreferrer">{it.text}</a> : it.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
