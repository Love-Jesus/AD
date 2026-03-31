import type { EmailInfoRow, EmailTemplatePayload } from '../types';

export function readString(payload: EmailTemplatePayload, key: string, fallback = ''): string {
  const value = payload[key];
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
}

export function readNumber(payload: EmailTemplatePayload, key: string, fallback = 0): number {
  const value = payload[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const num = Number(value);
    if (Number.isFinite(num)) return num;
  }
  return fallback;
}

export function firstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'there';
  return trimmed.split(/\s+/)[0] || 'there';
}

export function formatDate(value: string, fallback = 'soon'): string {
  if (!value.trim()) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
}

export function money(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return '';
  const normalizedCurrency = currency || 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: normalizedCurrency.toUpperCase()
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${normalizedCurrency.toUpperCase()}`;
  }
}

export function infoRows(entries: Array<{ label: string; value?: string }>): EmailInfoRow[] {
  return entries
    .filter((entry) => Boolean(entry.value && entry.value.trim()))
    .map((entry) => ({ label: entry.label, value: entry.value as string }));
}
