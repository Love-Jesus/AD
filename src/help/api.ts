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
const PATH_TEAM_SLUG_HOSTS = new Set(['help.adealo.com', 'www.help.adealo.com', 'localhost', '127.0.0.1']);

const supportsPathTeamSlug = () => {
  const host = (window.location.hostname || '').toLowerCase();
  if (!host) return false;
  return PATH_TEAM_SLUG_HOSTS.has(host);
};

const getTeamSlugFromPath = () => {
  if (!supportsPathTeamSlug()) return null;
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

export type ApiError = Error & { status?: number; code?: string; payload?: unknown };

const inferApiErrorCode = (status: number, message: string) => {
  const text = (message || '').toLowerCase();
  if (status === 404 && text.includes('team not found')) return 'TEAM_NOT_FOUND';
  if (status === 404 && text.includes('help center disabled')) return 'HELP_CENTER_DISABLED';
  if (status === 404 && text.includes('article not found')) return 'ARTICLE_NOT_FOUND';
  if (status === 404 && text.includes('category not found')) return 'CATEGORY_NOT_FOUND';
  if (status === 429) return 'RATE_LIMIT';
  return undefined;
};

const fetchJson = async <T>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(url, { method: 'GET', signal });
  if (!response.ok) {
    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    const message =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (parsed && typeof parsed.message === 'string' && parsed.message) ||
      text ||
      `Request failed (${response.status})`;
    const code =
      (parsed && typeof parsed.code === 'string' && parsed.code) ||
      inferApiErrorCode(response.status, message);
    const error = new Error(message) as ApiError;
    error.status = response.status;
    if (code) error.code = code;
    if (parsed) error.payload = parsed;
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
