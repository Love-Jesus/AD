import type { EmailLayoutInput, EmailTemplateContext, RenderedEmail } from '../types';
import { escapeHtml, renderButton, renderCodeBlock, renderInfoRows, renderParagraphs } from './components';

function normalizeUrl(url: string): string {
  try {
    return new URL(url).toString();
  } catch {
    return url;
  }
}

function buildTextVersion(input: EmailLayoutInput, context: EmailTemplateContext): string {
  const lines: string[] = [];
  lines.push(input.subject);
  lines.push('');
  lines.push(`${input.greeting},`);
  lines.push('');

  input.paragraphs.forEach((line) => {
    lines.push(line);
  });

  if (input.infoRows?.length) {
    lines.push('');
    input.infoRows.forEach((row) => lines.push(`${row.label}: ${row.value}`));
  }

  if (input.codeBlock) {
    lines.push('');
    lines.push(input.codeBlock);
  }

  if (input.primaryCta) {
    lines.push('');
    lines.push(`${input.primaryCta.label}: ${input.primaryCta.url}`);
  }

  if (input.secondaryCta) {
    lines.push(`${input.secondaryCta.label}: ${input.secondaryCta.url}`);
  }

  if (input.fallbackUrl) {
    lines.push('');
    lines.push(`If the button does not work, use this link: ${input.fallbackUrl}`);
  }

  if (input.secondaryText) {
    lines.push('');
    lines.push(input.secondaryText);
  }

  if (input.supportNote) {
    lines.push('');
    lines.push(input.supportNote);
  }

  lines.push('');
  lines.push(context.companyName);
  lines.push('');
  lines.push(`If you need help, contact us at ${context.supportEmail}.`);
  lines.push('');
  lines.push("You're receiving this email because you have an Adealo account or interacted with Adealo services.");
  lines.push('');
  lines.push('For account and billing notifications, these emails are transactional and required for service-related communication.');

  return lines.join('\n');
}

export function renderEmailLayout(input: EmailLayoutInput, context: EmailTemplateContext): RenderedEmail {
  const fallbackUrl = input.fallbackUrl || input.primaryCta?.url || '';
  const fallbackLabel = input.fallbackLabel || 'If the button does not work, use this link:';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(input.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f5f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preview)}</div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f8;padding:28px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;">
            <tr>
              <td align="center" style="padding:8px 0 18px 0;">
                <img src="${escapeHtml(normalizeUrl(context.logoUrl))}" alt="Adealo" width="190" style="display:block;border:0;outline:none;text-decoration:none;width:190px;max-width:80%;height:auto;" />
              </td>
            </tr>

            <tr>
              <td style="background:#ffffff;border-radius:14px;padding:34px 30px;box-shadow:0 1px 3px rgba(15,23,42,0.08);">
                <h1 style="margin:0 0 16px 0;color:#0f172a;font-size:28px;line-height:34px;font-weight:700;">${escapeHtml(input.title)}</h1>
                <p style="margin:0 0 16px 0;color:#0f172a;font-size:16px;line-height:26px;">${escapeHtml(input.greeting)},</p>

                ${renderParagraphs(input.paragraphs)}
                ${renderInfoRows(input.infoRows || [])}
                ${input.codeBlock ? renderCodeBlock(input.codeBlock) : ''}

                ${input.primaryCta ? `<div style="margin:22px 0 14px 0;">${renderButton(input.primaryCta)}</div>` : ''}
                ${input.secondaryCta ? `<div style="margin:0 0 14px 0;">${renderButton(input.secondaryCta)}</div>` : ''}

                ${fallbackUrl ? `<p style="margin:10px 0 0 0;color:#475569;font-size:13px;line-height:20px;">${escapeHtml(fallbackLabel)} <a href="${escapeHtml(normalizeUrl(fallbackUrl))}" style="color:#0f172a;text-decoration:underline;word-break:break-all;">${escapeHtml(normalizeUrl(fallbackUrl))}</a></p>` : ''}

                ${input.secondaryText ? `<p style="margin:16px 0 0 0;color:#334155;font-size:14px;line-height:22px;">${escapeHtml(input.secondaryText)}</p>` : ''}
                ${input.supportNote ? `<p style="margin:14px 0 0 0;color:#334155;font-size:14px;line-height:22px;">${escapeHtml(input.supportNote)}</p>` : ''}
              </td>
            </tr>

            <tr>
              <td style="padding:18px 6px 0 6px;">
                <p style="margin:0 0 10px 0;color:#475569;font-size:12px;line-height:19px;">${escapeHtml(context.companyName)}</p>
                <p style="margin:0 0 10px 0;color:#475569;font-size:12px;line-height:19px;">If you need help, contact us at <a href="mailto:${escapeHtml(context.supportEmail)}" style="color:#334155;">${escapeHtml(context.supportEmail)}</a>.</p>
                <p style="margin:0 0 10px 0;color:#64748b;font-size:12px;line-height:19px;">You're receiving this email because you have an Adealo account or interacted with Adealo services.</p>
                <p style="margin:0;color:#64748b;font-size:12px;line-height:19px;">For account and billing notifications, these emails are transactional and required for service-related communication.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject: input.subject,
    preview: input.preview,
    html,
    text: buildTextVersion(input, context)
  };
}
