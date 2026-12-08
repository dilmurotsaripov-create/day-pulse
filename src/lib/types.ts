// Общие типы приложения «День в фокусе».

export type TopicId =
  | 'ai'
  | 'web'
  | 'mobile'
  | 'backend'
  | 'devops'
  | 'security'
  | 'data'
  | 'career'
  | 'science'
  | 'startups'
  | 'gamedev'
  | 'hardware';

export type SourceId = 'hn' | 'devto';

/** Дата в локальном часовом поясе в формате YYYY-MM-DD. */
export type DateKey = string;

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  /** Дни недели, в которые привычка запланирована: 0 = воскресенье … 6 = суббота. */
  days: number[];
  /** Тема новостей, связанная с привычкой (например, «Учить Go» → backend). */
  topic?: TopicId;
  createdAt: DateKey;
}

export type EventCategory = 'work' | 'study' | 'sport' | 'personal';

export interface CalendarEvent {
  id: string;
  date: DateKey;
  title: string;
  /** Время начала в формате HH:MM. */
  start: string;
  /** Длительность в минутах. */
  minutes: number;
  category: EventCategory;
}

export interface Article {
  id: string;
  source: SourceId;
  title: string;
  url: string;
  author: string;
  /** Unix-время публикации в миллисекундах. */
  publishedAt: number;
  /** Очки HN или реакции DEV — «сырая» популярность. */
  points: number;
  comments: number;
  /** Оценка времени чтения в минутах. */
  readingMinutes: number;
  /** Теги из источника (для DEV) — используются при определении тем. */
  tags: string[];
  topics: TopicId[];
}

/** Веса модели ранжирования новостей. */
export interface Weights {
  topics: Record<TopicId, number>;
  sources: Record<SourceId, number>;
  /** Вес свежести статьи. */
  freshness: number;
  /** Вес популярности внутри своего источника. */
  popularity: number;
  /** Насколько короткие статьи поднимаются в занятый день. */
  shortOnBusy: number;
  /** Насколько поднимаются статьи по темам привычек, запланированных на сегодня. */
  habitLink: number;
}

export type SignalKind = 'open' | 'like' | 'hide' | 'mute' | 'onboarding' | 'decay' | 'reset';

export interface ParamChange {
  param: string;
  from: number;
  to: number;
}

export interface AdaptationLogEntry {
  id: string;
  at: number;
  kind: SignalKind;
  /** Человекочитаемое описание: какое действие или какие данные вызвали изменение. */
  reason: string;
  changes: ParamChange[];
}

export interface ModelState {
  version: 1;
  /** Начальные параметры (после онбординга). К ним возвращает «Сбросить адаптацию». */
  baseline: Weights;
  weights: Weights;
  log: AdaptationLogEntry[];
  /** Последний день, для которого применялось «забывание». */
  lastDecay: DateKey;
  hidden: string[];
  liked: string[];
  opened: string[];
}

export interface DataState {
  version: 1;
  habits: Habit[];
  /** habitId → список дат, когда привычка выполнена. */
  checkins: Record<string, DateKey[]>;
  events: CalendarEvent[];
  onboarded: boolean;
  newsMode: 'live' | 'demo';
}

export interface ScoreContribution {
  label: string;
  value: number;
}

export interface RankedArticle {
  article: Article;
  score: number;
  contributions: ScoreContribution[];
  /** Статья добавлена ради исследования новых тем, а не из-за высокого счёта. */
  exploration: boolean;
}

/** Контекст дня, влияющий на ранжирование. */
export interface DayContext {
  /** Занятость сегодня по календарю, 0..1 (6+ часов событий = 1). */
  busyness: number;
  busyMinutes: number;
  /** Темы привычек, запланированных на сегодня. */
  habitTopics: TopicId[];
  now: number;
}
