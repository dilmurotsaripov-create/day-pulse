import { describe, expect, it } from 'vitest';
import { addDays, busyness, monthGrid, weekday } from './dates';
import { buildDemoData } from './demo';
import { habitRisk, sortHabitsForDay, streak } from './habits';
import { extractTopics } from './topics';
import type { Habit } from './types';

const TODAY = '2026-12-09'; // среда

describe('привычки', () => {
  const daily: Habit = { id: 'h', name: 'Читать', emoji: '📚', days: [0, 1, 2, 3, 4, 5, 6], createdAt: '2026-11-01' };

  it('серия считает дни подряд и не обрывается невыполненным сегодня', () => {
    const checkins = { h: [addDays(TODAY, -1), addDays(TODAY, -2), addDays(TODAY, -3), addDays(TODAY, -5)] };
    expect(streak(daily, checkins, TODAY)).toBe(3);
    expect(streak(daily, { h: [...checkins.h, TODAY] }, TODAY)).toBe(4);
  });

  it('риск пропуска считается по тому же дню недели', () => {
    // Все прошлые среды пропущены, остальные дни выполнены.
    const done: string[] = [];
    for (let i = 1; i <= 38; i++) {
      const d = addDays(TODAY, -i);
      if (weekday(d) !== 3) done.push(d);
    }
    const risk = habitRisk(daily, { h: done }, TODAY);
    expect(risk.samples).toBe(5); // среды с 4.11 по 2.12
    expect(risk.doneSamples).toBe(0);
    expect(risk.probability).toBeCloseTo(1 / 7);
    expect(risk.atRisk).toBe(true);
    expect(habitRisk(daily, { h: done }, addDays(TODAY, 1)).atRisk).toBe(false);
  });

  it('в демо-данных «Спорт» сегодня в зоне риска и стоит первым', () => {
    const data = buildDemoData(TODAY);
    const sport = data.habits.find((h) => h.id === 'h-sport')!;
    expect(habitRisk(sport, data.checkins, TODAY).atRisk).toBe(true);
    expect(sortHabitsForDay(data.habits, data.checkins, TODAY)[0].id).toBe('h-sport');
  });
});

describe('календарь', () => {
  it('сетка месяца начинается с понедельника и содержит 42 дня', () => {
    const grid = monthGrid(2026, 11);
    expect(grid).toHaveLength(42);
    expect(weekday(grid[0])).toBe(1);
    expect(grid).toContain('2026-12-31');
  });

  it('занятость дня = минуты событий / 360, не больше 1', () => {
    const events = [
      { id: '1', date: TODAY, title: 'a', start: '10:00', minutes: 180, category: 'work' as const },
      { id: '2', date: TODAY, title: 'b', start: '14:00', minutes: 300, category: 'work' as const },
    ];
    expect(busyness(events.slice(0, 1), TODAY)).toBeCloseTo(0.5);
    expect(busyness(events, TODAY)).toBe(1);
  });
});

describe('темы статей', () => {
  it('находит темы по словам и тегам', () => {
    expect(extractTopics('Show HN: A tiny LLM inference server in Rust')).toEqual(expect.arrayContaining(['ai', 'backend']));
    expect(extractTopics('Building apps', ['flutter', 'dart'])).toEqual(['mobile']);
  });

  it('не путает «go» внутри других слов', () => {
    expect(extractTopics('Google announces new algorithm')).not.toContain('backend');
    expect(extractTopics('Why I switched to Go')).toContain('backend');
  });
});
