import { addDays, daysBetween, weekday, WEEKDAYS_GENITIVE } from './dates';
import type { DateKey, Habit } from './types';

export function isScheduled(habit: Habit, date: DateKey): boolean {
  return habit.days.includes(weekday(date)) && date >= habit.createdAt;
}

export function isDone(checkins: Record<string, DateKey[]>, habitId: string, date: DateKey): boolean {
  return (checkins[habitId] ?? []).includes(date);
}

/**
 * Серия: сколько запланированных дней подряд привычка выполнена, считая назад от today.
 * Невыполненный сегодняшний день серию не обрывает — день ещё не закончился.
 */
export function streak(habit: Habit, checkins: Record<string, DateKey[]>, today: DateKey): number {
  const done = new Set(checkins[habit.id] ?? []);
  let count = 0;
  let d = today;
  for (let i = 0; i < 366 && d >= habit.createdAt; i++, d = addDays(d, -1)) {
    if (!habit.days.includes(weekday(d))) continue;
    if (done.has(d)) count++;
    else if (d !== today) break;
  }
  return count;
}

export interface HabitRisk {
  /** Оценка вероятности выполнить привычку в этот день недели (0..1). */
  probability: number;
  /** Сколько прошлых запланированных дней с таким же днём недели учтено. */
  samples: number;
  doneSamples: number;
  atRisk: boolean;
  explanation: string;
}

/**
 * Адаптивная оценка риска пропуска по истории отметок.
 * Для дня недели целевой даты берём все прошлые запланированные дни с тем же днём недели
 * и считаем сглаженную долю выполнения (априорно Beta(1,1)): p = (done + 1) / (n + 2).
 * «Зона риска»: p < 0.5 и есть хотя бы 2 наблюдения — тогда привычка поднимается наверх.
 */
export function habitRisk(habit: Habit, checkins: Record<string, DateKey[]>, date: DateKey): HabitRisk {
  const wd = weekday(date);
  const done = new Set(checkins[habit.id] ?? []);
  let n = 0;
  let k = 0;
  const span = Math.min(daysBetween(habit.createdAt, date), 180);
  for (let i = 1; i <= span; i++) {
    const d = addDays(date, -i);
    if (weekday(d) !== wd || !habit.days.includes(wd)) continue;
    n++;
    if (done.has(d)) k++;
  }
  const probability = (k + 1) / (n + 2);
  const atRisk = n >= 2 && probability < 0.5;
  const explanation =
    n === 0
      ? 'Пока нет истории по этому дню недели'
      : `По ${WEEKDAYS_GENITIVE[wd]} выполнено ${k} из ${n} → вероятность ${Math.round(probability * 100)}%`;
  return { probability, samples: n, doneSamples: k, atRisk, explanation };
}

/** Порядок привычек на день: сначала невыполненные из зоны риска, затем остальные невыполненные, затем выполненные. */
export function sortHabitsForDay(habits: Habit[], checkins: Record<string, DateKey[]>, date: DateKey): Habit[] {
  const rank = (h: Habit) => {
    if (isDone(checkins, h.id, date)) return 2;
    return habitRisk(h, checkins, date).atRisk ? 0 : 1;
  };
  return [...habits].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
