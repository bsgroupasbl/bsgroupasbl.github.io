-- =====================================================================
-- Appels audio et vidéo (1 à 1 + groupe <= 6) pour la messagerie BS TEAM
-- À exécuter dans le SQL Editor Supabase après supabase/messaging.sql
-- =====================================================================

-- 1. Autoriser les messages système de journal d'appel dans messaging_messages
alter table public.messaging_messages
  drop constraint if exists messaging_messages_kind_check;
alter table public.messaging_messages
  add constraint messaging_messages_kind_check
  check (kind in ('text', 'image', 'document', 'voice', 'call'));

create or replace function public.messaging_guard_message_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.kind in ('voice', 'call') then
    raise exception 'Ce type de message ne peut pas etre modifie.';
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

-- 2. Tables des appels et des participants
create table if not exists public.messaging_calls (
  id uuid primary key default gen_random_uuid(),
  company_key text not null references public.companies (company_key) on delete cascade,
  conversation_id uuid not null references public.messaging_conversations (id) on delete cascade,
  initiator_id uuid not null references auth.users (id) on delete cascade,
  initiator_name text not null,
  kind text not null check (kind in ('audio', 'video')),
  mode text not null check (mode in ('direct', 'group')),
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended', 'missed', 'declined', 'busy', 'failed')),
  max_participants integer not null default 6 check (max_participants >= 2 and max_participants <= 6),
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  logged_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists messaging_calls_company_status_idx
  on public.messaging_calls (company_key, status, created_at desc);

create index if not exists messaging_calls_conversation_idx
  on public.messaging_calls (conversation_id, created_at desc);

create table if not exists public.messaging_call_participants (
  call_id uuid not null references public.messaging_calls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  company_key text not null,
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined', 'missed', 'busy', 'left')),
  joined_at timestamptz,
  left_at timestamptz,
  is_muted boolean not null default false,
  is_video_off boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (call_id, user_id)
);

create index if not exists messaging_call_participants_user_idx
  on public.messaging_call_participants (user_id, status, updated_at desc);

-- 3. Fonctions d'autorisation (isolation stricte par entreprise)
create or replace function public.messaging_can_access_call(p_call_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messaging_calls c
    join public.messaging_call_participants cp on cp.call_id = c.id
    where c.id = p_call_id
      and cp.user_id = (select auth.uid())
      and public.messaging_user_in_company((select auth.uid()), c.company_key)
  );
$$;

revoke all on function public.messaging_can_access_call(uuid) from public;
grant execute on function public.messaging_can_access_call(uuid) to authenticated, service_role;

create or replace function public.messaging_can_access_call_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_call_id uuid;
begin
  if p_topic is null or p_topic not like 'call:%' then
    return false;
  end if;
  begin
    v_call_id := substring(p_topic from 6)::uuid;
  exception when others then
    return false;
  end;
  return public.messaging_can_access_call(v_call_id);
end $$;

revoke all on function public.messaging_can_access_call_topic(text) from public;
grant execute on function public.messaging_can_access_call_topic(text) to authenticated, service_role;

create or replace function public.messaging_user_is_busy(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messaging_call_participants cp
    join public.messaging_calls c on c.id = cp.call_id
    where cp.user_id = p_user_id
      and cp.status = 'accepted'
      and c.status in ('ringing', 'active')
      and c.ended_at is null
      and c.created_at > now() - interval '6 hours'
  );
$$;

revoke all on function public.messaging_user_is_busy(uuid) from public;
grant execute on function public.messaging_user_is_busy(uuid) to authenticated, service_role;

-- 4. RPC: démarrer un appel 1 à 1 ou de groupe (vérifie entreprise, busy et limite)
create or replace function public.messaging_create_call(
  p_conversation_id uuid,
  p_kind text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv public.messaging_conversations%rowtype;
  v_profile public.profiles%rowtype;
  v_initiator_name text;
  v_mode text;
  v_call_id uuid;
  v_status text := 'ringing';
  v_other_id uuid;
  v_invited_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if p_kind not in ('audio', 'video') then
    raise exception 'Type d’appel invalide.';
  end if;

  select * into v_conv from public.messaging_conversations where id = p_conversation_id;
  if not found then
    raise exception 'Conversation introuvable.';
  end if;

  if not public.messaging_can_access_conversation(p_conversation_id)
     or not public.messaging_user_in_company(v_uid, v_conv.company_key) then
    raise exception 'Acces refuse a cette entreprise.';
  end if;

  -- Nettoyer les vieux appels ringing (> 90 s) qui n'ont jamais été clôturés
  update public.messaging_calls
  set status = 'missed', ended_at = coalesce(ended_at, now()), duration_seconds = 0
  where status = 'ringing'
    and created_at < now() - interval '90 seconds'
    and company_key = v_conv.company_key;

  update public.messaging_call_participants cp
  set status = 'missed', updated_at = now()
  from public.messaging_calls c
  where cp.call_id = c.id
    and c.status = 'missed'
    and cp.status = 'invited'
    and c.company_key = v_conv.company_key;

  if public.messaging_user_is_busy(v_uid) then
    raise exception 'Vous etes deja en appel.';
  end if;

  select * into v_profile from public.profiles where user_id = v_uid;
  v_initiator_name := coalesce(
    nullif(trim(concat_ws(' ', v_profile.first_name, v_profile.last_name)), ''),
    'Utilisateur'
  );
  v_mode := case when v_conv.kind = 'group' then 'group' else 'direct' end;

  if v_mode = 'direct' then
    select mp.user_id into v_other_id
    from public.messaging_participants mp
    where mp.conversation_id = p_conversation_id
      and mp.user_id <> v_uid
    limit 1;

    if v_other_id is null then
      raise exception 'Aucun interlocuteur dans cette conversation.';
    end if;

    if not public.messaging_user_in_company(v_other_id, v_conv.company_key) then
      raise exception 'Impossible d’appeler un utilisateur d’une autre entreprise.';
    end if;

    if public.messaging_user_is_busy(v_other_id) then
      v_status := 'busy';
    end if;
  end if;

  insert into public.messaging_calls (
    company_key, conversation_id, initiator_id, initiator_name, kind, mode, status,
    max_participants, ended_at, duration_seconds
  )
  values (
    v_conv.company_key,
    p_conversation_id,
    v_uid,
    v_initiator_name,
    p_kind,
    v_mode,
    v_status,
    6,
    case when v_status = 'busy' then now() else null end,
    case when v_status = 'busy' then 0 else null end
  )
  returning id into v_call_id;

  -- Initiateur
  insert into public.messaging_call_participants (
    call_id, user_id, company_key, status, joined_at, is_video_off
  )
  values (
    v_call_id,
    v_uid,
    v_conv.company_key,
    case when v_status = 'busy' then 'left' else 'accepted' end,
    case when v_status = 'busy' then null else now() end,
    p_kind <> 'video'
  );

  -- Membres invités (uniquement de la même entreprise)
  if v_mode = 'direct' then
    insert into public.messaging_call_participants (call_id, user_id, company_key, status)
    values (
      v_call_id,
      v_other_id,
      v_conv.company_key,
      case when v_status = 'busy' then 'busy' else 'invited' end
    );
    v_invited_count := 1;
  else
    insert into public.messaging_call_participants (call_id, user_id, company_key, status)
    select v_call_id, mp.user_id, v_conv.company_key, 'invited'
    from public.messaging_participants mp
    where mp.conversation_id = p_conversation_id
      and mp.user_id <> v_uid
      and public.messaging_user_in_company(mp.user_id, v_conv.company_key)
    on conflict (call_id, user_id) do nothing;

    select count(*) into v_invited_count
    from public.messaging_call_participants
    where call_id = v_call_id and user_id <> v_uid;

    if v_invited_count = 0 then
      update public.messaging_calls
      set status = 'ended', ended_at = now(), duration_seconds = 0
      where id = v_call_id;
      raise exception 'Aucun autre membre disponible dans ce groupe.';
    end if;
  end if;

  return jsonb_build_object(
    'call_id', v_call_id,
    'company_key', v_conv.company_key,
    'conversation_id', p_conversation_id,
    'initiator_id', v_uid,
    'initiator_name', v_initiator_name,
    'kind', p_kind,
    'mode', v_mode,
    'status', v_status,
    'invited_count', v_invited_count
  );
end $$;

revoke all on function public.messaging_create_call(uuid, text) from public;
grant execute on function public.messaging_create_call(uuid, text) to authenticated;

-- 5. RPC: répondre / quitter / terminer un appel
create or replace function public.messaging_respond_call(
  p_call_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_call public.messaging_calls%rowtype;
  v_part public.messaging_call_participants%rowtype;
  v_accepted_count integer := 0;
  v_duration integer := 0;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;

  select * into v_call from public.messaging_calls where id = p_call_id for update;
  if not found then
    raise exception 'Appel introuvable.';
  end if;

  if not public.messaging_can_access_call(p_call_id) then
    raise exception 'Acces refuse a cet appel.';
  end if;

  select * into v_part
  from public.messaging_call_participants
  where call_id = p_call_id and user_id = v_uid
  for update;

  if p_action = 'accept' then
    if v_call.status not in ('ringing', 'active') then
      raise exception 'Cet appel est deja termine.';
    end if;

    select count(*) into v_accepted_count
    from public.messaging_call_participants
    where call_id = p_call_id and status = 'accepted';

    if v_part.status <> 'accepted' and v_accepted_count >= v_call.max_participants then
      raise exception 'Limite de 6 participants atteinte pour cet appel de groupe.';
    end if;

    update public.messaging_call_participants
    set status = 'accepted',
        joined_at = coalesce(joined_at, now()),
        is_video_off = (v_call.kind <> 'video'),
        updated_at = now()
    where call_id = p_call_id and user_id = v_uid;

    update public.messaging_calls
    set status = 'active',
        answered_at = coalesce(answered_at, now())
    where id = p_call_id
    returning * into v_call;

  elsif p_action = 'decline' then
    update public.messaging_call_participants
    set status = 'declined', updated_at = now()
    where call_id = p_call_id and user_id = v_uid;

    if v_call.mode = 'direct' and v_call.status = 'ringing' then
      update public.messaging_calls
      set status = 'declined', ended_at = now(), duration_seconds = 0
      where id = p_call_id
      returning * into v_call;
    elsif v_call.mode = 'group' and v_call.status = 'ringing' then
      if not exists (
        select 1 from public.messaging_call_participants
        where call_id = p_call_id and status = 'invited'
      ) and (
        select count(*) from public.messaging_call_participants
        where call_id = p_call_id and status = 'accepted'
      ) <= 1 then
        update public.messaging_calls
        set status = 'declined', ended_at = now(), duration_seconds = 0
        where id = p_call_id
        returning * into v_call;
      end if;
    end if;

  elsif p_action = 'busy' then
    update public.messaging_call_participants
    set status = 'busy', updated_at = now()
    where call_id = p_call_id and user_id = v_uid;

    if v_call.mode = 'direct' and v_call.status = 'ringing' then
      update public.messaging_calls
      set status = 'busy', ended_at = now(), duration_seconds = 0
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'missed' then
    if v_call.status = 'ringing' then
      update public.messaging_call_participants
      set status = 'missed', updated_at = now()
      where call_id = p_call_id and status = 'invited';

      update public.messaging_calls
      set status = 'missed', ended_at = now(), duration_seconds = 0
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action = 'failed' then
    if v_call.status in ('ringing', 'active') then
      v_duration := case
        when v_call.answered_at is not null
        then greatest(0, extract(epoch from (now() - v_call.answered_at))::integer)
        else 0
      end;
      update public.messaging_call_participants
      set status = case when status = 'accepted' then 'left' else status end,
          left_at = case when status = 'accepted' then now() else left_at end,
          updated_at = now()
      where call_id = p_call_id;

      update public.messaging_calls
      set status = 'failed', ended_at = now(), duration_seconds = v_duration
      where id = p_call_id
      returning * into v_call;
    end if;

  elsif p_action in ('leave', 'end') then
    update public.messaging_call_participants
    set status = 'left', left_at = now(), updated_at = now()
    where call_id = p_call_id and user_id = v_uid and status = 'accepted';

    select count(*) into v_accepted_count
    from public.messaging_call_participants
    where call_id = p_call_id and status = 'accepted';

    if p_action = 'end'
       or v_call.mode = 'direct'
       or v_call.status = 'ringing'
       or v_accepted_count <= 1 then
      if v_call.status = 'ringing' then
        update public.messaging_call_participants
        set status = 'missed', updated_at = now()
        where call_id = p_call_id and status = 'invited';

        update public.messaging_calls
        set status = 'missed', ended_at = now(), duration_seconds = 0
        where id = p_call_id
        returning * into v_call;
      elsif v_call.status in ('active') then
        v_duration := case
          when v_call.answered_at is not null
          then greatest(0, extract(epoch from (now() - v_call.answered_at))::integer)
          else 0
        end;
        update public.messaging_call_participants
        set status = case when status = 'accepted' then 'left' else 'missed' end,
            left_at = case when status = 'accepted' then now() else left_at end,
            updated_at = now()
        where call_id = p_call_id and status in ('accepted', 'invited');

        update public.messaging_calls
        set status = 'ended', ended_at = now(), duration_seconds = v_duration
        where id = p_call_id
        returning * into v_call;
      end if;
    end if;
  else
    raise exception 'Action invalide.';
  end if;

  return jsonb_build_object(
    'call_id', v_call.id,
    'status', v_call.status,
    'mode', v_call.mode,
    'kind', v_call.kind,
    'answered_at', v_call.answered_at,
    'ended_at', v_call.ended_at,
    'duration_seconds', coalesce(v_call.duration_seconds, 0)
  );
end $$;

revoke all on function public.messaging_respond_call(uuid, text) from public;
grant execute on function public.messaging_respond_call(uuid, text) to authenticated;

-- 6. RPC: état micro / caméra d'un participant (pour indicateurs grille de groupe)
create or replace function public.messaging_update_call_media_state(
  p_call_id uuid,
  p_muted boolean,
  p_video_off boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.messaging_can_access_call(p_call_id) then
    raise exception 'Acces refuse a cet appel.';
  end if;
  update public.messaging_call_participants
  set is_muted = coalesce(p_muted, false),
      is_video_off = coalesce(p_video_off, false),
      updated_at = now()
  where call_id = p_call_id and user_id = (select auth.uid());
end $$;

revoke all on function public.messaging_update_call_media_state(uuid, boolean, boolean) from public;
grant execute on function public.messaging_update_call_media_state(uuid, boolean, boolean) to authenticated;

-- 7. RPC: journaliser une seule fois le résultat d'appel dans la conversation
create or replace function public.messaging_log_call_message(
  p_call_id uuid,
  p_summary text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_call public.messaging_calls%rowtype;
  v_uid uuid := (select auth.uid());
  v_message_id uuid;
  v_clean text := left(trim(coalesce(p_summary, '')), 200);
begin
  if v_uid is null or v_clean = '' then
    return null;
  end if;

  select * into v_call from public.messaging_calls where id = p_call_id for update;
  if not found or not public.messaging_can_access_call(p_call_id) then
    return null;
  end if;

  if v_call.logged_at is not null then
    return null;
  end if;

  update public.messaging_calls set logged_at = now() where id = p_call_id;

  insert into public.messaging_messages (
    conversation_id, company_key, sender_id, sender_name, kind, content
  )
  values (
    v_call.conversation_id,
    v_call.company_key,
    v_call.initiator_id,
    v_call.initiator_name,
    'call',
    v_clean
  )
  returning id into v_message_id;

  return v_message_id;
end $$;

revoke all on function public.messaging_log_call_message(uuid, text) from public;
grant execute on function public.messaging_log_call_message(uuid, text) to authenticated;

-- 8. RLS et permissions
alter table public.messaging_calls enable row level security;
alter table public.messaging_call_participants enable row level security;

drop policy if exists "Participants read calls" on public.messaging_calls;
create policy "Participants read calls"
  on public.messaging_calls for select to authenticated
  using (public.messaging_can_access_call(id));

drop policy if exists "Participants read call participants" on public.messaging_call_participants;
create policy "Participants read call participants"
  on public.messaging_call_participants for select to authenticated
  using (public.messaging_can_access_call(call_id));

revoke all on public.messaging_calls, public.messaging_call_participants from public, anon;
grant select on public.messaging_calls, public.messaging_call_participants to authenticated;
grant all on public.messaging_calls, public.messaging_call_participants to service_role;

-- 9. Publication Realtime pour les tables d'appels
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messaging_calls'
    ) then
      alter publication supabase_realtime add table public.messaging_calls;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messaging_call_participants'
    ) then
      alter publication supabase_realtime add table public.messaging_call_participants;
    end if;
  end if;
end $$;

alter table public.messaging_calls replica identity full;
alter table public.messaging_call_participants replica identity full;

-- 10. Politiques RLS pour canaux privés Supabase Realtime Broadcast (signalisation WebRTC)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    drop policy if exists "Call participants receive signaling" on realtime.messages;
    create policy "Call participants receive signaling"
      on realtime.messages for select to authenticated
      using (
        realtime.topic() like 'call:%'
        and public.messaging_can_access_call_topic(realtime.topic())
      );

    drop policy if exists "Call participants send signaling" on realtime.messages;
    create policy "Call participants send signaling"
      on realtime.messages for insert to authenticated
      with check (
        realtime.topic() like 'call:%'
        and public.messaging_can_access_call_topic(realtime.topic())
      );
  end if;
end $$;
