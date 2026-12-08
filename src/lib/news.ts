import { extractTopics } from './topics';
import type { Article } from './types';

/*
 * Источники новостей — бесплатные публичные API без ключей, с поддержкой CORS:
 *  - Hacker News через Algolia: https://hn.algolia.com/api
 *  - DEV Community (Forem):      https://developers.forem.com/api
 * Если сеть недоступна, используется public/sample-news.json (пример реального ответа).
 */

const HN_URL = 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=40';
const DEVTO_URL = 'https://dev.to/api/articles?top=2&per_page=40';
const CACHE_KEY = 'daypulse:news-cache:v1';
const CACHE_TTL_MS = 30 * 60 * 1000;

/** Для ссылок HN время чтения неизвестно — берём среднюю оценку. */
export const HN_DEFAULT_READING_MIN = 7;

interface HnHit {
  objectID: string;
  title?: string;
  url?: string | null;
  author?: string;
  points?: number | null;
  num_comments?: number | null;
  created_at_i?: number;
  story_text?: string | null;
}

interface DevtoArticle {
  id: number;
  title: string;
  url: string;
  user?: { name?: string };
  published_at: string;
  public_reactions_count?: number;
  positive_reactions_count?: number;
  comments_count?: number;
  reading_time_minutes?: number;
  tag_list?: string[] | string;
}

export function normalizeHn(hit: HnHit): Article | null {
  if (!hit.title) return null;
  const words = hit.story_text ? hit.story_text.replace(/<[^>]+>/g, ' ').split(/\s+/).length : 0;
  return {
    id: `hn-${hit.objectID}`,
    source: 'hn',
    title: hit.title,
    url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
    author: hit.author ?? '',
    publishedAt: (hit.created_at_i ?? 0) * 1000,
    points: hit.points ?? 0,
    comments: hit.num_comments ?? 0,
    readingMinutes: words ? Math.max(1, Math.round(words / 200)) : HN_DEFAULT_READING_MIN,
    tags: [],
    topics: extractTopics(hit.title),
  };
}

export function normalizeDevto(a: DevtoArticle): Article {
  const tags = Array.isArray(a.tag_list) ? a.tag_list : (a.tag_list ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  return {
    id: `devto-${a.id}`,
    source: 'devto',
    title: a.title,
    url: a.url,
    author: a.user?.name ?? '',
    publishedAt: Date.parse(a.published_at),
    points: a.public_reactions_count ?? a.positive_reactions_count ?? 0,
    comments: a.comments_count ?? 0,
    readingMinutes: a.reading_time_minutes ?? 5,
    tags,
    topics: extractTopics(a.title, tags),
  };
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

export interface NewsResult {
  articles: Article[];
  origin: 'live' | 'cache' | 'demo';
  errors: string[];
  fetchedAt: number;
}

function readCache(): NewsResult | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NewsResult;
    return Date.now() - parsed.fetchedAt < CACHE_TTL_MS ? { ...parsed, origin: 'cache' } : null;
  } catch {
    return null;
  }
}

export async function loadDemoNews(): Promise<NewsResult> {
  const data = await getJson<{ hn: HnHit[]; devto: DevtoArticle[]; savedAt: number }>(`${import.meta.env.BASE_URL}sample-news.json`);
  // Демо-данные «сдвигаются» во времени, чтобы свежесть работала так же, как на живых данных.
  const shift = Date.now() - data.savedAt;
  const articles = [
    ...data.hn.map(normalizeHn).filter((a): a is Article => a !== null),
    ...data.devto.map(normalizeDevto),
  ].map((a) => ({ ...a, publishedAt: a.publishedAt + shift }));
  return { articles, origin: 'demo', errors: [], fetchedAt: Date.now() };
}

/** Загружает живые новости (с кэшем на 30 минут). Если оба источника недоступны — демо-данные. */
export async function loadNews(force = false): Promise<NewsResult> {
  if (!force) {
    const cached = readCache();
    if (cached) return cached;
  }
  const errors: string[] = [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  const [hn, devto] = await Promise.all([
    getJson<{ hits: HnHit[] }>(HN_URL, ctrl.signal)
      .then((d) => d.hits.map(normalizeHn).filter((a): a is Article => a !== null))
      .catch((e: Error) => (errors.push(`Hacker News: ${e.message}`), [] as Article[])),
    getJson<DevtoArticle[]>(DEVTO_URL, ctrl.signal)
      .then((d) => d.map(normalizeDevto))
      .catch((e: Error) => (errors.push(`DEV: ${e.message}`), [] as Article[])),
  ]);
  clearTimeout(timer);
  const articles = [...hn, ...devto];
  if (!articles.length) {
    const demo = await loadDemoNews();
    return { ...demo, errors };
  }
  const result: NewsResult = { articles, origin: 'live', errors, fetchedAt: Date.now() };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(result));
  } catch {
    /* переполнение хранилища не критично */
  }
  return result;
}

/* ------------------------------------------------------------------ */
/*  «В этот день» — Википедия (ru), без ключа                          */
/* ------------------------------------------------------------------ */

export interface OnThisDayItem {
  year: number;
  text: string;
  url?: string;
}

export async function loadOnThisDay(month: number, day: number): Promise<OnThisDayItem[]> {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const key = `daypulse:otd:${mm}-${dd}`;
  const cached = sessionStorage.getItem(key);
  if (cached) return JSON.parse(cached) as OnThisDayItem[];
  const data = await getJson<{ events?: { year: number; text: string; pages?: { content_urls?: { desktop?: { page?: string } } }[] }[] }>(
    `https://api.wikimedia.org/feed/v1/wikipedia/ru/onthisday/events/${mm}/${dd}`,
  );
  const items = (data.events ?? [])
    .filter((e) => e.year > 1900)
    .sort((a, b) => b.year - a.year)
    .slice(0, 4)
    .map((e) => ({ year: e.year, text: e.text, url: e.pages?.[0]?.content_urls?.desktop?.page }));
  sessionStorage.setItem(key, JSON.stringify(items));
  return items;
}
