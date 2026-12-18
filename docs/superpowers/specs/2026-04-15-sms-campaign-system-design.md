# SMS Campaign System Design

**Date:** 2026-04-15  
**Status:** Approved  
**Component:** cediwise-dashboard

---

## Overview

Add SMS messaging capability to the admin dashboard for reaching phone-auth users (users who signed up with phone number instead of email). The SMS system mirrors the existing email campaign system, ensuring consistent messaging across both channels.

---

## Problem Statement

Some users signed up with phone number instead of email. Their "email" is formatted as `233XXXXXXXXX@cediwise.phone`. These users cannot be reached by email. We need to send them SMS messages for:
- Follow-up campaigns (inactive user outreach)
- Broadcast notifications (new features, updates)
- Individual user outreach

---

## Detection Logic

Users who signed up with phone are identified by:

```typescript
// lib/utils/users.ts - already exists
function isCediwisePhoneUser(email: string | null): boolean {
  return !!email?.toLowerCase().includes("cediwise.phone");
}
```

Primary contact resolution:

```typescript
function getPrimaryContact(email: string | null, phone: string | null) {
  if (isCediwisePhoneUser(email) && phone) {
    return { primary: phone, secondary: email };
  }
  // ... existing logic
}
```

---

## Design Decisions

### 1. Users Table Actions

The users table already shows the primary contact (phone for phone-auth users, email for email users). Actions should be dynamic:

| User Type | Email Column | Action Button |
|-----------|--------------|---------------|
| Email user | user@email.com | "Email" button |
| Phone user | 233XXXXXXXXX | "SMS" button |
| Both (if any) | Show both | "Email" and "SMS" buttons |

**Implementation:** Update `users-table.tsx` to:
- Import `isCediwisePhoneUser` and `getPrimaryContact`
- Show "SMS" button when user has phone and `isCediwisePhoneUser(email)` is true
- Show "Email" button when user has valid email (existing logic)

### 2. SMS Composer Dialog

**File:** `components/sms/sms-composer-dialog.tsx`

Follows the same pattern as `EmailComposerDialog` with these differences:

| Aspect | Email Composer | SMS Composer |
|--------|----------------|--------------|
| Character limit | Unlimited | 160 (single SMS) |
| Segment count | N/A | 1-3 based on length |
| CTA | URL button | Deep link in message |
| Template | Full HTML email | Plain text, concise |

**Template mapping:**

| Email Template | SMS Template | Example |
|----------------|--------------|---------|
| general_update | general_update | "A quick update from CediWise..." |
| app_update | app_update | "New features on CediWise! Update your app now..." |
| customer_checkin | customer_checkin | "How is your CediWise experience? We'd love your feedback..." |
| support_response | support_response | "You have a support update from CediWise..." |
| feedback_followup | feedback_followup | "Thanks for your feedback on CediWise..." |
| educational_tip | educational_tip | "Quick tip: [financial tip]..." |
| maintenance_notice | maintenance_notice | "Quick maintenance notice from CediWise..." |
| join_beta | join_beta | "Join the CediWise Beta! Download here: [url]..." |

### 3. SMS Page

**File:** `app/(dashboard)/sms/page.tsx`

Parallel to the emails page:

```
/sms
├── page.tsx              # SMS page with composer and history
├── campaigns-table.tsx   # SMS campaign history table
└── composer.tsx          # SMS composer form (can reuse dialog)
```

**Features:**
- SMS campaign composer with template selector
- Campaign history table (message, recipients count, status, timestamp)
- Similar layout to `/emails` page

### 4. AgooSMS Integration

**Endpoint:** `POST https://api.agoosms.com/v1/sms/send`

**Request:**
```json
{
  "to": "+233534578211",
  "message": "Hello from CediWise!"
}
```

**Headers:**
```
X-API-Key: {AGOO_SMS_API_KEY}
Content-Type: application/json
```

**Response:**
```json
{
  "success": true,
  "data": {
    "messageId": "...",
    "to": "...",
    "segments": 1,
    "cost": 0.03,
    "balance": 4.85,
    "status": "SENDING"
  }
}
```

### 5. SMS Campaign Storage

**Table:** `sms_campaigns`

| Column | Type | Description |
|--------|------|-------------|
| id | uuid | Primary key |
| template_key | text | EmailTemplateKey value |
| message | text | The SMS content sent |
| recipient_count | integer | Number of recipients |
| status | text | QUEUED, SENT, PARTIAL, FAILED |
| sent_by | uuid | Admin user ID |
| created_at | timestamp | Creation time |

**Action:** `lib/actions/sms.ts`
- `queueSmsCampaign()` - Queue SMS for one or more recipients
- `listSmsCampaigns()` - Paginated campaign history

---

## Data Flow

### Individual SMS (User Detail Page)
1. Admin clicks "SMS" on user row or user detail page
2. `SmsComposerDialog` opens with user pre-selected
3. Admin selects template or writes custom message
4. On submit → `queueSmsCampaign()` action
5. Action calls AgooSMS API
6. Campaign logged to `sms_campaigns` table
7. User receives SMS

### Bulk SMS (Multi-select)
1. Admin selects multiple users in table
2. "Send SMS" button appears with count
3. Opens `SmsComposerDialog` with all phone-auth users pre-selected
4. Same flow as individual

---

## Components to Create

1. `components/sms/sms-composer-dialog.tsx` - Main SMS dialog
2. `components/sms/sms-template-data.ts` - Template definitions with SMS versions
3. `lib/actions/sms.ts` - Server actions for SMS operations
4. `app/(dashboard)/sms/page.tsx` - SMS page
5. `app/(dashboard)/sms/campaigns-table.tsx` - Campaign history table
6. `supabase/migrations/xxx_create_sms_campaigns.sql` - Database migration

---

## Components to Modify

1. `app/(dashboard)/users/users-table.tsx` - Add dynamic SMS button
2. `app/(dashboard)/users/[id]/page.tsx` - Add SMS option to user detail
3. `.env.local` - Already has `AGOO_SMS_API_KEY` configured ✓

---

## Error Handling

| Error | User Message | Action |
|-------|--------------|--------|
| Invalid API key | "SMS service not configured" | Check AGOO_SMS_API_KEY |
| Insufficient balance | "SMS failed: insufficient credit" | Admin notification |
| Invalid phone format | "Invalid phone number" | Validation before send |
| Rate limited | "Too many requests, try again" | Show retry button |
| Network error | "Failed to send SMS" | Retry option |

---

## Environment Variables

Required in `.env.local`:
```
AGOO_SMS_API_KEY=agoo_live_xxxxx  # Already configured ✓
```

---

## Acceptance Criteria

1. [ ] Users table shows "SMS" button for phone-auth users
2. [ ] Users table shows "Email" button for email users (existing)
3. [ ] SMS Composer Dialog opens with template selector
4. [ ] SMS templates mirror email templates
5. [ ] Character count shows remaining characters
6. [ ] Single SMS sent for messages ≤ 160 chars
7. [ ] Multi-segment SMS for longer messages
8. [ ] Campaign logged to database
9. [ ] SMS page shows campaign history
10. [ ] Individual user SMS from detail page works
11. [ ] Bulk SMS to multiple users works
