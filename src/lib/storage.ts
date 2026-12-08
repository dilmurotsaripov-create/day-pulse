import { createModel } from './model';
import type { DataState, ModelState } from './types';

/*
 * Всё состояние хранится в localStorage браузера (сервер не нужен):
 *  - daypulse:data:v1  — привычки, отметки, события календаря, настройки;
 *  - daypulse:model:v1 — параметры адаптации (начальные и текущие веса, журнал изменений).
 * Ключи разделены, чтобы «Сбросить адаптацию» не трогала пользовательские данные.
 */

export const DATA_KEY = 'daypulse:data:v1';
export const MODEL_KEY = 'daypulse:model:v1';

export function emptyData(): DataState {
  return { version: 1, habits: [], checkins: {}, events: [], onboarded: false, newsMode: 'live' };
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function loadData(): DataState {
  const d = read<DataState>(DATA_KEY);
  return d && d.version === 1 ? { ...emptyData(), ...d } : emptyData();
}

export function loadModel(today: string): ModelState {
  const m = read<ModelState>(MODEL_KEY);
  return m && m.version === 1 ? m : createModel(today);
}

export function saveData(d: DataState): void {
  localStorage.setItem(DATA_KEY, JSON.stringify(d));
}

export function saveModel(m: ModelState): void {
  localStorage.setItem(MODEL_KEY, JSON.stringify(m));
}

export function clearAll(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('daypulse:')) localStorage.removeItem(key);
  }
}

export interface ExportBundle {
  app: 'day-pulse';
  exportedAt: string;
  data: DataState;
  model: ModelState;
}

export function exportBundle(data: DataState, model: ModelState): string {
  const bundle: ExportBundle = { app: 'day-pulse', exportedAt: new Date().toISOString(), data, model };
  return JSON.stringify(bundle, null, 2);
}

export function parseBundle(text: string): ExportBundle {
  const b = JSON.parse(text) as ExportBundle;
  if (b.app !== 'day-pulse' || b.data?.version !== 1 || b.model?.version !== 1) {
    throw new Error('Файл не похож на экспорт «День в фокусе»');
  }
  return b;
}
