import { useState } from 'react';
import { formatMinutes } from '../lib/dates';
import { SOURCE_LABELS } from '../lib/model';
import type { NewsResult } from '../lib/news';
import { topicLabel } from '../lib/topics';
import type { Article, DayContext, RankedArticle, TopicId } from '../lib/types';

interface Props {
  feed: RankedArticle[];
  ctx: DayContext;
  news: NewsResult | null;
  loading: boolean;
  mode: 'live' | 'demo';
  liked: string[];
  onModeChange: (m: 'live' | 'demo') => void;
  onRefresh: () => void;
  onSignal: (kind: 'open' | 'like' | 'hide', a: Article) => void;
  onMute: (t: TopicId) => void;
}

function timeAgo(ms: number, now: number): string {
  const h = Math.max(0, Math.round((now - ms) / 3_600_000));
  if (h < 1) return 'только что';
  if (h < 24) return `${h} ч назад`;
  return `${Math.round(h / 24)} дн назад`;
}

const ORIGIN_TEXT = { live: 'живые данные', cache: 'кэш, до 30 мин', demo: 'демо-данные (офлайн)' };

export function NewsPanel({ feed, ctx, news, loading, mode, liked, onModeChange, onRefresh, onSignal, onMute }: Props) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="card news" aria-labelledby="news-title">
      <div className="card-head">
        <div>
          <h2 id="news-title">Новости для вас</h2>
          <p className="muted small">
            {news ? `${news.articles.length} статей · ${ORIGIN_TEXT[news.origin]}` : 'загрузка…'}
          </p>
        </div>
        <div className="row tight">
          <select value={mode} onChange={(e) => onModeChange(e.target.value as 'live' | 'demo')} aria-label="Источник данных">
            <option value="live">Живые API</option>
            <option value="demo">Демо (офлайн)</option>
          </select>
          <button className="icon-btn" onClick={onRefresh} disabled={loading} aria-label="Обновить ленту" title="Обновить">
            {loading ? '…' : '↻'}
          </button>
        </div>
      </div>

      <div className="context">
        <div>
          <b>Контекст дня:</b> занято {formatMinutes(ctx.busyMinutes)} ({Math.round(ctx.busyness * 100)}%)
          {ctx.busyness >= 0.5 ? ' → поднимаю короткие статьи' : ' → длина статей почти не влияет'}
        </div>
        {ctx.habitTopics.length > 0 && (
          <div>
            <b>Привычки на сегодня:</b> {ctx.habitTopics.map(topicLabel).join(', ')} → статьи по этим темам выше
          </div>
        )}
      </div>

      {news?.errors.length ? (
        <p className="warn small">Часть источников недоступна: {news.errors.join('; ')}</p>
      ) : null}

      <ol className="feed">
        {feed.map((r, i) => {
          const a = r.article;
          const isOpen = open === a.id;
          return (
            <li key={a.id} className={`article ${r.exploration ? 'explore' : ''}`}>
              <div className="rank">{i + 1}</div>
              <div className="article-body">
                {r.exploration && <div className="badge">🔍 Новое для вас — модель изучает ваш интерес</div>}
                <a className="article-title" href={a.url} target="_blank" rel="noreferrer" onClick={() => onSignal('open', a)}>
                  {a.title}
                </a>
                <div className="meta small muted">
                  {SOURCE_LABELS[a.source]} · {timeAgo(a.publishedAt, ctx.now)} · ⏱ {a.readingMinutes} мин · ▲ {a.points}
                </div>
                <div className="topics">
                  {a.topics.map((t) => (
                    <span key={t} className="tag">
                      {topicLabel(t)}
                      <button className="tag-x" onClick={() => onMute(t)} title="Больше не показывать эту тему" aria-label={`Отключить тему ${topicLabel(t)}`}>
                        ×
                      </button>
                    </span>
                  ))}
                  {a.topics.length === 0 && <span className="tag muted">без темы</span>}
                </div>
                <div className="actions">
                  <button className={`btn small ${liked.includes(a.id) ? 'on' : ''}`} onClick={() => onSignal('like', a)}>
                    👍 Интересно
                  </button>
                  <button className="btn small" onClick={() => onSignal('hide', a)}>
                    👎 Скрыть
                  </button>
                  <button className="link small" onClick={() => setOpen(isOpen ? null : a.id)} aria-expanded={isOpen}>
                    Почему здесь? ({r.score.toFixed(2)})
                  </button>
                </div>
                {isOpen && <Explain r={r} />}
              </div>
            </li>
          );
        })}
      </ol>
      {!loading && feed.length === 0 && <p className="empty">Лента пуста. Нажмите ↻ или переключитесь на демо-данные.</p>}
    </section>
  );
}

function Explain({ r }: { r: RankedArticle }) {
  const max = Math.max(0.01, ...r.contributions.map((c) => Math.abs(c.value)));
  return (
    <div className="explain">
      <div className="small muted">Счёт = сумма вкладов (вес × признак):</div>
      {r.contributions.map((c) => (
        <div key={c.label} className="contrib small">
          <span className="c-label">{c.label}</span>
          <span className="c-bar">
            <i className={c.value >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(c.value) / max) * 100}%` }} />
          </span>
          <span className="c-val">{c.value >= 0 ? '+' : '−'}{Math.abs(c.value).toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}
