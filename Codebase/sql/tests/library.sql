-- Run on a disposable test database after migrations 001 and 002.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
set local role authenticated;

do $$
declare
    owner_claims text := '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
    item uuid;
    snapshot public.response_details%rowtype;
begin
    perform set_config('request.jwt.claims',owner_claims,true);
    item := (public.save_response('Question', 'First text', array['demo'], 'Manual', 'model A', 'test-1')->>'response_id')::uuid;
    assert public.replace_response_answer(item,1,'Second text','model B','Manual')->>'version' = '2';
    assert public.replace_response_answer(item,1,'Second text','model B','Manual')->>'error' = 'conflict';
    assert public.replace_response_answer(item,2,'Second text','model B','Manual')->>'version' = '2';
    assert public.replace_response_answer(item,2,'Third text','model C','Manual')->>'version' = '3';
    select * into strict snapshot from public.response_details where response_id = item;
    assert snapshot.answer = 'Third text' and snapshot.previous_version->>'answer' = 'Second text';
    assert snapshot.tags = array['demo'] and snapshot.question = 'Question';
    assert (select count(*) from public.response_versions where response_id = item) = 3;
    assert public.search_responses('First text','',1)->>'total' = '0';
    assert public.search_responses('Third text','demo',1)->>'total' = '1';
    assert public.delete_response(item,2)->>'error' = 'conflict';
    assert public.delete_response(item,null)->>'error' = 'conflict';

    perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002"}',true);
    assert public.delete_response(item,3)->>'error' = 'unavailable';
    assert public.replace_response_answer(item,3,'Overwrite','model D','Manual')->>'error' = 'unavailable';
    perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","client_id":"chat"}',true);
    begin
        perform public.delete_response(item,3);
        raise exception 'MCP deletion succeeded';
    exception when insufficient_privilege then null;
    end;

    perform set_config('request.jwt.claims',owner_claims,true);
    assert public.delete_response(item,3)->>'deleted' = 'true';
    assert public.delete_response(item,3)->>'error' = 'unavailable';
    assert not exists (select 1 from public.response_versions where response_id = item);
    assert not exists (select 1 from public.responses where response_id = item);
end;
$$;
rollback;
