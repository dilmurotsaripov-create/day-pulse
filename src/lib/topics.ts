import type { TopicId } from './types';

export const TOPICS: { id: TopicId; label: string; emoji: string }[] = [
  { id: 'ai', label: 'AI и ML', emoji: '🤖' },
  { id: 'web', label: 'Веб и фронтенд', emoji: '🌐' },
  { id: 'mobile', label: 'Мобильная разработка', emoji: '📱' },
  { id: 'backend', label: 'Бэкенд и языки', emoji: '⚙️' },
  { id: 'devops', label: 'DevOps и облака', emoji: '☁️' },
  { id: 'security', label: 'Безопасность', emoji: '🔐' },
  { id: 'data', label: 'Данные и БД', emoji: '🗄️' },
  { id: 'career', label: 'Карьера и работа', emoji: '💼' },
  { id: 'science', label: 'Наука', emoji: '🔬' },
  { id: 'startups', label: 'Стартапы и бизнес', emoji: '🚀' },
  { id: 'gamedev', label: 'Геймдев', emoji: '🎮' },
  { id: 'hardware', label: 'Железо', emoji: '🔧' },
];

export const TOPIC_IDS = TOPICS.map((t) => t.id);

export function topicLabel(id: TopicId): string {
  const t = TOPICS.find((x) => x.id === id);
  return t ? `${t.emoji} ${t.label}` : id;
}

/**
 * Словарь ключевых слов. Сопоставление идёт по целым словам (или префиксам,
 * отмеченным «*»), чтобы «go» не находилось внутри «google».
 */
const KEYWORDS: Record<TopicId, string[]> = {
  ai: ['ai', 'llm*', 'gpt*', 'openai', 'anthropic', 'claude', 'gemini', 'neural', 'machine learning', 'ml', 'deep learning', 'transformer*', 'diffusion', 'agent*', 'rag', 'chatbot*', 'model*', 'inference'],
  web: ['javascript', 'typescript', 'react', 'vue', 'svelte', 'angular', 'css', 'html', 'frontend', 'browser*', 'webassembly', 'wasm', 'nextjs', 'next.js', 'node', 'nodejs', 'deno', 'bun', 'web'],
  mobile: ['android', 'ios', 'iphone', 'flutter', 'dart', 'swift', 'kotlin', 'react native', 'mobile', 'app store', 'play store'],
  backend: ['go', 'golang', 'rust', 'python', 'java', 'c++', 'c#', 'dotnet', 'ruby', 'elixir', 'erlang', 'zig', 'haskell', 'api', 'backend', 'compiler*', 'programming', 'language'],
  devops: ['kubernetes', 'k8s', 'docker', 'aws', 'azure', 'gcp', 'cloud', 'devops', 'terraform', 'linux', 'ci', 'cd', 'deploy*', 'server*', 'serverless', 'nginx', 'cloudflare'],
  security: ['security', 'vulnerab*', 'exploit*', 'cve', 'malware', 'ransomware', 'hack*', 'breach', 'privacy', 'encryption', 'auth*', 'phishing', 'password*'],
  data: ['database*', 'postgres*', 'sql', 'sqlite', 'mysql', 'redis', 'mongodb', 'data', 'analytics', 'pandas', 'clickhouse', 'kafka', 'etl'],
  career: ['career', 'job*', 'hiring', 'interview*', 'salary', 'remote', 'layoff*', 'resume', 'freelanc*', 'junior', 'senior', 'productivity', 'beginners'],
  science: ['science', 'physics', 'biology', 'space', 'nasa', 'climate', 'research', 'quantum', 'math*', 'brain', 'study', 'medicine', 'astronom*'],
  startups: ['startup*', 'founder*', 'funding', 'vc', 'saas', 'business', 'revenue', 'acquisition', 'ipo', 'yc', 'product', 'marketing'],
  gamedev: ['game*', 'gamedev', 'unity', 'unreal', 'godot', 'gaming', 'nintendo', 'steam'],
  hardware: ['chip*', 'cpu', 'gpu', 'nvidia', 'amd', 'intel', 'arm', 'risc-v', 'hardware', 'raspberry', 'arduino', 'semiconductor*', 'battery', 'laptop*'],
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MATCHERS: { topic: TopicId; re: RegExp }[] = (Object.keys(KEYWORDS) as TopicId[]).flatMap(
  (topic) =>
    KEYWORDS[topic].map((kw) => {
      const prefix = kw.endsWith('*');
      const word = escapeRegExp(prefix ? kw.slice(0, -1) : kw);
      // Границы слова, совместимые с «c++», «c#», «next.js».
      const re = new RegExp(`(^|[^a-z0-9])${word}${prefix ? '' : '(?![a-z0-9+#])'}`, 'i');
      return { topic, re };
    }),
);

/** Определяет темы статьи по заголовку и тегам. Возвращает не более трёх тем. */
export function extractTopics(title: string, tags: string[] = []): TopicId[] {
  const text = `${title} ${tags.join(' ')}`.toLowerCase();
  const hits = new Map<TopicId, number>();
  for (const { topic, re } of MATCHERS) {
    if (re.test(text)) hits.set(topic, (hits.get(topic) ?? 0) + 1);
  }
  return [...hits.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);
}
