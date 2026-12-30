create table if not exists public.messaging_conversations (
  id uuid primary key default gen_random_uuid(),
  company_key text not null references public.companies (company_key) on delete cascade,
  kind text not null check (kind in ('private', 'group')),
  title text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists messaging_one_group_per_company
  on public.messaging_conversations (company_key)
  where kind = 'group';

create index if not exists messaging_conversations_company_idx
  on public.messaging_conversations (company_key, kind);

create table if not exists public.messaging_participants (
  conversation_id uuid not null references public.messaging_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  company_key text not null,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists messaging_participants_user_idx
  on public.messaging_participants (user_id, company_key);

create table if not exists public.messaging_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.messaging_conversations (id) on delete cascade,
  company_key text not null,
  sender_id uuid not null references auth.users (id) on delete cascade,
  sender_name text not null,
  kind text not null default 'text' check (kind in ('text', 'image', 'document', 'voice')),
  content text,
  attachment_path text,
  attachment_name text,
  attachment_size integer,
  attachment_mime text,
  voice_duration integer,
  reply_to_id uuid references public.messaging_messages (id) on delete set null,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messaging_messages
  add column if not exists reply_to_id uuid references public.messaging_messages (id) on delete set null,
  add column if not exists edited_at timestamptz;

create index if not exists messaging_messages_reply_idx
  on public.messaging_messages (reply_to_id)
  where reply_to_id is not null;

create index if not exists messaging_messages_timeline_idx
  on public.messaging_messages (conversation_id, created_at desc, id desc);

create table if not exists public.messaging_typing (
  conversation_id uuid not null references public.messaging_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  typing_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create or replace function public.messaging_user_in_company(p_user_id uuid, p_company_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_company public.companies%rowtype;
begin
  if p_user_id is null or p_company_key is null then
    return false;
  end if;
  if exists (
    select 1 from auth.users u
    where u.id = p_user_id and u.banned_until is not null and u.banned_until > now()
  ) then
    return false;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then
    return false;
  end if;
  select * into v_company from public.companies where company_key = p_company_key and actif = true;
  if not found then
    return false;
  end if;
  if v_profile.company = p_company_key then
    return true;
  end if;
  if v_profile.role = 'admin' then
    return true;
  end if;
  if v_profile.sous_compagnie_id is not null
     and v_company.sous_compagnie_id = v_profile.sous_compagnie_id then
    return true;
  end if;
  return false;
end $$;

revoke all on function public.messaging_user_in_company(uuid, text) from public;
grant execute on function public.messaging_user_in_company(uuid, text) to authenticated, service_role;

create or replace function public.messaging_is_company_member(p_company_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.messaging_user_in_company((select auth.uid()), p_company_key);
$$;

revoke all on function public.messaging_is_company_member(text) from public;
grant execute on function public.messaging_is_company_member(text) to authenticated, service_role;

create or replace function public.messaging_can_access_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messaging_participants mp
    join public.messaging_conversations mc on mc.id = mp.conversation_id
    where mp.conversation_id = p_conversation_id
      and mp.user_id = (select auth.uid())
      and public.messaging_user_in_company((select auth.uid()), mc.company_key)
  );
$$;

revoke all on function public.messaging_can_access_conversation(uuid) from public;
grant execute on function public.messaging_can_access_conversation(uuid) to authenticated, service_role;

create or replace function public.messaging_join_group(p_company_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_id uuid;
begin
  if not public.messaging_user_in_company((select auth.uid()), p_company_key) then
    raise exception 'Acces refuse a cette entreprise.';
  end if;

  insert into public.messaging_conversations (company_key, kind, title, created_by)
  values (p_company_key, 'group', 'Groupe de l’entreprise', auth.uid())
  on conflict (company_key) where kind = 'group' do nothing;

  select id into v_group_id
  from public.messaging_conversations
  where company_key = p_company_key and kind = 'group';

  insert into public.messaging_participants (conversation_id, user_id, company_key)
  values (v_group_id, auth.uid(), p_company_key)
  on conflict (conversation_id, user_id) do nothing;

  return v_group_id;
end $$;

revoke all on function public.messaging_join_group(text) from public;
grant execute on function public.messaging_join_group(text) to authenticated;

create or replace function public.messaging_company_users(p_company_key text)
returns table (user_id uuid, first_name text, last_name text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.user_id, p.first_name, p.last_name, p.role
  from public.profiles p
  where public.messaging_user_in_company(p.user_id, p_company_key)
  order by coalesce(nullif(trim(p.first_name), ''), ''), coalesce(nullif(trim(p.last_name), ''), '')
$$;

revoke all on function public.messaging_company_users(text) from public;
grant execute on function public.messaging_company_users(text) to authenticated;

create or replace function public.messaging_start_private(p_other_user_id uuid, p_company_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation_id uuid;
begin
  if v_uid is null or p_other_user_id is null or p_other_user_id = v_uid then
    raise exception 'Interlocuteur invalide.';
  end if;
  if not public.messaging_user_in_company(v_uid, p_company_key)
     or not public.messaging_user_in_company(p_other_user_id, p_company_key) then
    raise exception 'Les deux utilisateurs doivent appartenir a cette entreprise.';
  end if;

  select mc.id into v_conversation_id
  from public.messaging_conversations mc
  where mc.company_key = p_company_key
    and mc.kind = 'private'
    and exists (
      select 1 from public.messaging_participants mp
      where mp.conversation_id = mc.id and mp.user_id = v_uid
    )
    and exists (
      select 1 from public.messaging_participants mp
      where mp.conversation_id = mc.id and mp.user_id = p_other_user_id
    )
  limit 1;

  if v_conversation_id is null then
    insert into public.messaging_conversations (company_key, kind, created_by)
    values (p_company_key, 'private', v_uid)
    returning id into v_conversation_id;

    insert into public.messaging_participants (conversation_id, user_id, company_key)
    values (v_conversation_id, v_uid, p_company_key),
           (v_conversation_id, p_other_user_id, p_company_key);
  end if;

  return v_conversation_id;
end $$;

revoke all on function public.messaging_start_private(uuid, text) from public;
grant execute on function public.messaging_start_private(uuid, text) to authenticated;

create or replace function public.messaging_mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.messaging_can_access_conversation(p_conversation_id) then
    raise exception 'Acces refuse a cette conversation.';
  end if;
  update public.messaging_participants
  set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid();
end $$;

revoke all on function public.messaging_mark_read(uuid) from public;
grant execute on function public.messaging_mark_read(uuid) to authenticated;

create or replace function public.messaging_set_typing(p_conversation_id uuid, p_typing boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.messaging_can_access_conversation(p_conversation_id) then
    raise exception 'Acces refuse a cette conversation.';
  end if;
  if coalesce(p_typing, false) then
    insert into public.messaging_typing (conversation_id, user_id, typing_at)
    values (p_conversation_id, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set typing_at = now();
  else
    delete from public.messaging_typing
    where conversation_id = p_conversation_id and user_id = auth.uid();
  end if;
end $$;

revoke all on function public.messaging_set_typing(uuid, boolean) from public;
grant execute on function public.messaging_set_typing(uuid, boolean) to authenticated;

create or replace function public.messaging_sync_group_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_key text;
  v_group_id uuid;
begin
  if new.role = 'admin' or new.company is null then
    return new;
  end if;

  v_company_key := new.company;

  insert into public.messaging_conversations (company_key, kind, title, created_by)
  values (v_company_key, 'group', 'Groupe de l’entreprise', new.user_id)
  on conflict (company_key) where kind = 'group' do nothing;

  select id into v_group_id
  from public.messaging_conversations
  where company_key = v_company_key and kind = 'group';

  insert into public.messaging_participants (conversation_id, user_id, company_key)
  values (v_group_id, new.user_id, v_company_key)
  on conflict (conversation_id, user_id) do nothing;

  delete from public.messaging_participants mp
  using public.messaging_conversations mc
  where mp.user_id = new.user_id
    and mc.id = mp.conversation_id
    and mc.kind = 'group'
    and mc.company_key <> v_company_key;

  return new;
end $$;

drop trigger if exists messaging_sync_group_membership on public.profiles;
create trigger messaging_sync_group_membership
after insert or update of company, sous_compagnie_id, role on public.profiles
for each row execute function public.messaging_sync_group_membership();

alter table public.messaging_conversations enable row level security;
alter table public.messaging_participants enable row level security;
alter table public.messaging_messages enable row level security;
alter table public.messaging_typing enable row level security;

drop policy if exists "Participants read conversations" on public.messaging_conversations;
create policy "Participants read conversations"
  on public.messaging_conversations for select to authenticated
  using (public.messaging_can_access_conversation(id));

drop policy if exists "Participants read messages" on public.messaging_messages;
create policy "Participants read messages"
  on public.messaging_messages for select to authenticated
  using (public.messaging_can_access_conversation(conversation_id));

alter table public.messaging_messages
  drop constraint if exists messaging_messages_voice_duration_check;
alter table public.messaging_messages
  add constraint messaging_messages_voice_duration_check
  check (voice_duration is null or (voice_duration >= 0 and voice_duration <= 300));

alter table public.messaging_messages
  drop constraint if exists messaging_messages_content_length_check;
alter table public.messaging_messages
  add constraint messaging_messages_content_length_check
  check (char_length(coalesce(content, '')) <= 4000);

alter table public.messaging_messages
  drop constraint if exists messaging_messages_non_empty_check;
alter table public.messaging_messages
  add constraint messaging_messages_non_empty_check
  check (coalesce(trim(content), '') <> '' or attachment_path is not null);

create table if not exists public.messaging_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists messaging_push_subscriptions_user_idx
  on public.messaging_push_subscriptions (user_id);

alter table public.messaging_push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.messaging_push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.messaging_push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.messaging_push_subscriptions from public, anon;
grant select, insert, update, delete on public.messaging_push_subscriptions to authenticated;
grant all on public.messaging_push_subscriptions to service_role;

drop policy if exists "Participants send messages" on public.messaging_messages;
create policy "Participants send messages"
  on public.messaging_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and company_key = (
      select mc.company_key from public.messaging_conversations mc where mc.id = conversation_id
    )
    and public.messaging_can_access_conversation(conversation_id)
    and (
      attachment_path is null
      or attachment_path like (company_key || '/' || conversation_id::text || '/%')
    )
    and (
      reply_to_id is null
      or exists (
        select 1 from public.messaging_messages orig
        where orig.id = reply_to_id
          and orig.conversation_id = messaging_messages.conversation_id
      )
    )
  );

create or replace function public.messaging_guard_message_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.kind = 'voice' then
    raise exception 'Les messages vocaux ne peuvent pas etre modifies.';
  end if;
  if new.id is distinct from old.id
     or new.conversation_id is distinct from old.conversation_id
     or new.company_key is distinct from old.company_key
     or new.sender_id is distinct from old.sender_id
     or new.sender_name is distinct from old.sender_name
     or new.kind is distinct from old.kind
     or new.attachment_path is distinct from old.attachment_path
     or new.attachment_name is distinct from old.attachment_name
     or new.attachment_size is distinct from old.attachment_size
     or new.attachment_mime is distinct from old.attachment_mime
     or new.voice_duration is distinct from old.voice_duration
     or new.reply_to_id is distinct from old.reply_to_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Seul le texte du message peut etre modifie.';
  end if;
  if new.kind = 'text' and coalesce(trim(new.content), '') = '' then
    raise exception 'Un message texte ne peut pas etre vide.';
  end if;
  new.edited_at := now();
  return new;
end $$;

drop trigger if exists messaging_guard_message_update on public.messaging_messages;
create trigger messaging_guard_message_update
before update on public.messaging_messages
for each row execute function public.messaging_guard_message_update();

drop policy if exists "Authors edit own messages" on public.messaging_messages;
create policy "Authors edit own messages"
  on public.messaging_messages for update to authenticated
  using (
    sender_id = (select auth.uid())
    and kind in ('text', 'image', 'document')
    and public.messaging_can_access_conversation(conversation_id)
  )
  with check (
    sender_id = (select auth.uid())
    and kind in ('text', 'image', 'document')
    and public.messaging_can_access_conversation(conversation_id)
  );

drop policy if exists "Participants read participant list" on public.messaging_participants;
create policy "Participants read participant list"
  on public.messaging_participants for select to authenticated
  using (public.messaging_can_access_conversation(conversation_id));

drop policy if exists "Participants read typing state" on public.messaging_typing;
create policy "Participants read typing state"
  on public.messaging_typing for select to authenticated
  using (public.messaging_can_access_conversation(conversation_id));

revoke all on public.messaging_conversations, public.messaging_participants,
  public.messaging_messages, public.messaging_typing from public, anon;
grant select on public.messaging_conversations, public.messaging_participants,
  public.messaging_messages, public.messaging_typing to authenticated;
grant insert on public.messaging_messages to authenticated;
grant update (content, edited_at) on public.messaging_messages to authenticated;
grant all on public.messaging_conversations, public.messaging_participants,
  public.messaging_messages, public.messaging_typing to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messaging_messages'
    ) then
      alter publication supabase_realtime add table public.messaging_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messaging_typing'
    ) then
      alter publication supabase_realtime add table public.messaging_typing;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messaging_participants'
    ) then
      alter publication supabase_realtime add table public.messaging_participants;
    end if;
  end if;
end $$;

alter table public.messaging_typing replica identity full;
alter table public.messaging_participants replica identity full;
alter table public.messaging_messages replica identity full;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'messaging-private',
  'messaging-private',
  false,
  5242880,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'text/csv',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.messaging_storage_allowed(p_name text, p_company_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
  v_conversation_id uuid;
begin
  v_parts := string_to_array(p_name, '/');
  if array_length(v_parts, 1) <> 3 or v_parts[1] is distinct from p_company_key then
    return false;
  end if;
  begin
    v_conversation_id := v_parts[2]::uuid;
  exception when others then
    return false;
  end;
  return exists (
    select 1
    from public.messaging_conversations mc
    where mc.id = v_conversation_id and mc.company_key = p_company_key
  ) and public.messaging_can_access_conversation(v_conversation_id);
end $$;

revoke all on function public.messaging_storage_allowed(text, text) from public;
grant execute on function public.messaging_storage_allowed(text, text) to authenticated, service_role;

drop policy if exists "Messaging participants read files" on storage.objects;
create policy "Messaging participants read files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'messaging-private'
    and public.messaging_storage_allowed(name, (string_to_array(name, '/'))[1])
  );

drop policy if exists "Messaging participants upload files" on storage.objects;
create policy "Messaging participants upload files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'messaging-private'
    and public.messaging_storage_allowed(name, (string_to_array(name, '/'))[1])
    and public.messaging_user_in_company((select auth.uid()), (string_to_array(name, '/'))[1])
  );

drop policy if exists "Messaging sender deletes own files" on storage.objects;
create policy "Messaging sender deletes own files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'messaging-private'
    and public.messaging_storage_allowed(name, (string_to_array(name, '/'))[1])
    and exists (
      select 1 from public.messaging_messages m
      where m.attachment_path = name and m.sender_id = (select auth.uid())
    )
  );

-- Backfill idempotent: creer le groupe general de chaque entreprise active
-- et y inscrire automatiquement tous les utilisateurs actifs rattaches.
insert into public.messaging_conversations (company_key, kind, title)
select c.company_key, 'group', 'Groupe de l’entreprise'
from public.companies c
where c.actif = true
on conflict (company_key) where kind = 'group' do nothing;

insert into public.messaging_participants (conversation_id, user_id, company_key)
select mc.id, p.user_id, mc.company_key
from public.profiles p
join public.companies c on c.actif = true and (
  c.company_key = p.company
  or (p.sous_compagnie_id is not null and c.sous_compagnie_id = p.sous_compagnie_id)
)
join public.messaging_conversations mc
  on mc.company_key = c.company_key and mc.kind = 'group'
where coalesce(p.role, '') <> 'admin'
  and not exists (
    select 1 from auth.users u
    where u.id = p.user_id and u.banned_until is not null and u.banned_until > now()
  )
on conflict (conversation_id, user_id) do nothing;
