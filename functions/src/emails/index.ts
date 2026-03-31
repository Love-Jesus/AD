import { Resend } from 'resend';
import { getDefaultFromEmail, getDefaultFromName, getEmailContext, resendApiKey } from './config';
import { filterSuppressedRecipients } from './suppressions';
import { renderTemplate } from './templates';
import type {
  EmailTemplatePayload,
  RenderedEmail,
  TransactionalEmailTemplateName
} from './types';

export { resendApiKey };
export { getEmailContext } from './config';
export type { TransactionalEmailTemplateName, EmailTemplatePayload, RenderedEmail } from './types';

export function renderTransactionalEmail(
  template: TransactionalEmailTemplateName,
  payload: EmailTemplatePayload
): RenderedEmail {
  const context = getEmailContext();
  return renderTemplate(template, payload, context);
}

export async function sendTransactionalEmail(params: {
  apiKey: string;
  template: TransactionalEmailTemplateName;
  payload: EmailTemplatePayload;
  to: string | string[];
  from?: string;
  replyTo?: string;
  tags?: Array<{ name: string; value: string }>;
  headers?: Record<string, string>;
}): Promise<RenderedEmail> {
  const context = getEmailContext();
  const rendered = renderTemplate(params.template, params.payload, context);

  const fromAddress = params.from || `${getDefaultFromName()} <${getDefaultFromEmail()}>`;
  const toList = Array.isArray(params.to) ? params.to : [params.to];
  const { allowed, suppressed } = await filterSuppressedRecipients(toList);

  if (!allowed.length) {
    console.warn(`Skipping email template ${params.template}; all recipients are suppressed`, {
      recipients: suppressed
    });
    return rendered;
  }

  const resend = new Resend(params.apiKey);
  await resend.emails.send({
    from: fromAddress,
    to: allowed,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    ...(params.headers ? { headers: params.headers } : {}),
    tags: [
      { name: 'template', value: params.template },
      { name: 'provider', value: 'resend' },
      ...(params.tags || [])
    ]
  });

  if (suppressed.length) {
    console.warn(`Skipped suppressed recipients for template ${params.template}`, { suppressed });
  }

  return rendered;
}
