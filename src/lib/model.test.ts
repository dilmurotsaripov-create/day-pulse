import { describe, expect, it } from 'vitest';
import {
  applyDecay,
  applySignal,
  createModel,
  DAILY_RETENTION,
  EXPLORATION_SLOTS,
  muteTopic,
  rankFeed,
  resetAdaptation,
  TOPIC_LIMIT,
} from './model';
import type { Article, DayContext, TopicId } from './types';

const NOW = Date.UTC(2026, 11, 8, 12);
const ctx = (over: Partial<DayContext> = {}): DayContext => ({ busyness: 0, busyMinutes: 0, habitTopics: [], now: NOW, ...over });

let n = 0;
function art(topics: TopicId[], over: Partial<Article> = {}): Article {
  n++;
  return {
    id: `a${n}`,
    source: 'hn',
    title: `Article ${n}`,
    url: 'https://example.com',
    author: 'x',
    publishedAt: NOW - 3_600_000,
    points: 10,
    comments: 0,
    readingMinutes: 7,
    tags: [],
    topics,
    ...over,
  };
}

describe('онбординг и базовые веса', () => {
  it('выбранные интересы получают вес 1 и попадают в журнал', () => {
    const m = createModel('2026-12-08', ['ai', 'mobile']);
    expect(m.baseline.topics.ai).toBe(1);
    expect(m.weights.topics.mobile).toBe(1);
    expect(m.weights.topics.web).toBe(0);
    expect(m.log[0].kind).toBe('onboarding');
  });
});

describe('обучение на сигналах', () => {
  it('«Интересно» повышает вес темы статьи на η·x', () => {
    const a = art(['ai']);
    const m = applySignal(createModel('2026-12-08'), 'like', a, [a, art(['web'])], ctx());
    expect(m.weights.topics.ai).toBeCloseTo(0.4);
    expect(m.liked).toContain(a.id);
    expect(m.log[0].changes.some((c) => c.param === 'topic.ai' && c.to > c.from)).toBe(true);
  });

  it('«Скрыть» понижает вес темы и убирает статью из ленты', () => {
    const a = art(['security']);
    const b = art(['web']);
    const m = applySignal(createModel('2026-12-08'), 'hide', a, [a, b], ctx());
    expect(m.weights.topics.security).toBeLessThan(0);
    const feed = rankFeed(m, [a, b], ctx());
    expect(feed.map((r) => r.article.id)).not.toContain(a.id);
  });

  it('веса темы ограничены ±TOPIC_LIMIT', () => {
    const a = art(['ai']);
    let m = createModel('2026-12-08');
    for (let i = 0; i < 30; i++) m = applySignal(m, 'like', a, [a], ctx());
    expect(m.weights.topics.ai).toBe(TOPIC_LIMIT);
  });

  it('лайк старой статьи снижает вес свежести (сравнение со средним по ленте)', () => {
    const old = art(['web'], { publishedAt: NOW - 72 * 3_600_000 });
    const fresh = [art(['ai']), art(['ai']), art(['ai'])];
    const m = applySignal(createModel('2026-12-08'), 'like', old, [old, ...fresh], ctx());
    expect(m.weights.freshness).toBeLessThan(1);
  });

  it('лайк короткой статьи в занятый день усиливает вес «коротких статей»', () => {
    const short = art(['web'], { readingMinutes: 3 });
    const long = [art(['ai'], { readingMinutes: 20 }), art(['ai'], { readingMinutes: 15 })];
    const m = applySignal(createModel('2026-12-08'), 'like', short, [short, ...long], ctx({ busyness: 1 }));
    expect(m.weights.shortOnBusy).toBeGreaterThan(0.8);
  });

  it('отключение темы ставит минимальный вес', () => {
    const m = muteTopic(createModel('2026-12-08'), 'gamedev');
    expect(m.weights.topics.gamedev).toBe(-TOPIC_LIMIT);
  });
});

describe('ранжирование', () => {
  it('статьи интересной темы оказываются выше', () => {
    const m = createModel('2026-12-08', ['mobile']);
    const a = art(['web']);
    const b = art(['mobile']);
    expect(rankFeed(m, [a, b], ctx())[0].article.id).toBe(b.id);
  });

  it('в занятый день короткая статья обгоняет длинную при прочих равных', () => {
    const m = createModel('2026-12-08');
    const long = art(['web'], { readingMinutes: 25 });
    const short = art(['web'], { readingMinutes: 3 });
    expect(rankFeed(m, [long, short], ctx({ busyness: 1 }))[0].article.id).toBe(short.id);
    expect(rankFeed(m, [long, short], ctx({ busyness: 0 }))[0].contributions.find((c) => c.label.startsWith('Длина'))).toBeUndefined();
  });

  it('статья по теме привычки на сегодня получает бонус', () => {
    const m = createModel('2026-12-08');
    const a = art(['web']);
    const b = art(['backend']);
    const top = rankFeed(m, [a, b], ctx({ habitTopics: ['backend'] }))[0];
    expect(top.article.id).toBe(b.id);
    expect(top.contributions.some((c) => c.label.includes('привычк'))).toBe(true);
  });

  it('добавляет статьи для исследования неизвестных тем', () => {
    const m = createModel('2026-12-08', ['ai']);
    const liked = Array.from({ length: 25 }, () => art(['ai']));
    const unknown = Array.from({ length: 5 }, () => art(['science'], { publishedAt: NOW - 50 * 3_600_000 }));
    const feed = rankFeed(m, [...liked, ...unknown], ctx(), 20);
    expect(feed).toHaveLength(20);
    expect(feed.filter((r) => r.exploration)).toHaveLength(EXPLORATION_SLOTS);
  });
});

describe('забывание и сброс', () => {
  it('забывание приближает веса к базовым', () => {
    const a = art(['ai']);
    let m = applySignal(createModel('2026-12-01'), 'like', a, [a], ctx());
    const before = m.weights.topics.ai;
    m = applyDecay(m, '2026-12-08', 7);
    expect(m.weights.topics.ai).toBeCloseTo(before * DAILY_RETENTION ** 7);
    expect(m.lastDecay).toBe('2026-12-08');
    expect(m.log[0].kind).toBe('decay');
  });

  it('сброс возвращает веса к начальным (после онбординга) и очищает скрытые статьи', () => {
    const a = art(['ai']);
    let m = createModel('2026-12-08', ['mobile']);
    m = applySignal(m, 'hide', a, [a], ctx());
    m = resetAdaptation(m, '2026-12-08');
    expect(m.weights).toEqual(m.baseline);
    expect(m.hidden).toHaveLength(0);
    expect(m.log[0].kind).toBe('reset');
  });
});
