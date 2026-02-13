# Firebase Trigger Email Extension Setup

## Email Template Configuration

The invitation system uses Firebase Trigger Email extension with SendGrid. Here's how to set up the email template:

### 1. Template Name
Use template name: `team-invitation`

### 2. Email Template HTML
```html
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Team Invitation - Adealo</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        .header {
            text-align: center;
            padding: 20px 0;
            border-bottom: 1px solid #eee;
        }
        .content {
            padding: 30px 0;
        }
        .button {
            display: inline-block;
            padding: 12px 24px;
            background-color: #007bff;
            color: white;
            text-decoration: none;
            border-radius: 6px;
            font-weight: 500;
            margin: 20px 0;
        }
        .footer {
            border-top: 1px solid #eee;
            padding: 20px 0;
            font-size: 14px;
            color: #666;
            text-align: center;
        }
        .team-info {
            background-color: #f8f9fa;
            padding: 20px;
            border-radius: 8px;
            margin: 20px 0;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>You're invited to join a team!</h1>
    </div>
    
    <div class="content">
        <p>Hi there,</p>
        
        <p><strong>{{inviterName}}</strong> has invited you to join their team on Adealo.</p>
        
        <div class="team-info">
            <h3>Team Details:</h3>
            <p><strong>Team:</strong> {{teamName}}</p>
            <p><strong>Role:</strong> {{role}}</p>
        </div>
        
        <p>Click the button below to accept the invitation and join the team:</p>
        
        <div style="text-align: center;">
            <a href="{{invitationUrl}}" class="button">Accept Invitation</a>
        </div>
        
        <p><small>This invitation will expire in {{expirationHours}} hours.</small></p>
        
        <p>If you're having trouble with the button above, copy and paste this link into your browser:</p>
        <p style="word-break: break-all; color: #007bff;">{{invitationUrl}}</p>
    </div>
    
    <div class="footer">
        <p>This invitation was sent by Adealo on behalf of {{inviterName}}.</p>
        <p>If you didn't expect this invitation, you can safely ignore this email.</p>
    </div>
</body>
</html>
```

### 3. Template Variables
The template uses these variables that are passed from the invitation service:
- `{{inviterName}}` - Name of the person who sent the invitation
- `{{teamName}}` - Name of the team being joined
- `{{role}}` - Role being assigned (admin/member)
- `{{invitationUrl}}` - Full URL to accept the invitation
- `{{expirationHours}}` - Number of hours until expiration (48)

### 4. SendGrid Template Setup
**IMPORTANT**: You need to create this template in your SendGrid account:

1. **Log into SendGrid Dashboard**
2. **Go to Email API → Dynamic Templates**
3. **Click "Create a Dynamic Template"**
4. **Name it**: `team-invitation`
5. **Add a Version** and paste the HTML template above
6. **Save and note the Template ID**

**✅ COMPLETED**: Template ID `d-4673dea44c0544218b8ffba87c415b2d` is now configured in the system.

### 5. Firebase Extension Configuration
Your Firebase Trigger Email extension is configured with:
- **Collection name**: `mail` ✓
- **SendGrid API Key**: Your SendGrid API key ✓
- **Default from email**: `hello@adealo.com` ✓
- **Default reply-to email**: `hello@adealo.com` ✓

### 5. Testing
To test the email system:
1. Go to Settings page
2. Click "Invite Member"
3. Enter an email address and select a role
4. Click "Send Invitation"
5. Check that the email document is created in the `mail` collection
6. Verify the email is sent via SendGrid

### 6. Invitation Flow
1. User clicks "Invite Member" in Settings
2. `createInvitation` service creates invitation record
3. `sendInvitationEmail` creates document in `mail` collection
4. Firebase Trigger Email extension processes the document
5. SendGrid sends the email using the template
6. Recipient clicks link and goes to signup/invitation acceptance flow
