import { topicLabel, TOPIC_IDS } from './topics';
import type {
  AdaptationLogEntry,
  Article,
  DayContext,
  ModelState,
  ParamChange,
  RankedArticle,
  ScoreContribution,
  SignalKind,
  SourceId,
  TopicId,
  Weights,
} from './types';

/* ------------------------------------------------------------------ */
/*  Параметры и правила                                                */
/* ------------------------------------------------------------------ */

export const SOURCE_LABELS: Record<SourceId, string> = { hn: 'Hacker News', devto: 'DEV Community' };

/** Сила сигналов: насколько каждое действие сдвигает веса. */
export const SIGNAL_STRENGTH: Record<'open' | 'like' | 'hide', number> = {
  open: 0.5,
  like: 1,
  hide: -1,
};

export const LEARNING_RATE = 0.4;
/** Ежедневное «забывание»: отклонение от базовых весов умножается на это число каждый день. */
export const DAILY_RETENTION = 0.97;
export const TOPIC_LIMIT = 3;
export const SOURCE_LIMIT = 2;
export const GLOBAL_MIN = -1;
export const GLOBAL_MAX = 3;
/** Сколько статей в ленте выделяется под исследование новых тем. */
export const EXPLORATION_SLOTS = 2;
export const LOG_LIMIT = 200;

export function defaultWeights(): Weights {
  return {
    topics: Object.fromEntries(TOPIC_IDS.map((t) => [t, 0])) as Record<TopicId, number>,
    sources: { hn: 0, devto: 0 },
    freshness: 1,
    popularity: 0.6,
    shortOnBusy: 0.8,
    habitLink: 0.5,
  };
}

export function createModel(today: string, interests: TopicId[] = []): ModelState {
  const baseline = defaultWeights();
  for (const t of interests) baseline.topics[t] = 1;
  return {
    version: 1,
    baseline,
    weights: cloneWeights(baseline),
    log: interests.length
      ? [
          logEntry('onboarding', `Онбординг: выбраны интересы — ${interests.map(topicLabel).join(', ')}`,
            interests.map((t) => ({ param: `topic.${t}`, from: 0, to: 1 }))),
        ]
      : [],
    lastDecay: today,
    hidden: [],
    liked: [],
    opened: [],
  };
}

export function cloneWeights(w: Weights): Weights {
  return { ...w, topics: { ...w.topics }, sources: { ...w.sources } };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

/* ------------------------------------------------------------------ */
/*  Признаки статьи                                                    */
/* ------------------------------------------------------------------ */

export interface Features {
  /** Тема → вклад (1/√n, чтобы статья с тремя темами не перевешивала). */
  topics: Partial<Record<TopicId, number>>;
  source: SourceId;
  /** Свежесть: exp(−возраст/24 ч), 1 — только что, ~0.37 — сутки назад. */
  freshness: number;
  /** Популярность: перцентиль статьи среди статей своего источника в текущей выборке. */
  popularity: number;
  /** Короткость в занятый день: занятость × (+1 до 5 мин, +0.3 до 10 мин, −0.5 длиннее). */
  shortOnBusy: number;
  /** 1, если тема статьи связана с привычкой, запланированной на сегодня. */
  habitLink: number;
}

export function popularityPercentiles(articles: Article[]): Map<string, number> {
  const result = new Map<string, number>();
  const bySource = new Map<SourceId, Article[]>();
  for (const a of articles) bySource.set(a.source, [...(bySource.get(a.source) ?? []), a]);
  for (const list of bySource.values()) {
    const sorted = [...list].sort((a, b) => a.points - b.points);
    sorted.forEach((a, i) => result.set(a.id, sorted.length > 1 ? i / (sorted.length - 1) : 0.5));
  }
  return result;
}

export function featuresOf(article: Article, ctx: DayContext, popularity: number): Features {
  const n = article.topics.length;
  const topics: Partial<Record<TopicId, number>> = {};
  for (const t of article.topics) topics[t] = 1 / Math.sqrt(n);
  const ageHours = Math.max(0, (ctx.now - article.publishedAt) / 3_600_000);
  const lengthFactor = article.readingMinutes <= 5 ? 1 : article.readingMinutes <= 10 ? 0.3 : -0.5;
  return {
    topics,
    source: article.source,
    freshness: Math.exp(-ageHours / 24),
    popularity,
    shortOnBusy: ctx.busyness * lengthFactor,
    habitLink: article.topics.some((t) => ctx.habitTopics.includes(t)) ? 1 : 0,
  };
}

/* ------------------------------------------------------------------ */
/*  Ранжирование                                                       */
/* ------------------------------------------------------------------ */

export function scoreFeatures(w: Weights, f: Features): { score: number; contributions: ScoreContribution[] } {
  const contributions: ScoreContribution[] = [];
  for (const [t, x] of Object.entries(f.topics) as [TopicId, number][]) {
    contributions.push({ label: `Тема: ${topicLabel(t)}`, value: w.topics[t] * x });
  }
  contributions.push({ label: `Источник: ${SOURCE_LABELS[f.source]}`, value: w.sources[f.source] });
  contributions.push({ label: 'Свежесть', value: w.freshness * f.freshness });
  contributions.push({ label: 'Популярность в источнике', value: w.popularity * f.popularity });
  if (f.shortOnBusy !== 0) contributions.push({ label: 'Длина с учётом занятости дня', value: w.shortOnBusy * f.shortOnBusy });
  if (f.habitLink) contributions.push({ label: 'Связь с привычкой на сегодня', value: w.habitLink * f.habitLink });
  const score = contributions.reduce((s, c) => s + c.value, 0);
  return { score, contributions: contributions.filter((c) => Math.abs(c.value) > 0.0005) };
}

/**
 * Ранжирует ленту. Скрытые статьи убираются. Кроме лучших по счёту статей,
 * EXPLORATION_SLOTS мест отдаются статьям по темам, о которых модель ещё ничего не знает
 * (|вес| < 0.25), — чтобы лента не замыкалась в «пузыре».
 */
export function rankFeed(model: ModelState, articles: Article[], ctx: DayContext, size = 20): RankedArticle[] {
  const hidden = new Set(model.hidden);
  const visible = articles.filter((a) => !hidden.has(a.id));
  const pop = popularityPercentiles(visible);
  const scored = visible
    .map((article) => {
      const { score, contributions } = scoreFeatures(model.weights, featuresOf(article, ctx, pop.get(article.id) ?? 0.5));
      return { article, score, contributions, exploration: false };
    })
    .sort((a, b) => b.score - a.score);

  const mainCount = Math.max(0, size - EXPLORATION_SLOTS);
  const main = scored.slice(0, mainCount);
  const rest = scored.slice(mainCount);
  const isUnexplored = (r: RankedArticle) =>
    r.article.topics.length > 0 && r.article.topics.every((t) => Math.abs(model.weights.topics[t]) < 0.25);
  const explore = rest
    .filter(isUnexplored)
    .sort((a, b) => b.article.publishedAt - a.article.publishedAt)
    .slice(0, EXPLORATION_SLOTS)
    .map((r) => ({ ...r, exploration: true }));
  const filler = rest.filter((r) => !explore.some((e) => e.article.id === r.article.id));
  const result = [...main];
  // Исследовательские статьи вставляются на 4-ю и 9-ю позиции, чтобы их было видно.
  const slots = [3, 8];
  explore.forEach((e, i) => result.splice(Math.min(slots[i], result.length), 0, e));
  while (result.length < size && filler.length) result.push(filler.shift()!);
  return result.slice(0, size);
}

/* ------------------------------------------------------------------ */
/*  Обучение на сигналах пользователя                                  */
/* ------------------------------------------------------------------ */

function logEntry(kind: SignalKind, reason: string, changes: ParamChange[]): AdaptationLogEntry {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    kind,
    reason,
    changes: changes.map((c) => ({ ...c, from: round(c.from), to: round(c.to) })),
  };
}

function pushLog(model: ModelState, entry: AdaptationLogEntry): AdaptationLogEntry[] {
  return [entry, ...model.log].slice(0, LOG_LIMIT);
}

const GLOBAL_KEYS = ['freshness', 'popularity', 'shortOnBusy', 'habitLink'] as const;
type GlobalKey = (typeof GLOBAL_KEYS)[number];

export const PARAM_LABELS: Record<string, string> = {
  freshness: 'Вес свежести',
  popularity: 'Вес популярности',
  shortOnBusy: 'Короткие статьи в занятый день',
  habitLink: 'Связь с привычками',
  ...Object.fromEntries(TOPIC_IDS.map((t) => [`topic.${t}`, `Тема: ${topicLabel(t)}`])),
  'source.hn': `Источник: ${SOURCE_LABELS.hn}`,
  'source.devto': `Источник: ${SOURCE_LABELS.devto}`,
};

const SIGNAL_TEXT: Record<'open' | 'like' | 'hide', string> = {
  open: 'Открыта статья',
  like: '👍 Интересно',
  hide: '👎 Скрыта статья',
};

/**
 * Обновление весов после действия со статьёй (онлайн-обучение, как у перцептрона):
 *  - тема:      w_t += η · s · x_t                       (ограничено ±3)
 *  - источник:  w_src += η · s · 0.5                     (ограничено ±2)
 *  - общие веса (свежесть, популярность, короткость, привычки):
 *               w_g += η · s · 0.5 · (x_g − среднее x_g по текущей ленте)   (ограничено −1…3)
 *    Сравнение со средним по ленте отвечает на вопрос «чем эта статья отличалась от остальных?»:
 *    если пользователь лайкает старые статьи, вес свежести снижается, а не растёт.
 * s — сила сигнала: открыть +0.5, интересно +1, скрыть −1.
 */
export function applySignal(
  model: ModelState,
  kind: 'open' | 'like' | 'hide',
  article: Article,
  feed: Article[],
  ctx: DayContext,
): ModelState {
  const s = SIGNAL_STRENGTH[kind];
  const pop = popularityPercentiles(feed.length ? feed : [article]);
  const f = featuresOf(article, ctx, pop.get(article.id) ?? 0.5);
  const feedFeatures = (feed.length ? feed : [article]).map((a) => featuresOf(a, ctx, pop.get(a.id) ?? 0.5));
  const mean = (k: GlobalKey) => feedFeatures.reduce((sum, x) => sum + x[k], 0) / feedFeatures.length;

  const w = cloneWeights(model.weights);
  const changes: ParamChange[] = [];

  for (const [t, x] of Object.entries(f.topics) as [TopicId, number][]) {
    const from = w.topics[t];
    w.topics[t] = clamp(from + LEARNING_RATE * s * x, -TOPIC_LIMIT, TOPIC_LIMIT);
    changes.push({ param: `topic.${t}`, from, to: w.topics[t] });
  }
  {
    const from = w.sources[f.source];
    w.sources[f.source] = clamp(from + LEARNING_RATE * s * 0.5, -SOURCE_LIMIT, SOURCE_LIMIT);
    changes.push({ param: `source.${f.source}`, from, to: w.sources[f.source] });
  }
  for (const k of GLOBAL_KEYS) {
    const delta = LEARNING_RATE * s * 0.5 * (f[k] - mean(k));
    if (Math.abs(delta) < 0.005) continue;
    const from = w[k];
    w[k] = clamp(from + delta, GLOBAL_MIN, GLOBAL_MAX);
    changes.push({ param: k, from, to: w[k] });
  }

  const listKey = kind === 'like' ? 'liked' : kind === 'hide' ? 'hidden' : 'opened';
  const list = model[listKey].includes(article.id) ? model[listKey] : [...model[listKey], article.id].slice(-500);
  const meaningful = changes.filter((c) => Math.abs(c.to - c.from) >= 0.0005);

  return {
    ...model,
    weights: w,
    [listKey]: list,
    log: pushLog(model, logEntry(kind, `${SIGNAL_TEXT[kind]}: «${article.title}»`, meaningful)),
  };
}

/** «Больше не показывать тему»: жёсткое правило — вес темы сразу ставится в минимум. */
export function muteTopic(model: ModelState, topic: TopicId): ModelState {
  const w = cloneWeights(model.weights);
  const from = w.topics[topic];
  w.topics[topic] = -TOPIC_LIMIT;
  return {
    ...model,
    weights: w,
    log: pushLog(model, logEntry('mute', `Тема отключена: ${topicLabel(topic)}`, [{ param: `topic.${topic}`, from, to: -TOPIC_LIMIT }])),
  };
}

/**
 * Забывание: каждый прошедший день отклонение весов от базовых уменьшается в DAILY_RETENTION раз.
 * Так старые интересы постепенно ослабевают, если пользователь перестал на них реагировать.
 */
export function applyDecay(model: ModelState, today: string, days: number): ModelState {
  if (days <= 0) return model;
  const factor = DAILY_RETENTION ** days;
  const w = cloneWeights(model.weights);
  const b = model.baseline;
  const changes: ParamChange[] = [];
  const decay = (param: string, from: number, base: number) => {
    const to = base + (from - base) * factor;
    if (Math.abs(to - from) >= 0.001) changes.push({ param, from, to });
    return to;
  };
  for (const t of TOPIC_IDS) w.topics[t] = decay(`topic.${t}`, w.topics[t], b.topics[t]);
  for (const s of Object.keys(w.sources) as SourceId[]) w.sources[s] = decay(`source.${s}`, w.sources[s], b.sources[s]);
  for (const k of GLOBAL_KEYS) w[k] = decay(k, w[k], b[k]);
  return {
    ...model,
    weights: w,
    lastDecay: today,
    log: changes.length
      ? pushLog(model, logEntry('decay', `Забывание за ${days} дн.: отклонения от начальных весов × ${factor.toFixed(3)}`, changes))
      : model.log,
  };
}

/** Сброс адаптации: веса возвращаются к начальным (после онбординга), действия забываются. */
export function resetAdaptation(model: ModelState, today: string): ModelState {
  const changes = diffWeights(model.weights, model.baseline);
  return {
    ...model,
    weights: cloneWeights(model.baseline),
    hidden: [],
    liked: [],
    opened: [],
    lastDecay: today,
    log: pushLog(model, logEntry('reset', 'Адаптация сброшена пользователем', changes)),
  };
}

/** Плоский список параметров для таблицы «начальное → текущее». */
export function flattenWeights(w: Weights): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of TOPIC_IDS) out[`topic.${t}`] = w.topics[t];
  for (const [s, v] of Object.entries(w.sources)) out[`source.${s}`] = v;
  for (const k of GLOBAL_KEYS) out[k] = w[k];
  return out;
}

export function diffWeights(from: Weights, to: Weights): ParamChange[] {
  const a = flattenWeights(from);
  const b = flattenWeights(to);
  return Object.keys(a)
    .filter((k) => Math.abs(a[k] - b[k]) >= 0.0005)
    .map((k) => ({ param: k, from: a[k], to: b[k] }));
}
