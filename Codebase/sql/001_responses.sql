-- MyStillTrue: run this entire file in Supabase SQL Editor.
-- Supports a fresh project or an existing MyStillTrue responses schema.
-- All changes commit together. Existing answers and profile names are preserved.
begin;

create table if not exists public.responses (
    response_id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references auth.users(id) on delete cascade,
    question text not null check (question ~ '[^[:space:]]'),
    tags text[] not null default '{}',
    saved_at timestamptz not null default now(),
    current_version integer not null default 1,
    validation_enabled boolean not null default false,
    topic_tracking_enabled boolean not null default false,
    request_key text,
    unique (owner_id, request_key),
    unique (owner_id, response_id)
);
create index if not exists responses_by_owner_date on public.responses(owner_id, saved_at desc);

create table if not exists public.response_versions (
    owner_id uuid not null,
    response_id uuid not null,
    version integer not null check (version > 0),
    answer text not null check (answer ~ '[^[:space:]]'),
    source text not null,
    model text not null,
    created_at timestamptz not null default now(),
    primary key (owner_id, response_id, version),
    foreign key (owner_id, response_id)
        references public.responses(owner_id, response_id) on delete cascade
);

-- Check at commit so we can create the response and its first answer together.
do $$
begin
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.responses'::regclass and conname = 'current_response_version_exists') then
        alter table public.responses add constraint current_response_version_exists
            foreign key (owner_id, response_id, current_version)
            references public.response_versions(owner_id, response_id, version)
            deferrable initially deferred;
    end if;
end;
$$;

-- One MCP URL for every app. Registration alone grants no library access.
create schema if not exists mystilltrue_private;
create table if not exists mystilltrue_private.mcp_server (
    singleton boolean primary key default true check (singleton),
    resource_url text not null check (resource_url ~ '^https://[a-zA-Z0-9.-]+/mcp$')
);
create table if not exists mystilltrue_private.mcp_approvals (
    owner_id uuid references auth.users(id) on delete cascade,
    client_id uuid,
    primary key (owner_id, client_id)
);
revoke all on mystilltrue_private.mcp_server, mystilltrue_private.mcp_approvals
    from public, anon, authenticated;
grant usage on schema mystilltrue_private to supabase_auth_admin;
grant select on mystilltrue_private.mcp_server, mystilltrue_private.mcp_approvals
    to supabase_auth_admin;

-- Only the signed-in user on the consent page can approve an app.
-- Supabase separately requires an approved OAuth request before issuing tokens.
create or replace function public.approve_mcp_client(p_client_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null or auth.jwt() ->> 'client_id' is not null
       or auth.jwt() ->> 'is_anonymous' = 'true' then
        raise exception 'Sign in directly to approve an app' using errcode = '42501';
    end if;
    insert into mystilltrue_private.mcp_approvals (owner_id, client_id)
    values (auth.uid(), p_client_id) on conflict do nothing;
end;
$$;
revoke all on function public.approve_mcp_client(uuid) from public, anon;
grant execute on function public.approve_mcp_client(uuid) to authenticated;

-- Supabase Auth hook. Ordinary Google sign-ins keep their original audience.
create or replace function public.mystilltrue_access_token(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
    claims jsonb := (event -> 'claims') - 'mystilltrue_mcp';
    oauth_client text := coalesce(event -> 'claims' ->> 'client_id', event ->> 'client_id');
    resource text;
begin
    if oauth_client is not null then
        claims := claims || jsonb_build_object('client_id', oauth_client);
        select resource_url into resource from mystilltrue_private.mcp_server
        where exists (
            select 1 from mystilltrue_private.mcp_approvals
            where owner_id = (claims ->> 'sub')::uuid and client_id = oauth_client::uuid
        );
        if resource is not null then
            claims := claims || jsonb_build_object('aud', resource, 'mystilltrue_mcp', true);
        end if;
    end if;
    return jsonb_build_object('claims', claims);
end;
$$;
revoke all on function public.mystilltrue_access_token(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.mystilltrue_access_token(jsonb) to supabase_auth_admin;

-- Only direct sessions and tokens issued for MyStillTrue may read or save.
create or replace function public.mystilltrue_can_access()
returns boolean language sql stable security invoker set search_path = '' as $$
    select auth.jwt() ->> 'client_id' is null
        or coalesce(auth.jwt() ->> 'mystilltrue_mcp' = 'true', false);
$$;
revoke all on function public.mystilltrue_can_access() from public, anon;
grant execute on function public.mystilltrue_can_access() to authenticated;

alter table public.responses enable row level security;
alter table public.response_versions enable row level security;
drop policy if exists read_own_responses on public.responses;
create policy read_own_responses on public.responses for select
    to authenticated using (
        owner_id = (select auth.uid()) and (select public.mystilltrue_can_access())
    );
drop policy if exists read_own_response_versions on public.response_versions;
create policy read_own_response_versions on public.response_versions for select
    to authenticated using (
        owner_id = (select auth.uid()) and (select public.mystilltrue_can_access())
        and ((select auth.jwt() ->> 'client_id') is null or exists (
            select 1 from public.responses r
            where r.response_id = response_versions.response_id
              and r.owner_id = response_versions.owner_id
              and r.current_version = response_versions.version
        ))
    );

revoke all on public.responses, public.response_versions from public, anon, authenticated;
grant select on public.responses, public.response_versions to authenticated;

-- Profiles for new and existing accounts.

create table if not exists public.profiles (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    owner_name text
);

-- Also upgrade existing profiles. Supabase Auth manages the email address.
alter table public.profiles add column if not exists email text;

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
-- Keep email out of chatbot profile queries and response views.
grant select (owner_id, owner_name), update (owner_name) on public.profiles to authenticated;
drop policy if exists read_own_profile on public.profiles;
create policy read_own_profile on public.profiles for select
    to authenticated using (
        owner_id = (select auth.uid()) and (select public.mystilltrue_can_access())
    );
drop policy if exists edit_own_name on public.profiles;
create policy edit_own_name on public.profiles for update
    to authenticated using (
        owner_id = (select auth.uid()) and (select auth.jwt() ->> 'client_id') is null
    )
    with check (owner_id = (select auth.uid()));

-- Use the name only for display. Access is always based on the user ID.
create or replace function public.mystilltrue_create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    insert into public.profiles (owner_id, owner_name, email)
    values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name', E' \t\n\r'), ''),
                             nullif(btrim(new.raw_user_meta_data ->> 'name', E' \t\n\r'), '')),
            new.email)
    on conflict (owner_id) do update set email = excluded.email
    where profiles.email is distinct from excluded.email;
    return new;
end;
$$;
revoke all on function public.mystilltrue_create_profile() from public, anon, authenticated;

create or replace trigger mystilltrue_profile_after_signup
    after insert or update of email on auth.users
    for each row execute function public.mystilltrue_create_profile();

-- Fill in existing emails without overwriting custom display names.
insert into public.profiles (owner_id, owner_name, email)
select id, coalesce(nullif(btrim(raw_user_meta_data ->> 'full_name', E' \t\n\r'), ''),
                    nullif(btrim(raw_user_meta_data ->> 'name', E' \t\n\r'), '')), email
from auth.users
on conflict (owner_id) do update set email = excluded.email
where profiles.email is distinct from excluded.email;

-- Response versions already reference their response using both owner_id and response_id.
do $$
begin
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.responses'::regclass and conname = 'response_profile') then
        alter table public.responses add constraint response_profile
            foreign key (owner_id) references public.profiles(owner_id) on delete cascade;
    end if;
end;
$$;

create or replace view public.current_responses with (security_invoker = true) as
select b.response_id, b.question, b.tags, b.saved_at, b.validation_enabled,
       b.topic_tracking_enabled, a.answer, a.source, a.model, p.owner_name
from public.responses b join public.response_versions a
  on (b.owner_id, b.response_id, b.current_version) = (a.owner_id, a.response_id, a.version)
join public.profiles p on p.owner_id = b.owner_id;

revoke all on public.current_responses from public, anon, authenticated;
grant select on public.current_responses to authenticated;

alter table public.response_versions
    alter column model set not null;

do $$
begin
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.response_versions'::regclass and conname = 'response_model_required') then
        alter table public.response_versions add constraint response_model_required check (model ~ '[^[:space:]]');
    end if;
end;
$$;

-- Serialize edits to the same response. Keep every prior version intact.
create or replace function public.replace_response_answer(
    p_response_id uuid, p_expected_version integer, p_answer text, p_model text, p_source text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    account uuid := auth.uid();
    current_answer public.response_versions%rowtype;
    next_version integer;
begin
    if account is null then raise exception 'Sign in first'; end if;
    if auth.jwt() ->> 'client_id' is not null then
        raise exception 'Only a direct user session can replace answers' using errcode = '42501';
    end if;
    if p_model is null or p_model !~ '[^[:space:]]' then raise exception 'Model required'; end if;
    if p_answer is null or p_answer !~ '[^[:space:]]' then raise exception 'Answer required'; end if;

    perform 1 from public.responses
    where owner_id = account and response_id = p_response_id for update;
    if not found then return jsonb_build_object('error', 'unavailable'); end if;

    select v.* into current_answer
    from public.responses r join public.response_versions v
      on (v.owner_id, v.response_id, v.version) = (r.owner_id, r.response_id, r.current_version)
    where r.owner_id = account and r.response_id = p_response_id;

    if not found then return jsonb_build_object('error', 'unavailable'); end if;
    if current_answer.version is distinct from p_expected_version then
        return jsonb_build_object('error', 'conflict');
    end if;
    if current_answer.answer = p_answer then
        return jsonb_build_object('version', current_answer.version);
    end if;

    next_version := current_answer.version + 1;
    insert into public.response_versions(owner_id, response_id, version, answer, model, source)
    values (account, p_response_id, next_version, p_answer, p_model, p_source);

    update public.responses set current_version = next_version
    where owner_id = account and response_id = p_response_id;
    return jsonb_build_object('version', next_version);
end;
$$;

revoke all on function public.replace_response_answer(uuid,integer,text,text,text)
    from public, anon, authenticated;
grant execute on function public.replace_response_answer(uuid,integer,text,text,text) to authenticated;

-- The detail screen gets the current answer and one comparison. Search still
-- selects only current fields from current_responses.
create or replace view public.response_details with (security_invoker = true) as
select c.*, r.current_version, v.created_at as version_created_at,
       case when prev.version is not null then jsonb_build_object(
           'version', prev.version, 'answer', prev.answer, 'model', prev.model,
           'source', prev.source, 'created_at', prev.created_at
       ) end as previous_version
from public.current_responses c
join public.responses r on r.response_id = c.response_id
join public.response_versions v
  on (v.owner_id, v.response_id, v.version) = (r.owner_id, r.response_id, r.current_version)
left join public.response_versions prev
  on (prev.owner_id, prev.response_id, prev.version) = (r.owner_id, r.response_id, r.current_version - 1);

revoke all on public.response_details from public, anon, authenticated;
grant select on public.response_details to authenticated;

-- Both servers use the signed-in user's identity.
create or replace function public.save_response(
    p_question text, p_answer text, p_tags text[], p_source text, p_model text, p_key text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    account uuid := auth.uid();
    saved public.responses%rowtype;
begin
    if account is null then raise exception 'Sign in first'; end if;
    if not public.mystilltrue_can_access() then
        raise exception 'Unauthorized client' using errcode = '42501';
    end if;
    insert into public.responses(owner_id, question, tags, request_key)
    values (account, p_question, p_tags, nullif(p_key, ''))
    on conflict (owner_id, request_key) do nothing returning * into saved;

    if found then
        insert into public.response_versions(owner_id, response_id, version, answer, source, model)
        values (account, saved.response_id, 1, p_answer, p_source, p_model);
    else
        -- A retry should return the same receipt, even after a server restart.
        select b.* into saved from public.responses b
        join public.response_versions a on a.owner_id = b.owner_id and a.response_id = b.response_id
        where b.owner_id = account and b.request_key = p_key and a.version = 1
          and b.question = p_question and b.tags = p_tags and a.answer = p_answer
          and a.source = p_source and a.model = p_model;
        if not found then raise exception 'Request key already used for different content'; end if;
    end if;
    return jsonb_build_object('response_id', saved.response_id, 'saved_at', saved.saved_at);
end;
$$;

revoke all on function public.save_response(text,text,text[],text,text,text)
    from public, anon, authenticated;
grant execute on function public.save_response(text,text,text[],text,text,text) to authenticated;

-- Row-level security on the underlying tables limits results to this user.
create or replace function public.search_responses(p_query text, p_tag text, p_page integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
    with matches as (
        select response_id, question, answer, tags, source, model, saved_at, owner_name
        from public.current_responses
        where (select auth.uid()) is not null
          and (p_tag = '' or exists (select 1 from unnest(tags) t where lower(t) = lower(p_tag)))
          and strpos(lower(concat_ws(' ', question, answer, source, array_to_string(tags, ' '))),
                     lower(p_query)) > 0
    ), page_rows as (
        select * from matches order by saved_at desc, response_id
        limit 10 offset (p_page::bigint - 1) * 10
    )
    select jsonb_build_object('total', (select count(*) from matches),
        'results', coalesce(jsonb_agg(page_rows order by saved_at desc, response_id), '[]'::jsonb))
    from page_rows;
$$;

revoke all on function public.search_responses(text,text,integer) from public, anon, authenticated;
grant execute on function public.search_responses(text,text,integer) to authenticated;

commit;
