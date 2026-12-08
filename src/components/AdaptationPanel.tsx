import { useRef } from 'react';
import {
  DAILY_RETENTION,
  EXPLORATION_SLOTS,
  flattenWeights,
  LEARNING_RATE,
  PARAM_LABELS,
  SIGNAL_STRENGTH,
} from '../lib/model';
import type { ModelState, SignalKind } from '../lib/types';

interface Props {
  model: ModelState;
  onReset: () => void;
  onFullReset: () => void;
  onExport: () => void;
  onImport: (f: File) => void;
}

const KIND_ICON: Record<SignalKind, string> = {
  open: '👁',
  like: '👍',
  hide: '👎',
  mute: '🔇',
  onboarding: '🎯',
  decay: '⏳',
  reset: '♻️',
};

export function AdaptationPanel({ model, onReset, onFullReset, onExport, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const base = flattenWeights(model.baseline);
  const cur = flattenWeights(model.weights);
  const rows = Object.keys(cur).sort((a, b) => Math.abs(cur[b] - base[b]) - Math.abs(cur[a] - base[a]));

  return (
    <main className="adapt">
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Параметры адаптации</h2>
            <p className="muted small">Начальные значения (после онбординга) и текущие — после ваших действий. Отсортировано по величине изменения.</p>
          </div>
          <div className="row tight wrap">
            <button className="btn" onClick={onReset}>♻️ Сбросить адаптацию</button>
            <button className="btn" onClick={onExport}>⬇ Экспорт JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>⬆ Импорт</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
        <table className="params">
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Начальное</th>
              <th>Текущее</th>
              <th>Изменение</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((k) => {
              const d = cur[k] - base[k];
              return (
                <tr key={k} className={Math.abs(d) < 0.001 ? 'same' : ''}>
                  <td>{PARAM_LABELS[k] ?? k}</td>
                  <td>{base[k].toFixed(2)}</td>
                  <td><b>{cur[k].toFixed(2)}</b></td>
                  <td>
                    <span className="delta">
                      <i className={d >= 0 ? 'pos' : 'neg'} style={{ width: `${Math.min(100, (Math.abs(d) / 3) * 100)}%` }} />
                    </span>
                    <span className={`small ${d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}`}>
                      {Math.abs(d) < 0.001 ? '—' : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted">
          Скрыто статей: {model.hidden.length} · отмечено интересными: {model.liked.length} · открыто: {model.opened.length}
        </p>
      </section>

      <section className="card">
        <h2>Журнал: какие данные изменили поведение</h2>
        {model.log.length === 0 && <p className="empty">Пока изменений нет. Отметьте статью 👍 или 👎 на вкладке «Сегодня».</p>}
        <ul className="log">
          {model.log.slice(0, 60).map((e) => (
            <li key={e.id}>
              <div className="log-head">
                <span>{KIND_ICON[e.kind]}</span>
                <span className="log-reason">{e.reason}</span>
                <span className="muted small">{new Date(e.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              {e.changes.length > 0 && (
                <div className="log-changes small">
                  {e.changes.slice(0, 6).map((c) => (
                    <span key={c.param} className={c.to >= c.from ? 'up' : 'down'}>
                      {PARAM_LABELS[c.param] ?? c.param}: {c.from.toFixed(2)} → {c.to.toFixed(2)}
                    </span>
                  ))}
                  {e.changes.length > 6 && <span className="muted">и ещё {e.changes.length - 6}</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card rules">
        <h2>Как работает адаптация</h2>
        <ol>
          <li>
            <b>Счёт статьи</b> = Σ вес темы × признак темы + вес источника + w<sub>свеж</sub>·свежесть + w<sub>поп</sub>·популярность +
            w<sub>корот</sub>·(занятость дня × длина) + w<sub>привыч</sub>·(тема привычки на сегодня).
          </li>
          <li>
            <b>Сигналы:</b> открыть статью +{SIGNAL_STRENGTH.open}, 👍 +{SIGNAL_STRENGTH.like}, 👎 {SIGNAL_STRENGTH.hide}. Темы и источник
            сдвигаются на η·s·x (η = {LEARNING_RATE}). Общие веса — на η·s·0.5·(признак статьи − среднее по ленте): модель учится тому,
            чем выбранная статья отличалась от остальных.
          </li>
          <li>
            <b>Жёсткое правило:</b> × на теме ставит её вес в −3 (тема почти исчезает из ленты).
          </li>
          <li>
            <b>Забывание:</b> каждый день отклонение от начальных весов умножается на {DAILY_RETENTION}, поэтому старые реакции
            постепенно теряют силу.
          </li>
          <li>
            <b>Исследование:</b> {EXPLORATION_SLOTS} места в ленте отдаются темам, о которых модель ещё не знает (|вес| &lt; 0.25), чтобы не
            замыкаться в «пузыре».
          </li>
          <li>
            <b>Привычки:</b> для каждой привычки считается вероятность выполнения в этот день недели p = (выполнено + 1) / (дней + 2). Если p
            &lt; 50% и есть ≥ 2 наблюдения — привычка в «зоне риска» и поднимается наверх списка.
          </li>
          <li>
            <b>Хранение:</b> localStorage, ключи <code>daypulse:data:v1</code> (ваши данные) и <code>daypulse:model:v1</code> (параметры
            адаптации). «Сбросить адаптацию» очищает только модель.
          </li>
        </ol>
        <button className="btn danger" onClick={() => confirm('Удалить все привычки, события и параметры модели?') && onFullReset()}>
          Полный сброс всех данных
        </button>
      </section>
    </main>
  );
}
