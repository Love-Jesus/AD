"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeHtml = escapeHtml;
exports.renderButton = renderButton;
exports.renderInfoRows = renderInfoRows;
exports.renderParagraphs = renderParagraphs;
exports.renderCodeBlock = renderCodeBlock;
function escapeHtml(value) {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function renderButton(cta) {
    const safeUrl = escapeHtml(cta.url);
    const safeLabel = escapeHtml(cta.label);
    return `<a href="${safeUrl}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:8px;font-size:15px;line-height:20px;font-weight:600;min-height:44px;box-sizing:border-box;">${safeLabel}</a>`;
}
function renderInfoRows(rows) {
    if (!rows.length)
        return '';
    const tableRows = rows
        .map((row) => {
        const label = escapeHtml(row.label);
        const value = escapeHtml(row.value);
        return `<tr><td style="padding:8px 0;color:#64748b;font-size:14px;line-height:20px;vertical-align:top;">${label}</td><td style="padding:8px 0;color:#0f172a;font-size:14px;line-height:20px;text-align:right;font-weight:600;vertical-align:top;">${value}</td></tr>`;
    })
        .join('');
    return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 6px 0;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">${tableRows}</table>`;
}
function renderParagraphs(paragraphs) {
    return paragraphs
        .map((paragraph) => `<p style="margin:0 0 14px 0;color:#0f172a;font-size:16px;line-height:26px;">${escapeHtml(paragraph)}</p>`)
        .join('');
}
function renderCodeBlock(code) {
    if (!code.trim())
        return '';
    return `<pre style="margin:18px 0;padding:14px 16px;background:#0f172a;color:#e2e8f0;border-radius:8px;overflow:auto;font-size:13px;line-height:20px;white-space:pre-wrap;word-break:break-word;">${escapeHtml(code)}</pre>`;
}
//# sourceMappingURL=components.js.map