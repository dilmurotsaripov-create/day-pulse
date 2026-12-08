import { addDays, weekday } from './dates';
import type { CalendarEvent, DataState, DateKey, Habit } from './types';

/**
 * Демо-данные для быстрой проверки: 4 привычки с историей за 5 недель и события календаря.
 * История построена так, чтобы адаптация была видна сразу:
 *  - «Спорт» почти всегда пропускается в тот же день недели, что и сегодня → сегодня он в «зоне риска»;
 *  - сегодня в календаре много встреч → лента поднимает короткие статьи.
 */
export function buildDemoData(today: DateKey): DataState {
  const created = addDays(today, -35);
  // «Трудный» день недели для спорта — тот же, что сегодня, чтобы зона риска была видна в любой день проверки.
  const hardDay = weekday(today);
  const sportDays = [...new Set([hardDay, (hardDay + 2) % 7, (hardDay + 4) % 7])];
  const habits: Habit[] = [
    { id: 'h-sport', name: 'Спорт 30 минут', emoji: '🏃', days: sportDays, createdAt: created },
    { id: 'h-go', name: 'Учить Go', emoji: '🐹', days: [1, 2, 3, 4, 5], topic: 'backend', createdAt: created },
    { id: 'h-read', name: 'Читать 20 страниц', emoji: '📚', days: [0, 1, 2, 3, 4, 5, 6], topic: 'science', createdAt: created },
    { id: 'h-ai', name: 'Разобрать статью по AI', emoji: '🤖', days: [2, 4, 6], topic: 'ai', createdAt: created },
  ];

  // Детерминированный «шум», чтобы демо выглядело одинаково при каждом запуске.
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

  const checkins: Record<string, DateKey[]> = {};
  for (const h of habits) checkins[h.id] = [];
  for (let i = 35; i >= 1; i--) {
    const d = addDays(today, -i);
    const wd = weekday(d);
    for (const h of habits) {
      if (!h.days.includes(wd)) continue;
      let p = 0.8;
      if (h.id === 'h-sport' && wd === hardDay) p = 0.15; // в этот день недели спорт обычно срывается
      if (h.id === 'h-read' && (wd === 0 || wd === 6)) p = 0.95;
      if (h.id === 'h-go' && wd === 5) p = 0.35;
      if (rnd() < p) checkins[h.id].push(d);
    }
  }

  const ev = (date: DateKey, start: string, minutes: number, title: string, category: CalendarEvent['category']): CalendarEvent => ({
    id: `e-${date}-${start}-${title.length}`,
    date,
    start,
    minutes,
    title,
    category,
  });
  const events: CalendarEvent[] = [
    ev(today, '09:30', 60, 'Планёрка команды', 'work'),
    ev(today, '11:00', 120, 'Ревью архитектуры', 'work'),
    ev(today, '14:00', 90, 'Созвон с заказчиком', 'work'),
    ev(today, '19:00', 60, 'Тренировка', 'sport'),
    ev(addDays(today, 1), '10:00', 60, 'Курс по Go: модуль 4', 'study'),
    ev(addDays(today, 2), '18:30', 90, 'Встреча с друзьями', 'personal'),
    ev(addDays(today, 3), '09:00', 240, 'Хакатон', 'work'),
    ev(addDays(today, -1), '10:00', 45, 'Стоматолог', 'personal'),
    ev(addDays(today, -2), '15:00', 60, 'Митап по Flutter', 'study'),
  ];

  return { version: 1, habits, checkins, events, onboarded: true, newsMode: 'live' };
}
