import type { CalendarEvent, DateKey } from './types';

export function toKey(d: Date): DateKey {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: DateKey, n: number): DateKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** Количество календарных дней от a до b (b − a). */
export function daysBetween(a: DateKey, b: DateKey): number {
  const ms = fromKey(b).getTime() - fromKey(a).getTime();
  return Math.round(ms / 86_400_000);
}

export function weekday(key: DateKey): number {
  return fromKey(key).getDay();
}

export const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const WEEKDAYS_GENITIVE = ['воскресеньям', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам'];
export const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

/** Сетка месяца: 6 недель по 7 дней, неделя начинается с понедельника. */
export function monthGrid(year: number, month: number): DateKey[] {
  const first = new Date(year, month, 1);
  const shift = (first.getDay() + 6) % 7; // понедельник = 0
  const start = new Date(year, month, 1 - shift);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return toKey(d);
  });
}

export function formatLongDate(key: DateKey): string {
  return fromKey(key).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function eventsOn(events: CalendarEvent[], date: DateKey): CalendarEvent[] {
  return events.filter((e) => e.date === date).sort((a, b) => a.start.localeCompare(b.start));
}

/** 6 часов событий и больше считаем полностью занятым днём. */
export const BUSY_DAY_MINUTES = 360;

export function busyMinutes(events: CalendarEvent[], date: DateKey): number {
  return eventsOn(events, date).reduce((sum, e) => sum + e.minutes, 0);
}

export function busyness(events: CalendarEvent[], date: DateKey): number {
  return Math.min(1, busyMinutes(events, date) / BUSY_DAY_MINUTES);
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h} ч ${m} мин`;
  if (h) return `${h} ч`;
  return `${m} мин`;
}
