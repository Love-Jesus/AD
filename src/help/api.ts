export type HelpArticle = {
  id: string;
  title: string;
  slug: string;
  excerpt?: string;
  updatedAt?: any;
  categoryIds?: string[];
  url?: string;
  authorName?: string;
  authorAvatarUrl?: string;
  authorTitle?: string;
};

export type HelpArticleDetail = HelpArticle & {
  body?: string;
};

export type HelpCategory = {
  id: string;
  name: string;
  slug: string;
  order?: number;
  visibility?: string;
  description?: string;
  articleCount?: number;
};

const DEFAULT_API_BASE = 'https://us-central1-adealo-ce238.cloudfunctions.net';
const API_BASE =
  (window as any).__HELP_CENTER_API_BASE__ ||
  import.meta.env.VITE_HELP_API_BASE ||
  DEFAULT_API_BASE;

const RESERVED_SEGMENTS = new Set(['articles', 'article', 'categories', 'category', 'search']);

const getTeamSlugFromPath = () => {
  const path = window.location.pathname.replace(/^\/+/, '');
  if (!path) return null;
  const segment = path.split('/')[0];
  if (!segment || RESERVED_SEGMENTS.has(segment)) return null;
  return segment;
};

const getTeamSlugFromQuery = () => {
  const params = new URLSearchParams(window.location.search);
  const value = params.get('teamSlug');
  return value ? value.trim() : null;
};

const shouldSendHost = (host: string) => {
  if (!host) return false;
  const lower = host.toLowerCase();
  if (lower.includes('localhost') || lower.startsWith('127.0.0.1')) return false;
  if (lower.endsWith('web.app') || lower.endsWith('firebaseapp.com') || lower.endsWith('cloudfunctions.net')) {
    return false;
  }
  return lower.includes('.');
};

const baseParams = () => {
  const params = new URLSearchParams();
  const host = window.location.host;
  if (shouldSendHost(host)) {
    params.set('host', host);
  }
  const teamSlug = getTeamSlugFromQuery() || getTeamSlugFromPath();
  if (teamSlug) {
    params.set('teamSlug', teamSlug);
  }
  return params;
};

const buildUrl = (path: string, extra?: Record<string, string | number | undefined>) => {
  const params = baseParams();
  if (extra) {
    Object.entries(extra).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      params.set(key, String(value));
    });
  }
  const qs = params.toString();
  return `${API_BASE}/help/${path}${qs ? `?${qs}` : ''}`;
};

export type ApiError = Error & { status?: number };

const fetchJson = async <T>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { method: 'GET', signal });
  if (!response.ok) {
    const text = await response.text();
    const error = new Error(text || `Request failed (${response.status})`) as ApiError;
    error.status = response.status;
    throw error;
  }
  return response.json();
};

export const getTopArticles = async (limit = 6, signal?: AbortSignal): Promise<HelpArticle[]> => {
  const data = await fetchJson<{ articles: HelpArticle[] }>(buildUrl('top', { limit }), signal);
  return data.articles || [];
};

export const searchArticles = async (
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<HelpArticle[]> => {
  const data = await fetchJson<{ articles: HelpArticle[] }>(
    buildUrl('search', { q: query, limit }),
    signal
  );
  return data.articles || [];
};

export const getArticle = async (slug: string, signal?: AbortSignal): Promise<HelpArticleDetail> => {
  return fetchJson<HelpArticleDetail>(buildUrl('article', { slug }), signal);
};

export const getCategories = async (signal?: AbortSignal): Promise<HelpCategory[]> => {
  const data = await fetchJson<{ categories: HelpCategory[] }>(buildUrl('categories'), signal);
  return data.categories || [];
};

export const getCategoryArticles = async (
  slug: string,
  signal?: AbortSignal
): Promise<{ category: HelpCategory; articles: HelpArticle[] }> => {
  return fetchJson(buildUrl(`categories/${slug}`), signal);
};
