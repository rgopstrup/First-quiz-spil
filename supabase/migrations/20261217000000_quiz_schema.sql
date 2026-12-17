-- Quizspil: tabeller, sikkerhed og spillogik.
-- Al skrivning sker gennem funktionerne; klienterne kan kun læse games og players.

create schema if not exists private;

-- Spørgsmålsbanken. Ingen klientadgang, så facit ikke kan slås op fra mobilen.
create table public.questions (
  id bigint generated always as identity primary key,
  question text not null,
  options text[] not null check (array_length(options, 1) = 4),
  correct_index int not null check (correct_index between 0 and 3),
  active boolean not null default true
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  status text not null default 'lobby' check (status in ('lobby','question','reveal','finished')),
  current_question int not null default 0,
  question_count int not null default 10,
  question text,
  options text[],
  correct_index int,            -- udfyldes først når facit må vises
  answer_counts int[],          -- antal svar pr. mulighed, udfyldes ved facit
  answered_count int not null default 0,
  question_started_at timestamptz,
  phase_ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  score int not null default 0,
  last_points int not null default 0,
  joined_at timestamptz not null default now()
);
create unique index players_game_name on public.players (game_id, lower(name));

create table private.host_tokens (
  game_id uuid primary key references public.games on delete cascade,
  token uuid not null default gen_random_uuid()
);
create table private.player_tokens (
  player_id uuid primary key references public.players on delete cascade,
  token uuid not null default gen_random_uuid()
);
create table private.game_questions (
  game_id uuid not null references public.games on delete cascade,
  position int not null,
  question_id bigint not null references public.questions on delete cascade,
  primary key (game_id, position)
);
create table private.answers (
  game_id uuid not null references public.games on delete cascade,
  player_id uuid not null references public.players on delete cascade,
  position int not null,
  choice int not null check (choice between 0 and 3),
  points int not null,
  answered_at timestamptz not null default now(),
  primary key (player_id, position)
);
create index answers_game_position on private.answers (game_id, position);
create index game_questions_question on private.game_questions (question_id);

alter table public.questions enable row level security;
alter table public.games enable row level security;
alter table public.players enable row level security;
revoke all on public.questions, public.games, public.players from anon, authenticated;
grant select on public.games, public.players to anon, authenticated;
create policy "alle kan se spil" on public.games for select to anon, authenticated using (true);
create policy "alle kan se spillere" on public.players for select to anon, authenticated using (true);

-- Interne hjælpefunktioner ------------------------------------------------

create function private.show_question(p_game uuid, p_position int) returns void
language plpgsql set search_path = '' as $$
declare q public.questions;
begin
  select qu.* into q from private.game_questions gq
    join public.questions qu on qu.id = gq.question_id
   where gq.game_id = p_game and gq.position = p_position;
  update public.games set
    status = 'question', current_question = p_position,
    question = q.question, options = q.options,
    correct_index = null, answer_counts = null, answered_count = 0,
    question_started_at = clock_timestamp(),
    phase_ends_at = clock_timestamp() + interval '20 seconds'
  where id = p_game;
  update public.players set last_points = 0 where game_id = p_game;
end $$;

create function private.reveal(p_game uuid) returns void
language plpgsql set search_path = '' as $$
declare g public.games; v_correct int;
begin
  select * into g from public.games where id = p_game;
  select qu.correct_index into v_correct from private.game_questions gq
    join public.questions qu on qu.id = gq.question_id
   where gq.game_id = p_game and gq.position = g.current_question;
  -- Point lægges først til nu, så stillingen ikke afslører facit undervejs.
  update public.players p set score = p.score + a.points, last_points = a.points
    from private.answers a
   where a.player_id = p.id and a.game_id = p_game and a.position = g.current_question;
  update public.games set
    status = 'reveal', correct_index = v_correct,
    answer_counts = array(
      select count(a.player_id)::int from generate_series(0, 3) c
      left join private.answers a
        on a.game_id = p_game and a.position = g.current_question and a.choice = c
      group by c order by c),
    phase_ends_at = clock_timestamp() + interval '6 seconds'
  where id = p_game;
end $$;

create function private.check_host(p_game uuid, p_token uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from private.host_tokens where game_id = p_game and token = p_token) then
    raise exception 'Kun værten kan gøre det';
  end if;
end $$;

-- Funktioner som appen kalder ----------------------------------------------

create function public.server_time() returns timestamptz
language sql volatile set search_path = '' as $$ select clock_timestamp() $$;

create function public.create_game() returns json
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_code text; v_token uuid;
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  delete from public.games where created_at < now() - interval '1 day';
  if (select count(*) from public.games) >= 500 then
    raise exception 'Der er for mange aktive spil. Prøv igen senere';
  end if;
  loop
    select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '')
      into v_code from generate_series(1, 5);
    begin
      insert into public.games (code) values (v_code) returning id into v_id;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  insert into private.host_tokens (game_id) values (v_id) returning token into v_token;
  return json_build_object('game_id', v_id, 'code', v_code, 'host_token', v_token);
end $$;

create function public.join_game(p_code text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare g public.games; v_name text := btrim(p_name); v_id uuid; v_token uuid;
begin
  select * into g from public.games where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Der findes intet spil med den kode'; end if;
  if g.status <> 'lobby' then raise exception 'Spillet er allerede startet'; end if;
  if v_name is null or char_length(v_name) not between 1 and 20 then
    raise exception 'Navnet skal være 1-20 tegn';
  end if;
  if (select count(*) from public.players where game_id = g.id) >= 50 then
    raise exception 'Spilrummet er fyldt';
  end if;
  begin
    insert into public.players (game_id, name) values (g.id, v_name) returning id into v_id;
  exception when unique_violation then
    raise exception 'Navnet er allerede taget';
  end;
  insert into private.player_tokens (player_id) values (v_id) returning token into v_token;
  return json_build_object('game_id', g.id, 'player_id', v_id, 'player_token', v_token);
end $$;

create function public.start_game(p_game uuid, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games; v_count int;
begin
  perform private.check_host(p_game, p_token);
  select * into g from public.games where id = p_game for update;
  if g.status <> 'lobby' then return; end if;
  if not exists (select 1 from public.players where game_id = p_game) then
    raise exception 'Der skal være mindst én spiller';
  end if;
  delete from private.game_questions where game_id = p_game;
  insert into private.game_questions (game_id, position, question_id)
    select p_game, row_number() over (), id
      from (select id from public.questions where active order by random() limit 10) q;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Der er ingen spørgsmål i databasen'; end if;
  update public.games set question_count = v_count where id = p_game;
  perform private.show_question(p_game, 1);
end $$;

create function public.submit_answer(p_player uuid, p_token uuid, p_position int, p_choice int) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games; v_game uuid; v_correct int; v_left numeric; v_points int := 0; v_answered int;
begin
  select pl.game_id into v_game from public.players pl
    join private.player_tokens t on t.player_id = pl.id
   where pl.id = p_player and t.token = p_token;
  if not found then raise exception 'Ukendt spiller'; end if;
  select * into g from public.games where id = v_game for update;
  if g.status <> 'question' or g.current_question <> p_position or clock_timestamp() > g.phase_ends_at then
    raise exception 'Tiden er gået';
  end if;
  if p_choice is null or p_choice not between 0 and 3 then raise exception 'Ugyldigt svar'; end if;
  select qu.correct_index into v_correct from private.game_questions gq
    join public.questions qu on qu.id = gq.question_id
   where gq.game_id = v_game and gq.position = p_position;
  if p_choice = v_correct then
    v_left := greatest(0, extract(epoch from g.phase_ends_at - clock_timestamp()));
    v_points := 500 + round(500 * least(v_left / 20, 1));
  end if;
  insert into private.answers (game_id, player_id, position, choice, points)
    values (v_game, p_player, p_position, p_choice, v_points)
    on conflict (player_id, position) do nothing;   -- første svar tæller
  select count(*) into v_answered from private.answers where game_id = v_game and position = p_position;
  update public.games set answered_count = v_answered where id = v_game;
  if v_answered >= (select count(*) from public.players where game_id = v_game) then
    perform private.reveal(v_game);
  end if;
end $$;

-- Skifter fase når tiden er gået. Alle må kalde den, for serveren afgør selv
-- om det er tid. Så går spillet ikke i stå, hvis værtens fane sover.
create function public.tick(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games;
begin
  select * into g from public.games where id = p_game for update;
  if not found or g.phase_ends_at is null or clock_timestamp() < g.phase_ends_at then return; end if;
  if g.status = 'question' then
    perform private.reveal(p_game);
  elsif g.status = 'reveal' then
    if g.current_question < g.question_count then
      perform private.show_question(p_game, g.current_question + 1);
    else
      update public.games set status = 'finished', phase_ends_at = null where id = p_game;
    end if;
  end if;
end $$;

-- Spillerens eget svar (bruges hvis mobilen genindlæses midt i et spørgsmål).
create function public.my_answer(p_player uuid, p_token uuid, p_position int) returns int
language sql security definer set search_path = '' as $$
  select a.choice from private.answers a
    join private.player_tokens t on t.player_id = a.player_id
   where a.player_id = p_player and t.token = p_token and a.position = p_position
$$;

create function public.restart_game(p_game uuid, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_host(p_game, p_token);
  perform 1 from public.games where id = p_game and status = 'finished' for update;
  if not found then return; end if;
  delete from private.answers where game_id = p_game;
  update public.players set score = 0, last_points = 0 where game_id = p_game;
  update public.games set status = 'lobby', current_question = 0, question = null, options = null,
    correct_index = null, answer_counts = null, answered_count = 0,
    question_started_at = null, phase_ends_at = null, created_at = now()
  where id = p_game;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function public.server_time(), public.create_game(), public.join_game(text, text),
  public.start_game(uuid, uuid), public.submit_answer(uuid, uuid, int, int), public.tick(uuid),
  public.my_answer(uuid, uuid, int), public.restart_game(uuid, uuid) to anon, authenticated;

-- Supabase Realtime
alter publication supabase_realtime add table public.games, public.players;
