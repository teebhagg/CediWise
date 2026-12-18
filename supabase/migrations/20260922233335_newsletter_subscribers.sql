begin;

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email))),
  status text not null default 'active' check (status in ('active', 'unsubscribed')),
  subscription_source text not null check (subscription_source = 'footer'),
  consented_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  resubscribed_at timestamptz,
  welcome_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index newsletter_subscribers_email_key
  on public.newsletter_subscribers (email);
create index newsletter_subscribers_active_created_at_idx
  on public.newsletter_subscribers (created_at desc)
  where status = 'active';

alter table public.newsletter_subscribers enable row level security;
revoke all on table public.newsletter_subscribers from anon, authenticated;

alter table public.email_campaigns
  drop constraint if exists email_campaigns_audience_type_check;
alter table public.email_campaigns
  add constraint email_campaigns_audience_type_check
  check (audience_type in ('single', 'selected_users', 'feedback_reply', 'newsletter'));

alter table public.email_recipients
  add column newsletter_subscriber_id uuid
  references public.newsletter_subscribers(id) on delete set null;
create index email_recipients_newsletter_subscriber_idx
  on public.email_recipients(newsletter_subscriber_id)
  where newsletter_subscriber_id is not null;

alter table public.email_recipients
  drop constraint if exists email_recipients_delivery_status_check;
alter table public.email_recipients
  add constraint email_recipients_delivery_status_check
  check (delivery_status in ('queued', 'sent', 'failed', 'bounced', 'complained', 'suppressed'));

commit;
