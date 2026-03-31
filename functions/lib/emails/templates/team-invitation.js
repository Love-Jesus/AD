"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderTeamInvitation = void 0;
const base_1 = require("../layout/base");
const helpers_1 = require("./helpers");
const renderTeamInvitation = (payload, context) => {
    const userName = (0, helpers_1.firstName)((0, helpers_1.readString)(payload, 'userName', 'there'));
    const inviterName = (0, helpers_1.readString)(payload, 'inviterName', 'A team admin');
    const teamName = (0, helpers_1.readString)(payload, 'teamName', 'your team');
    const invitationUrl = (0, helpers_1.readString)(payload, 'invitationUrl', `${context.appBaseUrl}/signup`);
    return (0, base_1.renderEmailLayout)({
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
    }, context);
};
exports.renderTeamInvitation = renderTeamInvitation;
//# sourceMappingURL=team-invitation.js.map