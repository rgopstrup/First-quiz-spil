\set ON_ERROR_STOP on
do $$
declare g json; a json; b json; gid uuid; ht uuid; n int; r public.games; c int; ok boolean;
begin
  g := public.create_game(); gid := (g->>'game_id')::uuid; ht := (g->>'host_token')::uuid;
  begin perform public.start_game(gid, ht); raise exception 'FEJL: start uden spillere';
  exception when others then assert sqlerrm like 'Der skal være%', sqlerrm; end;
  a := public.join_game(lower(g->>'code'), ' Anna '); b := public.join_game(g->>'code', 'Bo');
  begin perform public.join_game(g->>'code', 'ANNA'); raise exception 'FEJL: dublet';
  exception when others then assert sqlerrm like 'Navnet er allerede%', sqlerrm; end;
  begin perform public.start_game(gid, gen_random_uuid()); raise exception 'FEJL: falsk vært';
  exception when others then assert sqlerrm like 'Kun værten%', sqlerrm; end;
  perform public.start_game(gid, ht);
  begin perform public.join_game(g->>'code', 'Sen'); raise exception 'FEJL: sen deltager';
  exception when others then assert sqlerrm like 'Spillet er allerede%', sqlerrm; end;

  for n in 1..10 loop
    select * into r from public.games where id = gid;
    assert r.status='question' and r.current_question=n and r.correct_index is null, 'spørgsmål '||n;
    select qu.correct_index into c from private.game_questions gq join public.questions qu on qu.id=gq.question_id
      where gq.game_id=gid and gq.position=n;
    perform public.submit_answer((a->>'player_id')::uuid,(a->>'player_token')::uuid,n,c);
    perform public.submit_answer((a->>'player_id')::uuid,(a->>'player_token')::uuid,n,(c+1)%4); -- ignoreres
    assert public.my_answer((a->>'player_id')::uuid,(a->>'player_token')::uuid,n)=c;
    perform public.tick(gid);
    assert (select status from public.games where id=gid)='question', 'tick for tidligt';
    assert (select last_points from public.players where id=(a->>'player_id')::uuid)=0, 'point lækket';
    if n < 10 then
      perform public.submit_answer((b->>'player_id')::uuid,(b->>'player_token')::uuid,n,(c+1)%4);
    else  -- Bo svarer ikke: tiden skal udløbe
      update public.games set phase_ends_at=now()-interval '1 second' where id=gid;
      begin perform public.submit_answer((b->>'player_id')::uuid,(b->>'player_token')::uuid,n,c);
        raise exception 'FEJL: svar efter tid';
      exception when others then assert sqlerrm='Tiden er gået', sqlerrm; end;
      perform public.tick(gid);
    end if;
    select * into r from public.games where id=gid;
    assert r.status='reveal' and r.correct_index=c, 'facit '||n;
    assert r.answer_counts[c+1]=1, 'optælling';
    update public.games set phase_ends_at=now()-interval '1 second' where id=gid;
    perform public.tick(gid);
  end loop;
  assert (select status from public.games where id=gid)='finished';
  assert (select score from public.players where id=(a->>'player_id')::uuid) between 9900 and 10000;
  assert (select score from public.players where id=(b->>'player_id')::uuid)=0;
  perform public.restart_game(gid, ht);
  assert (select status from public.games where id=gid)='lobby';
  perform public.start_game(gid, ht);
  assert (select current_question from public.games where id=gid)=1;
  delete from public.games where id=gid;
  raise notice 'ALLE SPILTESTS BESTÅET';
end $$;
-- En almindelig klient må hverken se facit, skrive direkte eller kalde interne funktioner.
set role anon;
do $$
declare s text;
begin
  foreach s in array array[
    'select * from public.questions','select * from private.answers',
    'update public.players set score=999999','insert into public.games(code) values (''X'')',
    'select private.reveal(gen_random_uuid())'] loop
    begin execute s; raise exception 'FEJL: tilladt: %', s;
    exception when insufficient_privilege then null; end;
  end loop;
  perform public.create_game();
  raise notice 'ALLE SIKKERHEDSTESTS BESTÅET';
end $$;
