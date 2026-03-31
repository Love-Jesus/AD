"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readString = readString;
exports.readNumber = readNumber;
exports.firstName = firstName;
exports.formatDate = formatDate;
exports.money = money;
exports.infoRows = infoRows;
function readString(payload, key, fallback = '') {
    const value = payload[key];
    if (typeof value === 'string')
        return value;
    if (typeof value === 'number' || typeof value === 'boolean')
        return String(value);
    return fallback;
}
function readNumber(payload, key, fallback = 0) {
    const value = payload[key];
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim()) {
        const num = Number(value);
        if (Number.isFinite(num))
            return num;
    }
    return fallback;
}
function firstName(name) {
    const trimmed = name.trim();
    if (!trimmed)
        return 'there';
    return trimmed.split(/\s+/)[0] || 'there';
}
function formatDate(value, fallback = 'soon') {
    if (!value.trim())
        return fallback;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime()))
        return value;
    return parsed.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    });
}
function money(amount, currency) {
    if (!Number.isFinite(amount))
        return '';
    const normalizedCurrency = currency || 'USD';
    try {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: normalizedCurrency.toUpperCase()
        }).format(amount);
    }
    catch {
        return `${amount.toFixed(2)} ${normalizedCurrency.toUpperCase()}`;
    }
}
function infoRows(entries) {
    return entries
        .filter((entry) => Boolean(entry.value && entry.value.trim()))
        .map((entry) => ({ label: entry.label, value: entry.value }));
}
//# sourceMappingURL=helpers.js.map