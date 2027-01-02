-- Apply after 001_responses.sql. Only an owner's direct session may delete.
begin;

create or replace function public.delete_response(
    p_response_id uuid, p_expected_version integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    account uuid := auth.uid();
    latest integer;
begin
    if account is null or auth.jwt() ->> 'client_id' is not null
       or auth.jwt() ->> 'is_anonymous' = 'true' then
        raise exception 'Only a direct user session can delete responses' using errcode = '42501';
    end if;

    -- Use the same lock as replace_response_answer. Never delete an unseen edit.
    select current_version into latest from public.responses
    where owner_id = account and response_id = p_response_id for update;
    if not found then return jsonb_build_object('error', 'unavailable'); end if;
    if latest is distinct from p_expected_version then
        return jsonb_build_object('error', 'conflict');
    end if;

    -- The composite foreign key in 001 cascades to all versions in this transaction.
    delete from public.responses where owner_id = account and response_id = p_response_id;
    return jsonb_build_object('deleted', true);
end;
$$;

revoke all on function public.delete_response(uuid,integer) from public, anon, authenticated;
grant execute on function public.delete_response(uuid,integer) to authenticated;

commit;
