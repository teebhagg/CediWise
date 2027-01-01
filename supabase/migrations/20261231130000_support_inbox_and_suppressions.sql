-- Customer replies, received through the resend-webhook function, and addresses
-- that must not be emailed because they bounced or reported spam.
SET lock_timeout = '3s';

-- Someone can write in without an account, feedback item or website report.
ALTER TABLE public.support_cases
  ADD COLUMN contact_email text CHECK (contact_email = lower(btrim(contact_email)) AND char_length(contact_email) BETWEEN 3 AND 320),
  ADD COLUMN contact_name text CHECK (char_length(contact_name) BETWEEN 1 AND 200);
CREATE INDEX support_cases_contact_email_idx
  ON public.support_cases(contact_email, created_at DESC) WHERE contact_email IS NOT NULL;
CREATE INDEX support_cases_user_idx
  ON public.support_cases(user_id, created_at DESC) WHERE user_id IS NOT NULL;

ALTER TABLE public.email_campaigns
  ADD COLUMN in_reply_to_message_id text CHECK (char_length(in_reply_to_message_id) BETWEEN 1 AND 998);

CREATE TABLE public.support_inbound_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_email_id text NOT NULL UNIQUE,
  case_id uuid REFERENCES public.support_cases(id) ON DELETE CASCADE,
  message_id text,
  from_email text NOT NULL,
  from_name text,
  subject text NOT NULL,
  body_text text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attachments) = 'array'),
  -- False when the mail server could not confirm the From address is genuine.
  sender_verified boolean NOT NULL,
  -- A reply link was used by an address other than the one we wrote to.
  from_other_address boolean NOT NULL DEFAULT false,
  -- Out-of-office and similar. Never opens or reopens a case.
  is_automatic boolean NOT NULL DEFAULT false,
  received_at timestamptz NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX support_inbound_emails_case_idx ON public.support_inbound_emails(case_id, received_at DESC, id DESC);
CREATE INDEX support_inbound_emails_received_idx ON public.support_inbound_emails(received_at DESC, id DESC);
CREATE INDEX support_inbound_emails_unread_idx ON public.support_inbound_emails(received_at DESC, id DESC) WHERE read_at IS NULL;
ALTER TABLE public.support_inbound_emails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_inbound_emails FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE (read_at) ON public.support_inbound_emails TO service_role;

CREATE TABLE public.email_suppressions (
  email text PRIMARY KEY CHECK (email = lower(btrim(email))),
  reason text NOT NULL CHECK (reason IN ('bounce', 'complaint', 'manual')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_suppressions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.email_suppressions TO service_role;

-- When each address was last unblocked. Resend retries failed webhooks, so an old block
-- can arrive after the unblock that followed it. Kept for 30 days.
CREATE TABLE private.email_suppression_removals (
  email text PRIMARY KEY,
  removed_at timestamptz NOT NULL
);
ALTER TABLE private.email_suppression_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.email_suppression_removals FROM PUBLIC, anon, authenticated, service_role;

-- created_at holds the time of the newest event that blocked the address.
CREATE FUNCTION private.block_email(p_email text, p_reason text, p_at timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('email-suppression:' || p_email, 0));
  IF EXISTS (SELECT 1 FROM private.email_suppression_removals WHERE email = p_email AND removed_at >= p_at) THEN
    RETURN;
  END IF;
  INSERT INTO public.email_suppressions AS s (email, reason, created_at) VALUES (p_email, p_reason, p_at)
  ON CONFLICT (email) DO UPDATE SET created_at = greatest(s.created_at, excluded.created_at);
END;
$$;
REVOKE ALL ON FUNCTION private.block_email(text, text, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- Files a received email under the right case, or opens one. Returns the case ID,
-- or NULL for an automatic message that matches no case. Safe to repeat.
CREATE FUNCTION private.record_inbound_support_email(p_email jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_from text := lower(btrim(p_email->>'fromEmail'));
  v_name text := nullif(left(btrim(p_email->>'fromName'), 200), '');
  v_verified boolean := coalesce((p_email->>'senderVerified')::boolean, false);
  v_automatic boolean := coalesce((p_email->>'isAutomatic')::boolean, false);
  v_recipient_id uuid := nullif(p_email->>'recipientId', '')::uuid;
  v_recipient record;
  v_by_token boolean := false;
  v_user_id uuid;
  v_case public.support_cases%ROWTYPE;
  v_case_id uuid;
  v_contact text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF v_from IS NULL OR position('@' IN v_from) < 2 OR nullif(p_email->>'providerEmailId', '') IS NULL THEN
    RAISE EXCEPTION 'Sender and provider email ID are required' USING ERRCODE = '22023';
  END IF;

  -- Two emails from one sender arriving together must not open two cases.
  PERFORM pg_advisory_xact_lock(hashtextextended('support-inbox', 0));
  SELECT case_id INTO v_case_id FROM public.support_inbound_emails
  WHERE provider_email_id = p_email->>'providerEmailId';
  IF FOUND THEN RETURN v_case_id; END IF;

  -- 1. The private reply address identifies the email being answered.
  IF v_recipient_id IS NOT NULL THEN
    SELECT r.user_id, lower(r.email) AS email, r.recipient_name, c.source_support_case_id AS case_id
    INTO v_recipient
    FROM public.email_recipients r JOIN public.email_campaigns c ON c.id = r.campaign_id
    WHERE r.id = v_recipient_id;
    v_by_token := FOUND;
  END IF;

  IF v_by_token THEN
    v_user_id := v_recipient.user_id;
    v_contact := v_recipient.email;
    v_name := coalesce(nullif(left(btrim(v_recipient.recipient_name), 200), ''), v_name);
    SELECT * INTO v_case FROM public.support_cases WHERE id = v_recipient.case_id AND status <> 'closed' FOR UPDATE;
  ELSE
    v_contact := v_from;
  END IF;
  -- Only a verified sender is linked to an account: From addresses can be forged.
  IF v_user_id IS NULL AND v_verified AND v_from = v_contact THEN
    SELECT id INTO v_user_id FROM auth.users WHERE email = v_from ORDER BY created_at LIMIT 1;
  END IF;

  -- 2. Otherwise continue this customer's most recent case that is not closed.
  IF v_case.id IS NULL THEN
    SELECT s.* INTO v_case FROM public.support_cases s
    WHERE s.status <> 'closed'
      -- An unverified sender may only continue a case that has no account behind it.
      AND (s.user_id = v_user_id
        OR (s.contact_email = v_contact AND (v_by_token OR v_verified OR s.user_id IS NULL))
        OR ((v_by_token OR v_verified) AND (
          EXISTS (SELECT 1 FROM public.website_reports w WHERE w.id = s.website_report_id AND w.reporter_email = v_contact)
          OR EXISTS (SELECT 1 FROM public.feedback f WHERE f.id = s.feedback_id AND lower(f.email) = v_contact))))
    ORDER BY s.created_at DESC, s.id DESC LIMIT 1
    FOR UPDATE;
  END IF;
  v_case_id := v_case.id;
  -- Someone who wrote in before registering: link the case, so deleting the account clears it.
  IF v_case_id IS NOT NULL AND v_case.user_id IS NULL AND v_user_id IS NOT NULL THEN
    UPDATE public.support_cases SET user_id = v_user_id WHERE id = v_case_id;
  END IF;

  -- 3. Otherwise open a case.
  IF v_case_id IS NULL AND NOT v_automatic THEN
    INSERT INTO public.support_cases (user_id, contact_email, contact_name, reason_code, creation_key, creation_fingerprint)
    VALUES (v_user_id, v_contact, v_name,
      'support_request', gen_random_uuid(), 'inbound-email')
    RETURNING id INTO v_case_id;
    INSERT INTO public.support_case_events (case_id, event_type, reason_code, new_values)
    VALUES (v_case_id, 'created', 'support_request',
      jsonb_build_object('status', 'open', 'priority', 'normal', 'assigneeUserId', NULL, 'source', 'customer_email'));
  ELSIF NOT v_automatic AND v_case.status IN ('waiting', 'resolved') THEN
    UPDATE public.support_cases
    SET status = 'open', closed_at = NULL, updated_at = statement_timestamp()
    WHERE id = v_case_id;
    INSERT INTO public.support_case_events (case_id, event_type, reason_code, old_values, new_values)
    VALUES (v_case_id, 'updated', v_case.reason_code,
      jsonb_build_object('status', v_case.status, 'priority', v_case.priority, 'assigneeUserId', v_case.assignee_user_id),
      jsonb_build_object('status', 'open', 'priority', v_case.priority, 'assigneeUserId', v_case.assignee_user_id, 'source', 'customer_email'));
  END IF;

  INSERT INTO public.support_inbound_emails (
    provider_email_id, case_id, message_id, from_email, from_name, subject, body_text, attachments,
    sender_verified, from_other_address, is_automatic, received_at
  ) VALUES (
    p_email->>'providerEmailId', v_case_id, nullif(left(p_email->>'messageId', 998), ''), v_from, v_name,
    left(coalesce(nullif(btrim(p_email->>'subject'), ''), '(no subject)'), 500),
    left(coalesce(p_email->>'bodyText', ''), 50000), coalesce(p_email->'attachments', '[]'::jsonb),
    v_verified, v_by_token AND v_from <> v_contact, v_automatic,
    coalesce((p_email->>'receivedAt')::timestamptz, statement_timestamp())
  );
  RETURN v_case_id;
END;
$$;

-- Applies a bounce, spam complaint or provider block to one sent email.
CREATE FUNCTION private.record_email_delivery_event(p_event jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text := p_event->>'status';
  v_reason text := nullif(p_event->>'blockReason', '');
  v_at timestamptz := coalesce((p_event->>'eventAt')::timestamptz, statement_timestamp());
  v_recipient_id uuid;
  v_campaign_id uuid;
  v_recipient public.email_recipients%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF v_status NOT IN ('bounced', 'complained', 'suppressed', 'failed') THEN
    RAISE EXCEPTION 'Unsupported delivery status' USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL THEN
    -- Sorted, so two events for the same addresses lock them in the same order.
    PERFORM private.block_email(blocked.email, v_reason, v_at)
    FROM (
      SELECT DISTINCT lower(btrim(address)) AS email
      FROM jsonb_array_elements_text(p_event->'emails') AS address
      WHERE btrim(address) <> '' ORDER BY 1
    ) AS blocked;
  END IF;

  -- The tag is present even if the event beats the sender's own bookkeeping.
  SELECT id, campaign_id INTO v_recipient_id, v_campaign_id FROM public.email_recipients
  WHERE id = nullif(p_event->>'recipientId', '')::uuid
     OR provider_message_id = p_event->>'providerEmailId'
  LIMIT 1;
  -- Campaign first, then recipient. Events for one campaign take turns, so each counts
  -- the ones before it.
  PERFORM 1 FROM public.email_campaigns WHERE id = v_campaign_id FOR UPDATE;
  SELECT * INTO v_recipient FROM public.email_recipients WHERE id = v_recipient_id FOR UPDATE;
  -- A complaint is final; a late bounce event must not hide it.
  IF NOT FOUND OR v_recipient.delivery_status = 'complained' THEN RETURN; END IF;

  UPDATE public.email_recipients
  SET delivery_status = v_status,
      provider_message_id = coalesce(provider_message_id, p_event->>'providerEmailId'),
      error_code = 'provider_' || v_status,
      error_message = left(p_event->>'message', 300)
  WHERE id = v_recipient.id;

  UPDATE public.email_campaigns c
  SET success_count = t.sent,
      failure_count = t.failed,
      status = CASE
        WHEN c.status NOT IN ('sent', 'partial_failed', 'failed') OR t.failed = 0 THEN c.status
        WHEN t.sent > 0 THEN 'partial_failed' ELSE 'failed' END,
      error_message = CASE WHEN t.failed > 0 THEN 'One or more emails failed' ELSE c.error_message END
  FROM (
    SELECT count(*) FILTER (WHERE delivery_status = 'sent')::integer AS sent,
           count(*) FILTER (WHERE delivery_status IN ('failed', 'bounced', 'complained'))::integer AS failed
    FROM public.email_recipients WHERE campaign_id = v_recipient.campaign_id
  ) t
  WHERE c.id = v_recipient.campaign_id;
END;
$$;

-- Keeps the block list in step with Resend's own suppression list.
CREATE FUNCTION private.set_email_suppression(p_email text, p_reason text, p_event_at timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(p_email));
  v_at timestamptz := coalesce(p_event_at, statement_timestamp());
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NOT NULL THEN
    PERFORM private.block_email(v_email, p_reason, v_at);
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('email-suppression:' || v_email, 0));
  INSERT INTO private.email_suppression_removals AS r (email, removed_at) VALUES (v_email, v_at)
  ON CONFLICT (email) DO UPDATE SET removed_at = greatest(r.removed_at, excluded.removed_at);
  DELETE FROM public.email_suppressions WHERE email = v_email AND created_at <= v_at;
END;
$$;

CREATE FUNCTION public.record_inbound_support_email(p_email jsonb) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.record_inbound_support_email(p_email); $$;
CREATE FUNCTION public.record_email_delivery_event(p_event jsonb) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.record_email_delivery_event(p_event); $$;
CREATE FUNCTION public.set_email_suppression(p_email text, p_reason text, p_event_at timestamptz DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.set_email_suppression(p_email, p_reason, p_event_at); $$;

REVOKE ALL ON FUNCTION private.record_inbound_support_email(jsonb), private.record_email_delivery_event(jsonb),
  private.set_email_suppression(text, text, timestamptz), public.record_inbound_support_email(jsonb),
  public.record_email_delivery_event(jsonb), public.set_email_suppression(text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.record_inbound_support_email(jsonb), private.record_email_delivery_event(jsonb),
  private.set_email_suppression(text, text, timestamptz), public.record_inbound_support_email(jsonb),
  public.record_email_delivery_event(jsonb), public.set_email_suppression(text, text, timestamptz)
  TO service_role;

CREATE INDEX email_recipients_provider_message_idx
  ON public.email_recipients(provider_message_id) WHERE provider_message_id IS NOT NULL;

-- Account deletion also removes what the customer wrote and their contact details.
CREATE OR REPLACE FUNCTION private.delete_support_case_notes_on_user_erasure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.support_case_notes WHERE case_id = NEW.id;
  DELETE FROM public.support_inbound_emails WHERE case_id = NEW.id;
  UPDATE public.support_cases SET contact_email = NULL, contact_name = NULL
  WHERE id = NEW.id AND (contact_email IS NOT NULL OR contact_name IS NOT NULL);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.purge_expired_support_cases()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted bigint;
BEGIN
  DELETE FROM public.support_cases
  WHERE closed_at IS NOT NULL
    AND closed_at <= statement_timestamp() - interval '12 months';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  -- Automatic messages that never belonged to a case.
  DELETE FROM public.support_inbound_emails
  WHERE case_id IS NULL AND received_at <= statement_timestamp() - interval '30 days';
  DELETE FROM private.email_suppression_removals WHERE removed_at <= statement_timestamp() - interval '30 days';
  RETURN v_deleted;
END;
$$;

RESET lock_timeout;
