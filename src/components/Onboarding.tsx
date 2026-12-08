import { useState } from 'react';
import { TOPICS } from '../lib/topics';
import type { TopicId } from '../lib/types';

/**
 * Холодный старт: пользователь выбирает интересы — они становятся начальными весами модели.
 * «Сбросить адаптацию» возвращает именно к этим весам.
 */
export function Onboarding({ onDone }: { onDone: (interests: TopicId[], demo: boolean) => void }) {
  const [picked, setPicked] = useState<TopicId[]>(['ai', 'mobile', 'backend']);
  const toggle = (id: TopicId) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-labelledby="onb-title">
        <h2 id="onb-title">Добро пожаловать 👋</h2>
        <p>
          Это персональная страница дня: <b>привычки</b>, <b>календарь</b> и <b>лента новостей</b>. Лента учится на ваших действиях
          (👍, 👎, открытия), учитывает занятость дня по календарю и привычки, запланированные на сегодня.
        </p>
        <h3>Что вам интересно?</h3>
        <p className="muted">Выбранные темы получат начальный вес +1. Позже модель уточнит их сама.</p>
        <div className="chips">
          {TOPICS.map((t) => (
            <button key={t.id} className={`chip ${picked.includes(t.id) ? 'on' : ''}`} onClick={() => toggle(t.id)} aria-pressed={picked.includes(t.id)}>
              {t.emoji} {t.label}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn primary" onClick={() => onDone(picked, true)}>
            Начать с демо-данными
          </button>
          <button className="btn" onClick={() => onDone(picked, false)}>
            Начать с чистого листа
          </button>
        </div>
        <p className="muted small">
          Демо-данные: 4 привычки с историей за 5 недель и насыщенный день в календаре — так адаптация видна сразу.
        </p>
      </div>
    </div>
  );
}
