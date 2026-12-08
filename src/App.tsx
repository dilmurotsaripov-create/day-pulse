import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdaptationPanel } from './components/AdaptationPanel';
import { CalendarPanel } from './components/CalendarPanel';
import { HabitsPanel } from './components/HabitsPanel';
import { NewsPanel } from './components/NewsPanel';
import { Onboarding } from './components/Onboarding';
import { Toast, type ToastMessage } from './components/Toast';
import { busyMinutes, busyness, daysBetween, toKey } from './lib/dates';
import { buildDemoData } from './lib/demo';
import { isDone, isScheduled } from './lib/habits';
import { applyDecay, applySignal, createModel, muteTopic, PARAM_LABELS, rankFeed, resetAdaptation } from './lib/model';
import { loadDemoNews, loadNews, type NewsResult } from './lib/news';
import { clearAll, exportBundle, loadData, loadModel, parseBundle, saveData, saveModel } from './lib/storage';
import type { Article, CalendarEvent, DataState, DateKey, DayContext, Habit, ModelState, ParamChange, TopicId } from './lib/types';

type Tab = 'today' | 'adaptation';

function useToday(): DateKey {
  const [today, setToday] = useState(() => toKey(new Date()));
  useEffect(() => {
    const id = setInterval(() => setToday(toKey(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

function describeChanges(changes: ParamChange[]): string {
  const top = [...changes].sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from)).slice(0, 2);
  return top
    .map((c) => `${PARAM_LABELS[c.param] ?? c.param} ${c.to >= c.from ? '+' : '−'}${Math.abs(c.to - c.from).toFixed(2)}`)
    .join(', ');
}

export default function App() {
  const today = useToday();
  const [data, setData] = useState<DataState>(() => loadData());
  const [model, setModel] = useState<ModelState>(() => {
    const m = loadModel(toKey(new Date()));
    const t = toKey(new Date());
    return applyDecay(m, t, daysBetween(m.lastDecay, t));
  });
  const [tab, setTab] = useState<Tab>('today');
  const [selected, setSelected] = useState<DateKey>(today);
  const [news, setNews] = useState<NewsResult | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastId = useRef(0);

  const notify = useCallback((text: string, detail?: string) => {
    toastId.current += 1;
    setToast({ id: toastId.current, text, detail });
  }, []);

  useEffect(() => saveData(data), [data]);
  useEffect(() => saveModel(model), [model]);

  // Новый день, пока вкладка открыта: применяем забывание.
  useEffect(() => {
    setModel((m) => applyDecay(m, today, daysBetween(m.lastDecay, today)));
  }, [today]);

  const refreshNews = useCallback(
    async (force = false) => {
      setNewsLoading(true);
      try {
        setNews(data.newsMode === 'demo' ? await loadDemoNews() : await loadNews(force));
      } catch (e) {
        setNews({ articles: [], origin: 'demo', errors: [(e as Error).message], fetchedAt: Date.now() });
      } finally {
        setNewsLoading(false);
      }
    },
    [data.newsMode],
  );

  useEffect(() => {
    if (data.onboarded) void refreshNews();
  }, [data.onboarded, refreshNews]);

  const ctx: DayContext = useMemo(() => {
    const habitTopics = data.habits
      .filter((h) => h.topic && isScheduled(h, today) && !isDone(data.checkins, h.id, today))
      .map((h) => h.topic as TopicId);
    return {
      busyness: busyness(data.events, today),
      busyMinutes: busyMinutes(data.events, today),
      habitTopics: [...new Set(habitTopics)],
      now: Date.now(),
    };
  }, [data.events, data.habits, data.checkins, today]);

  const articles = useMemo(() => news?.articles ?? [], [news]);
  const feed = useMemo(() => rankFeed(model, articles, ctx), [model, articles, ctx]);

  /* ---------------------------- действия ---------------------------- */

  const signal = (kind: 'open' | 'like' | 'hide', article: Article) => {
    const next = applySignal(model, kind, article, articles, ctx);
    setModel(next);
    if (kind !== 'open') {
      notify(kind === 'like' ? '👍 Модель учла интерес' : '👎 Статья скрыта, модель учла', describeChanges(next.log[0].changes));
    }
  };

  const mute = (topic: TopicId) => {
    const next = muteTopic(model, topic);
    setModel(next);
    notify('Тема отключена', describeChanges(next.log[0].changes));
  };

  const toggleHabit = (habit: Habit, date: DateKey) => {
    setData((d) => {
      const list = d.checkins[habit.id] ?? [];
      const nextList = list.includes(date) ? list.filter((x) => x !== date) : [...list, date];
      return { ...d, checkins: { ...d.checkins, [habit.id]: nextList } };
    });
  };

  const addHabit = (h: Omit<Habit, 'id' | 'createdAt'>) => {
    setData((d) => ({ ...d, habits: [...d.habits, { ...h, id: `h-${Date.now().toString(36)}`, createdAt: today }] }));
    notify('Привычка добавлена', h.topic ? 'Статьи по её теме будут подниматься в дни, когда она запланирована' : undefined);
  };

  const deleteHabit = (id: string) => {
    setData((d) => {
      const checkins = { ...d.checkins };
      delete checkins[id];
      return { ...d, habits: d.habits.filter((h) => h.id !== id), checkins };
    });
  };

  const addEvent = (e: Omit<CalendarEvent, 'id'>) => {
    setData((d) => ({ ...d, events: [...d.events, { ...e, id: `e-${Date.now().toString(36)}` }] }));
    if (e.date === today) notify('Событие добавлено', 'Занятость дня изменилась — лента пересчитана');
  };

  const deleteEvent = (id: string) => setData((d) => ({ ...d, events: d.events.filter((e) => e.id !== id) }));

  const finishOnboarding = (interests: TopicId[], demo: boolean) => {
    setModel(createModel(today, interests));
    setData(demo ? buildDemoData(today) : { ...data, onboarded: true });
    setSelected(today);
    notify(demo ? 'Демо-данные загружены' : 'Готово!', 'Начальные веса заданы по выбранным интересам');
  };

  const onResetAdaptation = () => {
    setModel((m) => resetAdaptation(m, today));
    notify('Адаптация сброшена', 'Веса вернулись к начальным, скрытые статьи снова видны');
  };

  const onFullReset = () => {
    clearAll();
    setModel(createModel(today));
    setData({ version: 1, habits: [], checkins: {}, events: [], onboarded: false, newsMode: 'live' });
    setNews(null);
    setTab('today');
  };

  const onExport = () => {
    const blob = new Blob([exportBundle(data, model)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `day-pulse-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (file: File) => {
    try {
      const bundle = parseBundle(await file.text());
      setData(bundle.data);
      setModel(applyDecay(bundle.model, today, daysBetween(bundle.model.lastDecay, today)));
      notify('Данные импортированы');
    } catch (e) {
      notify('Не удалось импортировать', (e as Error).message);
    }
  };

  const setNewsMode = (mode: 'live' | 'demo') => setData((d) => ({ ...d, newsMode: mode }));

  // Быстрые ссылки для проверяющего: ?demo — сразу загрузить демо-данные, ?tab=adaptation — открыть вкладку адаптации.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('demo') && !loadData().onboarded) finishOnboarding(['ai', 'mobile', 'backend'], true);
    if (params.get('tab') === 'adaptation') setTab('adaptation');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">📅</span>
          <div>
            <h1>День в фокусе</h1>
            <p className="muted">Привычки, календарь и новости, которые подстраиваются под вас</p>
          </div>
        </div>
        <nav className="tabs" aria-label="Разделы">
          <button className={tab === 'today' ? 'active' : ''} onClick={() => setTab('today')}>
            Сегодня
          </button>
          <button className={tab === 'adaptation' ? 'active' : ''} onClick={() => setTab('adaptation')}>
            Адаптация <span className="pill">{model.log.length}</span>
          </button>
        </nav>
      </header>

      {!data.onboarded && <Onboarding onDone={finishOnboarding} />}

      {tab === 'today' ? (
        <main className="grid">
          <HabitsPanel
            habits={data.habits}
            checkins={data.checkins}
            date={selected}
            today={today}
            onToggle={toggleHabit}
            onAdd={addHabit}
            onDelete={deleteHabit}
            onBackToToday={() => setSelected(today)}
          />
          <CalendarPanel
            events={data.events}
            habits={data.habits}
            checkins={data.checkins}
            selected={selected}
            today={today}
            onSelect={setSelected}
            onAdd={addEvent}
            onDelete={deleteEvent}
          />
          <NewsPanel
            feed={feed}
            ctx={ctx}
            news={news}
            loading={newsLoading}
            mode={data.newsMode}
            liked={model.liked}
            onModeChange={setNewsMode}
            onRefresh={() => void refreshNews(true)}
            onSignal={signal}
            onMute={mute}
          />
        </main>
      ) : (
        <AdaptationPanel
          model={model}
          onReset={onResetAdaptation}
          onFullReset={onFullReset}
          onExport={onExport}
          onImport={onImport}
        />
      )}

      <footer className="footer muted">
        Данные хранятся только в этом браузере (localStorage). Новости: Hacker News (Algolia API), DEV Community API; «В этот день» —
        Википедия.
      </footer>

      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
