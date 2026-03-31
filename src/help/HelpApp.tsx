import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  GraduationCap,
  LifeBuoy,
  Menu,
  Megaphone,
  Moon,
  Search as SearchIcon,
  Settings,
  Smile,
  Meh,
  Frown,
  Sun,
  X
} from 'lucide-react';
import {
  ApiError,
  getArticle,
  getCategories,
  getCategoryArticles,
  getTopArticles,
  searchArticles,
  HelpArticle,
  HelpArticleDetail,
  HelpCategory
} from './api';

const DEFAULT_DESCRIPTION = 'Find answers, guides, and product documentation.';
const POPULAR_LIMIT = 6;
const THEME_STORAGE_KEY = 'help_theme_mode';

const articleCache = new Map<string, HelpArticle>();
const searchCache = new Map<string, HelpArticle[]>();
const suggestionCache = new Map<string, HelpArticle[]>();
let popularPromise: Promise<HelpArticle[]> | null = null;

const normalizeQuery = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
const formatQuery = (value: string) => value.trim().replace(/\s+/g, ' ');

const stripHtml = (value: string) => {
  if (typeof document === 'undefined') return value.replace(/<[^>]+>/g, ' ');
  const div = document.createElement('div');
  div.innerHTML = value;
  return div.textContent || div.innerText || '';
};

const truncate = (value: string, length = 240) => {
  if (value.length <= length) return value;
  return `${value.slice(0, length).trim()}…`;
};

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const getInitials = (name: string) => {
  const cleaned = name.trim();
  if (!cleaned) return 'A';
  const parts = cleaned.split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || '').join('') || 'A';
};

const buildArticleHtmlWithToc = (body: string) => {
  if (!body) return { html: '', toc: [] as Array<{ id: string; text: string; level: number }> };
  if (typeof window === 'undefined') return { html: body, toc: [] as Array<{ id: string; text: string; level: number }> };
  const parser = new DOMParser();
  const doc = parser.parseFromString(body, 'text/html');
  const toc: Array<{ id: string; text: string; level: number }> = [];
  const used = new Set<string>();

  doc.querySelectorAll('h2, h3').forEach((heading) => {
    const text = (heading.textContent || '').trim();
    if (!text) return;
    const base = slugify(text) || 'section';
    let id = base;
    let counter = 2;
    while (used.has(id)) {
      id = `${base}-${counter}`;
      counter += 1;
    }
    used.add(id);
    heading.setAttribute('id', id);
    toc.push({
      id,
      text,
      level: heading.tagName === 'H2' ? 2 : 3
    });
  });

  return { html: doc.body.innerHTML, toc };
};

const rememberArticles = (articles: HelpArticle[] = [], onChange?: () => void) => {
  let changed = false;
  articles.forEach((article) => {
    if (!article?.id) return;
    const existing = articleCache.get(article.id);
    if (!existing || existing.updatedAt !== article.updatedAt || existing.excerpt !== article.excerpt) {
      articleCache.set(article.id, article);
      changed = true;
    }
  });
  if (changed && onChange) onChange();
};

const getArticleTimestamp = (article: HelpArticle) => {
  const value = article.updatedAt || (article as any).createdAt;
  if (!value) return 0;
  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  }
  if (value?.toDate) {
    return value.toDate().getTime();
  }
  return 0;
};

const getPopularFallback = () => {
  const items = Array.from(articleCache.values());
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    const diff = getArticleTimestamp(b) - getArticleTimestamp(a);
    if (diff !== 0) return diff;
    return a.title.localeCompare(b.title);
  });
  return sorted.slice(0, POPULAR_LIMIT);
};

const emitEvent = (name: string, detail: Record<string, any>) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
};

type ThemeMode = 'system' | 'light' | 'dark';

const getSystemTheme = (): 'light' | 'dark' =>
  window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const applyThemeMode = (mode: ThemeMode) => {
  const root = document.documentElement;
  if (mode === 'system') {
    root.removeAttribute('data-help-theme');
    return;
  }
  root.setAttribute('data-help-theme', mode);
};

const getOrCreateMeta = (selector: string, tagName: string, attrs: Record<string, string>) => {
  const existing = document.querySelector(selector);
  if (existing) return existing as HTMLElement;
  const element = document.createElement(tagName);
  Object.entries(attrs).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });
  document.head.appendChild(element);
  return element;
};

const setPageMeta = (options: { title: string; description?: string; canonical?: string | null; robots?: string | null }) => {
  if (typeof document === 'undefined') return;
  document.title = options.title;

  const description = options.description || DEFAULT_DESCRIPTION;
  const descTag = getOrCreateMeta('meta[name="description"]', 'meta', { name: 'description' });
  descTag.setAttribute('content', description);

  const canonicalTag = document.querySelector('link[rel="canonical"]');
  if (options.canonical) {
    const tag = (canonicalTag || getOrCreateMeta('link[rel="canonical"]', 'link', { rel: 'canonical' })) as HTMLLinkElement;
    tag.setAttribute('href', options.canonical);
  } else if (canonicalTag) {
    canonicalTag.remove();
  }

  const robotsTag = document.querySelector('meta[name="robots"]');
  if (options.robots) {
    const tag = (robotsTag || getOrCreateMeta('meta[name="robots"]', 'meta', { name: 'robots' })) as HTMLMetaElement;
    tag.setAttribute('content', options.robots);
  } else if (robotsTag) {
    robotsTag.remove();
  }
};

const HelpContext = createContext<{
  categories: HelpCategory[];
  loading: boolean;
  error: string | null;
  basePath: string;
  teamMissing: boolean;
}>({
  categories: [],
  loading: true,
  error: null,
  basePath: '',
  teamMissing: false
});

const CacheContext = createContext<{
  registerArticles: (articles: HelpArticle[]) => void;
  cacheVersion: number;
}>({
  registerArticles: () => {},
  cacheVersion: 0
});

const SearchInputContext = createContext<{
  query: string;
  setQuery: (value: string) => void;
  submitSearch: (value: string) => void;
  focusSearch: boolean;
  currentQueryNorm: string;
}>({
  query: '',
  setQuery: () => {},
  submitSearch: () => {},
  focusSearch: false,
  currentQueryNorm: ''
});

const useHelp = () => useContext(HelpContext);
const useCache = () => useContext(CacheContext);
const useSearchInput = () => useContext(SearchInputContext);

const formatDate = (value?: any) => {
  if (!value) return '';
  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
  }
  if (value?.toDate) {
    return value.toDate().toLocaleDateString();
  }
  return '';
};

const formatRelativeDate = (value?: any) => {
  if (!value) return '';
  let date: Date | null = null;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (value?.toDate) {
    date = value.toDate();
  }
  if (!date) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return formatDate(value);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
};

const PATH_TEAM_SLUG_HOSTS = new Set(['help.adealo.com', 'www.help.adealo.com', 'localhost', '127.0.0.1']);

const supportsPathTeamSlug = () => {
  const host = (window.location.hostname || '').toLowerCase();
  if (!host) return false;
  return PATH_TEAM_SLUG_HOSTS.has(host);
};

const getBasePath = () => {
  if (!supportsPathTeamSlug()) return '';
  const path = window.location.pathname.replace(/^\/+/, '');
  if (!path) return '';
  const segment = path.split('/')[0];
  if (!segment) return '';
  if (['articles', 'article', 'categories', 'category', 'search'].includes(segment)) return '';
  return `/${segment}`;
};

const stripBasePath = (pathname: string, basePath: string) => {
  if (!basePath) return pathname;
  return pathname.startsWith(basePath) ? pathname.slice(basePath.length) || '/' : pathname;
};

const isCategoryPath = (pathname: string, basePath: string) => {
  const path = stripBasePath(pathname, basePath);
  return /^\/categories\/[^/]+$/.test(path);
};

const HelpProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [categories, setCategories] = useState<HelpCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teamMissing, setTeamMissing] = useState(false);
  const [basePath] = useState(getBasePath());
  const [cacheVersion, setCacheVersion] = useState(0);

  const registerArticles = useCallback((articles: HelpArticle[]) => {
    rememberArticles(articles, () => setCacheVersion((prev) => prev + 1));
  }, []);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    setLoading(true);
    getCategories(controller.signal)
      .then((data) => {
        if (!mounted) return;
        setCategories(data);
        setError(null);
        setTeamMissing(false);
      })
      .catch((err: ApiError) => {
        if (!mounted) return;
        if (err?.status === 404 && (err?.code === 'TEAM_NOT_FOUND' || err?.code === 'HELP_CENTER_DISABLED')) {
          setError('Help center not found');
          setTeamMissing(true);
          setCategories([]);
          return;
        }
        setError('Unable to load categories');
        setTeamMissing(false);
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);

  const value = useMemo(
    () => ({ categories, loading, error, basePath, teamMissing }),
    [categories, loading, error, basePath, teamMissing]
  );

  return (
    <CacheContext.Provider value={{ registerArticles, cacheVersion }}>
      <HelpContext.Provider value={value}>{children}</HelpContext.Provider>
    </CacheContext.Provider>
  );
};

const SearchInputProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { basePath } = useHelp();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [focusSearch, setFocusSearch] = useState(false);

  const currentQuery = searchParams.get('q') || '';
  const currentQueryNorm = normalizeQuery(currentQuery);
  const focusSearchFromState = Boolean((location.state as { focusSearch?: boolean } | null)?.focusSearch);

  useEffect(() => {
    if (location.pathname.includes('/search')) {
      setQuery(currentQuery);
      setFocusSearch(focusSearchFromState);
    } else {
      setFocusSearch(false);
    }
  }, [location.key, location.pathname, currentQuery, focusSearchFromState]);

  const submitSearch = useCallback(
    (value: string) => {
      const trimmed = formatQuery(value);
      const normalized = normalizeQuery(trimmed);
      if (!trimmed || normalized === currentQueryNorm) return;
      navigate(`${basePath}/search?q=${encodeURIComponent(trimmed)}`, {
        state: { focusSearch: true }
      });
    },
    [navigate, basePath, currentQueryNorm]
  );

  const contextValue = useMemo(
    () => ({ query, setQuery, submitSearch, focusSearch, currentQueryNorm }),
    [query, submitSearch, focusSearch, currentQueryNorm]
  );

  return <SearchInputContext.Provider value={contextValue}>{children}</SearchInputContext.Provider>;
};

const usePopularArticles = () => {
  const { registerArticles, cacheVersion } = useCache();
  const [articles, setArticles] = useState<HelpArticle[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'fallback'>('idle');

  const fetchPopular = useCallback(async () => {
    setStatus('loading');
    try {
      if (!popularPromise) {
        popularPromise = getTopArticles(POPULAR_LIMIT)
          .then((top) => {
            if (top.length > 0) {
              registerArticles(top);
              return top;
            }
            return getPopularFallback();
          })
          .catch(() => getPopularFallback());
      }
      const data = await popularPromise;
      setArticles(data);
      setStatus(data.length > 0 ? 'success' : 'fallback');
    } catch {
      const fallback = getPopularFallback();
      setArticles(fallback);
      setStatus('fallback');
    }
  }, [registerArticles]);

  useEffect(() => {
    fetchPopular();
  }, [fetchPopular]);

  useEffect(() => {
    if (status === 'fallback' && articles.length === 0 && cacheVersion > 0) {
      const fallback = getPopularFallback();
      if (fallback.length > 0) {
        setArticles(fallback);
      }
    }
  }, [cacheVersion, status, articles.length]);

  return { articles, status, refresh: fetchPopular };
};

const useScrollRestoration = (key: string, ready: boolean) => {
  const restoredRef = useRef(false);

  useLayoutEffect(() => {
    if (!ready || restoredRef.current) return;
    const stored = sessionStorage.getItem(`scroll:${key}`);
    if (stored) {
      const y = Number(stored);
      requestAnimationFrame(() => {
        window.scrollTo(0, y);
      });
    }
    restoredRef.current = true;
  }, [key, ready]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        sessionStorage.setItem(`scroll:${key}`, String(window.scrollY));
        ticking = false;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      sessionStorage.setItem(`scroll:${key}`, String(window.scrollY));
    };
  }, [key]);
};

const getCategoryIcon = (category: HelpCategory) => {
  const key = `${category.slug || ''} ${category.name || ''}`.toLowerCase();
  if (key.includes('academy') || key.includes('learn') || key.includes('guide')) return GraduationCap;
  if (key.includes('feedback') || key.includes('roadmap') || key.includes('announce')) return Megaphone;
  if (key.includes('support') || key.includes('help') || key.includes('ticket')) return LifeBuoy;
  if (key.includes('dev') || key.includes('api') || key.includes('integration')) return Settings;
  return BookOpen;
};

const SearchBar: React.FC<{ variant?: 'compact' | 'prominent'; enableGlobalShortcut?: boolean }> = ({
  variant = 'prominent',
  enableGlobalShortcut = false
}) => {
  const { query, setQuery, submitSearch, focusSearch } = useSearchInput();
  const { basePath } = useHelp();
  const location = useLocation();
  const navigate = useNavigate();
  const { registerArticles } = useCache();
  const { articles: popularArticles } = usePopularArticles();

  const [open, setOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<HelpArticle[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listId = useId();

  const normalizedQuery = normalizeQuery(query);
  const formattedQuery = formatQuery(query);
  const showPopular = formattedQuery.length < 2;
  const isCompact = variant === 'compact';
  const isSearchActive = isCompact ? overlayOpen : open;
  const shortcutKey = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Ctrl';
    return /Mac|iPhone|iPad/i.test(navigator.platform) ? 'Cmd' : 'Ctrl';
  }, []);

  const closeDropdown = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlayOpen(false);
    closeDropdown();
  }, [closeDropdown]);

  const openOverlay = useCallback(() => {
    setOverlayOpen(true);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (variant === 'prominent' && focusSearch) {
      inputRef.current?.focus();
    }
  }, [variant, focusSearch]);

  useEffect(() => {
    if (!isCompact || !overlayOpen) return;
    inputRef.current?.focus();
  }, [isCompact, overlayOpen]);

  useEffect(() => {
    if (!isCompact || !overlayOpen) return;
    document.body.classList.add('help-search-overlay-open');
    return () => document.body.classList.remove('help-search-overlay-open');
  }, [isCompact, overlayOpen]);

  useEffect(() => {
    if (!isCompact || !overlayOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeOverlay();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isCompact, overlayOpen, closeOverlay]);

  useEffect(() => {
    if (!isCompact || !enableGlobalShortcut) return;
    const onShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      openOverlay();
    };
    document.addEventListener('keydown', onShortcut);
    return () => document.removeEventListener('keydown', onShortcut);
  }, [isCompact, enableGlobalShortcut, openOverlay]);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (!wrapperRef.current) return;
      if (wrapperRef.current.contains(event.target as Node)) return;
      if (isCompact && overlayOpen) return;
      closeDropdown();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [closeDropdown, isCompact, overlayOpen]);

  useEffect(() => {
    if (!isSearchActive) return;

    if (formattedQuery.length < 2) {
      if (abortRef.current) abortRef.current.abort();
      setLoading(false);
      setSuggestions([]);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    if (suggestionCache.has(normalizedQuery)) {
      setSuggestions(suggestionCache.get(normalizedQuery) || []);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);

    const timeout = setTimeout(() => {
      searchArticles(formattedQuery, 5, controller.signal)
        .then((data) => {
          suggestionCache.set(normalizedQuery, data);
          registerArticles(data);
          setSuggestions(data);
          setLoading(false);
        })
        .catch((error: ApiError) => {
          if (error?.name === 'AbortError') return;
          setLoading(false);
        });
    }, 300);

    return () => {
      clearTimeout(timeout);
    };
  }, [formattedQuery, normalizedQuery, isSearchActive, registerArticles]);

  const handleSubmit = useCallback(
    (event?: React.FormEvent) => {
      if (event) event.preventDefault();
      submitSearch(query);
      if (isCompact) {
        closeOverlay();
      } else {
        closeDropdown();
      }
    },
    [submitSearch, query, closeDropdown, closeOverlay, isCompact]
  );

  const handleSelectSuggestion = (article: HelpArticle) => {
    const from = location.pathname.includes('/search')
      ? 'search'
      : isCategoryPath(location.pathname, basePath)
        ? 'category'
        : 'home';
    emitEvent('help:searchSelectSuggestion', {
      query: formattedQuery,
      selectedId: article.id
    });
    emitEvent('help:openArticle', {
      articleId: article.id,
      from
    });
    if (isCompact) {
      closeOverlay();
    } else {
      closeDropdown();
    }
    const target = `${basePath}/articles/${article.slug}`;
    navigate(target);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) setOpen(true);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const list = showPopular ? popularArticles : suggestions;
      if (list.length === 0) return;
      setActiveIndex((prev) => Math.min(prev + 1, list.length - 1));
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const list = showPopular ? popularArticles : suggestions;
      if (list.length === 0) return;
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    }
    if (event.key === 'Enter') {
      const list = showPopular ? popularArticles : suggestions;
      const active = list[activeIndex];
      if (active) {
        event.preventDefault();
        handleSelectSuggestion(active);
      } else {
        handleSubmit();
      }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isCompact) {
        closeOverlay();
      } else {
        closeDropdown();
      }
      inputRef.current?.focus();
    }
  };

  const items = showPopular ? popularArticles.slice(0, 5) : suggestions;

  useEffect(() => {
    setActiveIndex(-1);
  }, [showPopular, suggestions.length, popularArticles.length]);

  const renderSuggestions = () => {
    if (!isSearchActive) return null;
    return (
      <div className="typeahead" role="listbox" id={`${listId}-listbox`}>
        <div className="typeahead-header">
          {showPopular ? 'Popular articles' : 'Suggested results'}
        </div>
        {loading && !showPopular ? (
          Array.from({ length: 3 }).map((_, index) => (
            <div key={`skeleton-${index}`} className="typeahead-skeleton">
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </div>
          ))
        ) : items.length === 0 ? (
          <div className="typeahead-item">
            <span className="typeahead-title">No suggestions yet.</span>
          </div>
        ) : (
          items.map((article, index) => (
            <div
              key={article.id}
              id={`${listId}-option-${index}`}
              className={`typeahead-item ${index === activeIndex ? 'active' : ''}`}
              role="option"
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => handleSelectSuggestion(article)}
            >
              <span className="typeahead-title">{article.title}</span>
              {article.excerpt && <span className="typeahead-meta">{article.excerpt}</span>}
            </div>
          ))
        )}
      </div>
    );
  };

  const renderSearchForm = (mode: 'compact' | 'prominent') => (
    <form className="search-form" onSubmit={handleSubmit}>
      <span className="search-leading" aria-hidden="true">
        <SearchIcon size={16} />
      </span>
      <label className="sr-only" htmlFor={`search-${variant}-${mode}`}>Search help articles</label>
      <input
        id={`search-${variant}-${mode}`}
        ref={inputRef}
        className="search-input"
        placeholder="Ask AI or search..."
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isSearchActive}
        aria-controls={`${listId}-listbox`}
        aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
      />
      {mode === 'prominent' ? (
        <button className="search-submit" type="submit" aria-label="Search">
          <ArrowRight size={14} />
        </button>
      ) : (
        <div className="search-shortcuts" aria-hidden="true">
          <span className="keycap">Ctrl</span>
          <span className="keycap">K</span>
        </div>
      )}
    </form>
  );

  if (isCompact) {
    return (
      <div className="search-trigger-wrap" ref={wrapperRef}>
        <button className="search-trigger" type="button" onClick={openOverlay} aria-label="Open search">
          <span className="search-leading" aria-hidden="true">
            <SearchIcon size={16} />
          </span>
          <span className="search-trigger-label">Ask AI or search...</span>
          <span className="search-shortcuts" aria-hidden="true">
            <span className="keycap">{shortcutKey}</span>
            <span className="keycap">K</span>
          </span>
        </button>
        {overlayOpen && (
          <div className="search-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOverlay();
          }}>
            <button className="search-overlay-close" type="button" onClick={closeOverlay} aria-label="Close search">
              <X size={18} />
            </button>
            <div className="search-overlay-panel">
              <div className="search-bar prominent overlay-bar">
                {renderSearchForm('prominent')}
                {renderSuggestions()}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`search-bar ${variant}`} ref={wrapperRef}>
      {renderSearchForm('prominent')}
      {renderSuggestions()}
    </div>
  );
};

const Sidebar: React.FC<{ onNavigate?: () => void; mobile?: boolean }> = ({ onNavigate, mobile }) => {
  const { categories, loading, error, basePath } = useHelp();
  const location = useLocation();
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(getSystemTheme());
  const brandConfig = useMemo(() => {
    const source = (window as any).__HELP_CENTER_BRAND__ || {};
    return {
      name: source.name || 'Help Center',
      logoUrl: source.logoUrl || ''
    };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
    const initialMode: ThemeMode = saved === 'light' || saved === 'dark' ? saved : 'system';
    setThemeMode(initialMode);
    applyThemeMode(initialMode);
    setResolvedTheme(initialMode === 'system' ? getSystemTheme() : initialMode);
  }, []);

  useEffect(() => {
    if (themeMode !== 'system') {
      setResolvedTheme(themeMode);
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setResolvedTheme(media.matches ? 'dark' : 'light');
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [themeMode]);

  const toggleTheme = () => {
    const next: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    localStorage.setItem(THEME_STORAGE_KEY, next);
    applyThemeMode(next);
    setResolvedTheme(next);
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-topbar">
        <Link to={basePath || '/'} className="brand">
          {brandConfig.logoUrl ? (
            <img className="brand-logo-img" src={brandConfig.logoUrl} alt={`${brandConfig.name} logo`} />
          ) : (
            <span className="brand-logo">A</span>
          )}
          <span>{brandConfig.name}</span>
        </Link>
        <div className="sidebar-tools">
          <span className="sidebar-tool">EN</span>
          <button className="sidebar-tool theme-toggle" onClick={toggleTheme} type="button" aria-label="Toggle theme">
            {resolvedTheme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          {mobile && (
            <button className="sidebar-tool theme-toggle" onClick={onNavigate} type="button" aria-label="Close menu">
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <SearchBar variant="compact" enableGlobalShortcut={!mobile} />
      <div className="sidebar-section">
        {loading && <div className="notice">Loading categories...</div>}
        {error && <div className="notice">{error}</div>}
        {!loading && !error && categories.length === 0 && <div className="notice">No categories yet.</div>}
        <ul className="nav-list">
          {categories.map((category) => {
            const active = location.pathname.includes(`/categories/${category.slug}`);
            return (
              <li key={category.id}>
                <Link
                  to={`${basePath}/categories/${category.slug}`}
                  className={active ? 'active' : undefined}
                  onClick={onNavigate}
                >
                  <span>{category.name}</span>
                  <span className="nav-arrow" aria-hidden="true">
                    <ChevronRight size={12} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
};

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { basePath } = useHelp();
  const brandConfig = useMemo(() => {
    const source = (window as any).__HELP_CENTER_BRAND__ || {};
    return {
      name: source.name || 'Help Center',
      logoUrl: source.logoUrl || ''
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    document.body.classList.add('help-mobile-menu-open');
    return () => document.body.classList.remove('help-mobile-menu-open');
  }, [mobileMenuOpen]);

  return (
    <div className="help-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Sidebar />
      <header className="mobile-topbar">
        <Link to={basePath || '/'} className="brand">
          {brandConfig.logoUrl ? (
            <img className="brand-logo-img" src={brandConfig.logoUrl} alt={`${brandConfig.name} logo`} />
          ) : (
            <span className="brand-logo">A</span>
          )}
          <span>{brandConfig.name}</span>
        </Link>
        <button className="mobile-menu-btn" type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu">
          <Menu size={16} />
        </button>
      </header>
      {mobileMenuOpen && (
        <div className="mobile-sidebar-overlay" onClick={() => setMobileMenuOpen(false)}>
          <div className="mobile-sidebar-drawer" onClick={(event) => event.stopPropagation()}>
            <Sidebar mobile onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      )}
      <div className="help-main">
        <div className="help-main-inner">
          <main id="main-content">{children}</main>
          <footer className="footer">
            Still need help? <a href="/#widget">Contact us</a>
          </footer>
        </div>
      </div>
    </div>
  );
};

const CategoryCard: React.FC<{ category: HelpCategory }> = ({ category }) => {
  const { basePath } = useHelp();
  const articleCount = category.articleCount ?? 0;
  const Icon = getCategoryIcon(category);
  return (
    <Link to={`${basePath}/categories/${category.slug}`} className="card">
      <div className="card-icon" aria-hidden="true">
        <Icon size={18} />
      </div>
      <h4>{category.name}</h4>
      <p>{category.description || `Articles about ${category.name}.`}</p>
      <div className="card-meta">
        <span>{articleCount > 0 ? `${articleCount} articles` : 'Browse articles'}</span>
      </div>
    </Link>
  );
};

const ArticleCard: React.FC<{ article: HelpArticle }> = ({ article }) => {
  const { basePath, categories } = useHelp();
  const location = useLocation();
  const categoryLabel = categories.find((category) => article.categoryIds?.includes(category.id));

  const handleClick = () => {
    const from = location.pathname.includes('/search')
      ? 'search'
      : isCategoryPath(location.pathname, basePath)
        ? 'category'
        : 'home';
    emitEvent('help:openArticle', {
      articleId: article.id,
      from
    });
  };

  return (
    <Link
      to={`${basePath}/articles/${article.slug}`}
      className="card"
      onClick={handleClick}
    >
      <h4>{article.title}</h4>
      <p>{article.excerpt || 'Learn more about this topic.'}</p>
      <div className="card-meta">
        <span>{categoryLabel ? categoryLabel.name : 'Help article'}</span>
        <span>{article.updatedAt ? `Updated ${formatDate(article.updatedAt)}` : ' '}</span>
      </div>
    </Link>
  );
};

const HomePage: React.FC = () => {
  const { categories } = useHelp();

  useEffect(() => {
    setPageMeta({ title: 'Help Center | Adealo', description: DEFAULT_DESCRIPTION, canonical: null, robots: null });
  }, []);

  return (
    <>
      <section className="hero">
        <h1>How can we help you?</h1>
        <p>Ask AI or search our help articles to find answers quickly.</p>
        <SearchBar variant="prominent" />
      </section>
      <section>
        <div className="card-grid">
          {categories.map((category) => (
            <CategoryCard key={category.id} category={category} />
          ))}
          {categories.length === 0 && <div className="notice">No categories yet.</div>}
        </div>
      </section>
    </>
  );
};

const HelpCenterNotFoundPage: React.FC = () => {
  useEffect(() => {
    setPageMeta({
      title: 'Help Center Not Found | Adealo',
      description: 'The requested help center could not be found.',
      canonical: null,
      robots: 'noindex, nofollow'
    });
  }, []);

  return (
    <section className="hero">
      <h1>Help center not found</h1>
      <p>Check the URL slug and try again.</p>
    </section>
  );
};

const RouteNotFoundPage: React.FC = () => {
  const { basePath } = useHelp();

  useEffect(() => {
    setPageMeta({
      title: 'Page Not Found | Adealo Help',
      description: DEFAULT_DESCRIPTION,
      canonical: null,
      robots: 'noindex, nofollow'
    });
  }, []);

  return (
    <section className="hero">
      <h1>Page not found</h1>
      <p>The page you requested does not exist.</p>
      <Link className="filter-pill" to={basePath || '/'}>Go to home</Link>
    </section>
  );
};

const SearchPage: React.FC = () => {
  const { categories, basePath } = useHelp();
  const { registerArticles } = useCache();
  const { articles: popularArticles } = usePopularArticles();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryRaw = searchParams.get('q') || '';
  const queryDisplay = formatQuery(queryRaw);
  const queryNorm = normalizeQuery(queryRaw);
  const selectedCategorySlug = searchParams.get('cat') || '';

  const [articles, setArticles] = useState<HelpArticle[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error' | 'rate_limit'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const activeQueryRef = useRef('');
  const abortRef = useRef<AbortController | null>(null);
  const lastSearchEvent = useRef('');

  useEffect(() => {
    setPageMeta({
      title: queryDisplay ? `Search: ${queryDisplay} | Adealo Help` : 'Search | Adealo Help',
      description: DEFAULT_DESCRIPTION,
      canonical: null,
      robots: 'noindex, follow'
    });
  }, [queryDisplay]);

  useEffect(() => {
    if (!queryNorm) {
      setArticles([]);
      setStatus('idle');
      setMessage(null);
      return;
    }

    if (searchCache.has(queryNorm)) {
      const cached = searchCache.get(queryNorm) || [];
      setArticles(cached);
      setStatus('success');
      setMessage(null);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    activeQueryRef.current = queryNorm;
    setStatus('loading');
    setMessage(null);

    searchArticles(queryDisplay, 12, controller.signal)
      .then((data) => {
        if (activeQueryRef.current !== queryNorm) return;
        searchCache.set(queryNorm, data);
        registerArticles(data);
        setArticles(data);
        setStatus('success');
        setMessage(null);
      })
      .catch((error: ApiError) => {
        if (error?.name === 'AbortError') return;
        if (error?.status === 429) {
          setStatus('rate_limit');
          setMessage('Rate limit reached. Please retry in a moment.');
          return;
        }
        setStatus('error');
        setMessage('We could not load search results.');
      });
  }, [queryDisplay, queryNorm, registerArticles, retryKey]);

  useEffect(() => {
    if (!queryNorm || status !== 'success') return;
    if (lastSearchEvent.current === queryNorm) return;
    lastSearchEvent.current = queryNorm;
    emitEvent('help:search', { query: queryDisplay, resultsCount: articles.length });
  }, [queryNorm, status, articles.length, queryDisplay]);

  const categoryMapById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const categoryMapBySlug = useMemo(
    () => new Map(categories.map((category) => [category.slug, category])),
    [categories]
  );

  const hasCategoryData = useMemo(
    () => articles.some((article) => Array.isArray(article.categoryIds) && article.categoryIds.length > 0),
    [articles]
  );

  const availableCategories = useMemo(() => {
    if (!hasCategoryData) return [] as HelpCategory[];
    const ids = new Set<string>();
    articles.forEach((article) => {
      article.categoryIds?.forEach((id) => ids.add(id));
    });
    return Array.from(ids).map((id) => categoryMapById.get(id)).filter(Boolean) as HelpCategory[];
  }, [articles, categoryMapById, hasCategoryData]);

  const selectedCategory = categoryMapBySlug.get(selectedCategorySlug);

  const filteredArticles = useMemo(() => {
    if (!selectedCategory) return articles;
    return articles.filter((article) => article.categoryIds?.includes(selectedCategory.id));
  }, [articles, selectedCategory]);

  const updateFilter = (slug?: string) => {
    const params = new URLSearchParams(searchParams);
    if (slug) {
      params.set('cat', slug);
    } else {
      params.delete('cat');
    }
    setSearchParams(params);
  };

  const retrySearch = () => {
    if (!queryNorm) return;
    searchCache.delete(queryNorm);
    setRetryKey((prev) => prev + 1);
  };

  const readyForScroll = status === 'success' || status === 'rate_limit' || status === 'error';
  const scrollKey = `${basePath}/search?q=${queryNorm}&cat=${selectedCategorySlug}`;
  useScrollRestoration(scrollKey, readyForScroll);

  const answerSources = filteredArticles.slice(0, 3);
  const answerText = useMemo(() => {
    if (answerSources.length === 0) return '';
    const excerptText = answerSources
      .map((article) => article.excerpt || '')
      .filter(Boolean)
      .join(' ');
    if (excerptText) return truncate(stripHtml(excerptText));
    return 'Browse the sources below for the most relevant guidance.';
  }, [answerSources]);

  const announcement = queryDisplay
    ? `${filteredArticles.length} results for "${queryDisplay}"`
    : '';

  return (
    <>
      <section className="hero">
        <h1>Search results</h1>
        <p>Results for "{queryDisplay || '...'}"</p>
        <SearchBar variant="prominent" />
      </section>
      <div className="sr-only" aria-live="polite">{announcement}</div>
      {status === 'loading' && articles.length === 0 && (
        <section className="card-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={`skeleton-${index}`} className="card skeleton-card">
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" style={{ marginTop: 10 }} />
            </div>
          ))}
        </section>
      )}
      {status === 'loading' && articles.length > 0 && (
        <div className="notice">Updating results…</div>
      )}
      {status === 'rate_limit' && message && (
        <div className="notice">{message} <button className="filter-pill" onClick={retrySearch}>Retry</button></div>
      )}
      {status === 'error' && message && (
        <div className="notice error">{message} <button className="filter-pill" onClick={retrySearch}>Retry</button></div>
      )}
      {queryNorm && filteredArticles.length > 0 && (
        <section className="answer-panel">
          <div className="answer-title">Suggested answer</div>
          <div>{answerText}</div>
          <div className="answer-source">Based on these articles:</div>
          <div className="filter-bar">
            {answerSources.map((article) => (
              <Link key={article.id} to={`${basePath}/articles/${article.slug}`}>
                {article.title}
              </Link>
            ))}
          </div>
        </section>
      )}
      {hasCategoryData && availableCategories.length > 0 && (
        <section>
          <div className="filter-bar">
            <button
              className={`filter-pill ${!selectedCategorySlug ? 'active' : ''}`}
              onClick={() => updateFilter()}
            >
              All
            </button>
            {availableCategories.map((category) => (
              <button
                key={category.id}
                className={`filter-pill ${selectedCategorySlug === category.slug ? 'active' : ''}`}
                onClick={() => updateFilter(category.slug)}
              >
                {category.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {queryNorm && status !== 'loading' && filteredArticles.length === 0 && (
        <section>
          <div className="notice">No results found. Try another search or browse categories.</div>
          <div className="card-grid">
            {categories.slice(0, 4).map((category) => (
              <CategoryCard key={category.id} category={category} />
            ))}
            {popularArticles.slice(0, 4).map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        </section>
      )}
      {filteredArticles.length > 0 && (
        <section>
          <div className="card-grid">
            {filteredArticles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        </section>
      )}
    </>
  );
};

const CategoryPage: React.FC = () => {
  const { slug } = useParams();
  const { basePath } = useHelp();
  const { registerArticles } = useCache();
  const [category, setCategory] = useState<HelpCategory | null>(null);
  const [articles, setArticles] = useState<HelpArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setPageMeta({
      title: `${slug} | Adealo Help`,
      description: DEFAULT_DESCRIPTION,
      canonical: null,
      robots: null
    });
  }, [slug]);

  useEffect(() => {
    let mounted = true;
    if (!slug) return;
    const controller = new AbortController();

    setLoading(true);
    setCategory(null);
    setArticles([]);
    getCategoryArticles(slug, controller.signal)
      .then((data) => {
        if (!mounted) return;
        setCategory(data.category);
        setArticles(data.articles || []);
        registerArticles(data.articles || []);
        setError(null);
      })
      .catch((err: ApiError) => {
        if (!mounted) return;
        if (err?.status === 404 && (err?.code === 'TEAM_NOT_FOUND' || err?.code === 'HELP_CENTER_DISABLED')) {
          setError('Help center not found');
          return;
        }
        if (err?.status === 404 && err?.code === 'CATEGORY_NOT_FOUND') {
          setError('Category not found');
          return;
        }
        setError('Unable to load category');
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [slug, registerArticles]);

  const readyForScroll = !loading;
  useScrollRestoration(`${basePath}/categories/${slug}`, readyForScroll);

  return (
    <>
      <section className="hero">
        <div className="breadcrumbs">
          <Link to={basePath || '/'}>Home</Link> / <span>{category?.name || 'Category'}</span>
        </div>
        <h1>{category?.name || 'Category'}</h1>
        <p>{category?.description || 'Browse guides and answers for this topic.'}</p>
      </section>
      {loading && <div className="notice">Loading articles...</div>}
      {error && <div className="notice error">{error}</div>}
      {!loading && !error && (
        <section>
          <div className="card-grid">
            {articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
          {articles.length === 0 && <div className="notice">No articles yet.</div>}
        </section>
      )}
    </>
  );
};

const ArticlePage: React.FC = () => {
  const { slug } = useParams();
  const { categories, basePath } = useHelp();
  const { registerArticles } = useCache();
  const [article, setArticle] = useState<HelpArticleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<'positive' | 'neutral' | 'negative' | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (!slug) return;
    const controller = new AbortController();

    setLoading(true);
    setArticle(null);
    getArticle(slug, controller.signal)
      .then((data) => {
        if (!mounted) return;
        setArticle(data);
        registerArticles([data]);
        setError(null);
      })
      .catch((err: ApiError) => {
        if (!mounted) return;
        if (err?.status === 404 && (err?.code === 'TEAM_NOT_FOUND' || err?.code === 'HELP_CENTER_DISABLED')) {
          setError('Help center not found');
          return;
        }
        setError('Article not found');
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [slug, registerArticles]);

  useEffect(() => {
    if (!article) return;
    const description = article.excerpt
      ? article.excerpt
      : article.body
        ? truncate(stripHtml(article.body), 160)
        : DEFAULT_DESCRIPTION;
    setPageMeta({
      title: `${article.title} | Adealo Help`,
      description,
      canonical: `${window.location.origin}${window.location.pathname}`,
      robots: null
    });
  }, [article]);

  const body = article?.body ? DOMPurify.sanitize(article.body) : '';
  const { html: articleHtml, toc } = useMemo(() => buildArticleHtmlWithToc(body), [body]);
  const primaryCategory = categories.find((category) => article?.categoryIds?.includes(category.id));
  const brandName = useMemo(() => {
    const source = (window as any).__HELP_CENTER_BRAND__ || {};
    return source.name || 'our team';
  }, []);
  const authorName = article?.authorName || brandName;
  const authorTitle = article?.authorTitle || `Written by ${authorName}`;
  const updatedLabel = formatRelativeDate(article?.updatedAt) || formatDate(article?.updatedAt);

  const handleFeedback = (value: 'positive' | 'neutral' | 'negative') => {
    setFeedback(value);
    setFeedbackSent(false);
    if (article?.id) {
      emitEvent('help:articleFeedback', { articleId: article.id, helpful: value === 'positive' });
    }
  };

  const submitFeedbackNote = () => {
    if (!article?.id || !feedback || feedback === 'positive') return;
    emitEvent('help:articleFeedback', {
      articleId: article.id,
      helpful: false,
      sentiment: feedback,
      reason: feedbackNote.trim()
    });
    setFeedbackSent(true);
    setFeedbackNote('');
  };

  const renderFeedback = () => {
    const showForm = feedback === 'neutral' || feedback === 'negative';
    return (
      <div className="article-feedback-box">
        <h3>Was this helpful?</h3>
        <div className="reaction-row" role="group" aria-label="Article feedback">
          <button
            type="button"
            className={`reaction-btn positive ${feedback === 'positive' ? 'active' : ''}`}
            onClick={() => handleFeedback('positive')}
            aria-label="Helpful"
            title="Helpful"
          >
            <Smile size={18} />
          </button>
          <button
            type="button"
            className={`reaction-btn neutral ${feedback === 'neutral' ? 'active' : ''}`}
            onClick={() => handleFeedback('neutral')}
            aria-label="Partly helpful"
            title="Partly helpful"
          >
            <Meh size={18} />
          </button>
          <button
            type="button"
            className={`reaction-btn negative ${feedback === 'negative' ? 'active' : ''}`}
            onClick={() => handleFeedback('negative')}
            aria-label="Not helpful"
            title="Not helpful"
          >
            <Frown size={18} />
          </button>
        </div>
        {feedback === 'positive' && <p className="feedback-note">Thanks for your feedback.</p>}
        {showForm && (
          <div className="feedback-form">
            <textarea
              value={feedbackNote}
              onChange={(event) => setFeedbackNote(event.target.value)}
              placeholder="How can we improve?"
              rows={3}
            />
            <div className="feedback-actions">
              <button
                type="button"
                className="feedback-cancel"
                onClick={() => {
                  setFeedback(null);
                  setFeedbackNote('');
                  setFeedbackSent(false);
                }}
                aria-label="Cancel feedback"
              >
                <X size={16} />
              </button>
              <button type="button" className="feedback-submit" onClick={submitFeedbackNote}>
                Submit
              </button>
            </div>
            {feedbackSent && <p className="feedback-note">Thank you. We use this to improve the docs.</p>}
            <p className="feedback-contact">
              Still stuck? <a href="/#widget">Contact support</a>
            </p>
          </div>
        )}
      </div>
    );
  };

  const renderAuthor = () => {
    if (!article) return null;
    return (
      <div className="article-author">
        {article.authorAvatarUrl ? (
          <img
            src={article.authorAvatarUrl}
            alt={authorName}
            className="author-avatar"
          />
        ) : (
          <span className="author-avatar-fallback" aria-hidden="true">
            {getInitials(authorName)}
          </span>
        )}
        <div>
          <div className="author-name">{authorTitle}</div>
          {updatedLabel && <div className="author-updated">Last updated {updatedLabel}</div>}
        </div>
      </div>
    );
  };

  useEffect(() => {
    if (!articleHtml || typeof window === 'undefined') return;
    const hash = window.location.hash;
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    if (!id) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ block: 'start' });
      }
    });
  }, [articleHtml]);

  const scrollKey = `${basePath}/articles/${slug}`;
  const readyForScroll = !loading;
  useScrollRestoration(scrollKey, readyForScroll);

  const handleArticleAnchor = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    if (typeof window === 'undefined') return;
    window.history.replaceState(null, '', `#${id}`);
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderTocMobile = () => {
    if (toc.length === 0) return null;
    return (
      <div className="article-mobile-toc">
        {toc.map((item) => (
          <a
            key={`mobile-${item.id}`}
            href={`#${item.id}`}
            onClick={(event) => handleArticleAnchor(event, item.id)}
          >
            {item.text}
          </a>
        ))}
      </div>
    );
  };

  const renderTocDesktop = () => {
    if (toc.length === 0) return null;
    return (
      <div className="article-toc">
        <h3>On this page</h3>
        <nav>
          {toc.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(event) => handleArticleAnchor(event, item.id)}
              className={item.level === 3 ? 'toc-sub' : ''}
            >
              {item.text}
            </a>
          ))}
        </nav>
      </div>
    );
  };

  const renderBody = () => {
    if (articleHtml) {
      return <div dangerouslySetInnerHTML={{ __html: articleHtml }} />;
    }
    if (article?.excerpt) return <p>{article.excerpt}</p>;
    return <p>No article content yet.</p>;
  };

  return (
    <>
      {loading && <div className="notice">Loading article...</div>}
      {error && <div className="notice error">{error}</div>}
      {!loading && article && (
        <section className="article-layout">
          <article className="article-main article-body">
            <div className="breadcrumbs">
              <Link to={basePath || '/'}>Home</Link>
              {primaryCategory && (
                <>
                  / <Link to={`${basePath}/categories/${primaryCategory.slug}`}>{primaryCategory.name}</Link>
                </>
              )}
              / <span>{article.title}</span>
            </div>
            <h1>{article.title}</h1>
            {article.excerpt && <p className="article-lead">{article.excerpt}</p>}
            {renderAuthor()}
            {renderTocMobile()}
            {renderBody()}
          </article>
          <aside className="article-aside">
            {renderTocDesktop()}
            {renderFeedback()}
          </aside>
        </section>
      )}
    </>
  );
};

const HelpContent: React.FC = () => {
  const { teamMissing } = useHelp();

  if (teamMissing) {
    return (
      <Layout>
        <HelpCenterNotFoundPage />
      </Layout>
    );
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/articles/:slug" element={<ArticlePage />} />
        <Route path="/categories/:slug" element={<CategoryPage />} />
        <Route path="/:teamSlug" element={<HomePage />} />
        <Route path="/:teamSlug/search" element={<SearchPage />} />
        <Route path="/:teamSlug/articles/:slug" element={<ArticlePage />} />
        <Route path="/:teamSlug/categories/:slug" element={<CategoryPage />} />
        <Route path="*" element={<RouteNotFoundPage />} />
      </Routes>
    </Layout>
  );
};

const HelpApp: React.FC = () => {
  return (
    <HelpProvider>
      <SearchInputProvider>
        <HelpContent />
      </SearchInputProvider>
    </HelpProvider>
  );
};

export default HelpApp;
