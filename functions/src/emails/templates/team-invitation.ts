import { renderEmailLayout } from '../layout/base';
import type { EmailTemplateRenderer } from '../types';
import { firstName, readString } from './helpers';

export const renderTeamInvitation: EmailTemplateRenderer = (payload, context) => {
  const userName = firstName(readString(payload, 'userName', 'there'));
  const inviterName = readString(payload, 'inviterName', 'A team admin');
  const teamName = readString(payload, 'teamName', 'your team');
  const invitationUrl = readString(payload, 'invitationUrl', `${context.appBaseUrl}/signup`);

  return renderEmailLayout(
    {
      subject: "You've been invited to join Adealo",
      preview: 'Join your team on Adealo and start collaborating.',
      title: "You've been invited",
      greeting: `Hi ${userName}`,
      paragraphs: [
        `${inviterName} invited you to join ${teamName} on Adealo.`,
        'Accept the invitation to access your workspace, collaborate with your team, and get started.'
      ],
      primaryCta: {
        label: 'Accept invitation',
        url: invitationUrl
      },
      fallbackUrl: invitationUrl,
      supportNote: "If you weren't expecting this invitation, you can safely ignore this email."
    },
    context
  );
};
