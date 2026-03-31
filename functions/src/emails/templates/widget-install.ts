import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderWidgetInstall: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const workspaceName = readString(payload, 'workspaceName', 'Your workspace');
  const widgetName = readString(payload, 'widgetName', 'your widget');
  const installUrl = readString(payload, 'installUrl', `${context.appBaseUrl}/widgets`);
  const embedCode = readString(
    payload,
    'embedCode',
    `<script src="https://adealo.com/dist/widget.js" data-widget-id="YOUR_WIDGET_ID" async></script>`
  );

  return renderEmailLayout(
    {
      subject: 'Install your Adealo widget',
      preview: 'Complete your widget setup and start collecting leads.',
      title: 'Your widget is ready to install',
      greeting: `Hi ${userName}`,
      paragraphs: [
        `Your widget ${widgetName} is ready.`,
        'Install it on your site to start capturing leads, conversations, or bookings from visitors.',
        'Setup usually only takes a few minutes.'
      ],
      infoRows: [{ label: 'Workspace', value: workspaceName }],
      codeBlock: embedCode,
      primaryCta: {
        label: 'Install widget',
        url: installUrl
      },
      fallbackUrl: installUrl,
      secondaryText: 'Need help? Visit your setup guide with the button above.'
    },
    context
  );
};
