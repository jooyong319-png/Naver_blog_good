-- Dedicated tables for the single-user Berry Visit app. Run once in Supabase SQL Editor.
create table if not exists public.berry_posts (
  key text primary key, result jsonb, done boolean not null default false,
  lock_until timestamptz, claim_id uuid, updated_at timestamptz not null default now()
);
create table if not exists public.berry_limits (key text primary key, used integer not null default 0);
alter table public.berry_posts enable row level security;
alter table public.berry_limits enable row level security;
revoke all on public.berry_posts, public.berry_limits from anon, authenticated;

create or replace function public.berry_login_attempt(bucket text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into berry_limits(key, used) values ('login:' || bucket, 1)
    on conflict(key) do update set used = berry_limits.used + 1 returning used into n;
  return n <= 20;
end; $$;

create or replace function public.berry_claim(post_key text, daily_limit integer, monthly_limit integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p berry_posts; d text; m text; du integer; mu integer; token uuid;
begin
  -- One global transactional lock protects quotas and same-post claims across server instances.
  perform pg_advisory_xact_lock(718203491);
  select * into p from berry_posts where key = post_key;
  if p.result is not null then return jsonb_build_object('status','cached','result',p.result || jsonb_build_object('done',p.done)); end if;
  if p.lock_until > now() then return jsonb_build_object('status','busy'); end if;
  d := 'day:' || to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD');
  m := 'month:' || to_char(now() at time zone 'Asia/Seoul','YYYY-MM');
  select used into du from berry_limits where key=d;
  select used into mu from berry_limits where key=m;
  if coalesce(du,0) >= daily_limit or coalesce(mu,0) >= monthly_limit then return jsonb_build_object('status','limit'); end if;
  insert into berry_limits(key,used) values(d,1),(m,1) on conflict(key) do update set used=berry_limits.used+1;
  token := gen_random_uuid();
  insert into berry_posts(key, lock_until, claim_id) values(post_key,now()+interval '2 minutes',token)
  on conflict(key) do update set lock_until=excluded.lock_until, claim_id=token, updated_at=now();
  return jsonb_build_object('status','claimed','token',token);
end; $$;

create or replace function public.berry_finish(post_key text, token uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update berry_posts set result=coalesce(payload,result), done=case when payload is null then done else false end, lock_until=null, claim_id=null, updated_at=now()
    where key=post_key and claim_id=token;
  return found;
end; $$;

create or replace function public.berry_history() returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.result || jsonb_build_object('done',x.done) order by x.updated_at desc),'[]'::jsonb)
  from (select result,done,updated_at from berry_posts where result is not null order by updated_at desc limit 500) x;
$$;

create or replace function public.berry_edit(post_key text, new_comment text, completed boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update berry_posts set result=jsonb_set(result,'{comment}',to_jsonb(new_comment)), done=completed, updated_at=now()
  where key=post_key and result is not null;
  return found;
end; $$;

revoke all on function public.berry_login_attempt(text), public.berry_claim(text,integer,integer), public.berry_finish(text,uuid,jsonb), public.berry_history(), public.berry_edit(text,text,boolean) from public, anon, authenticated;
grant execute on function public.berry_login_attempt(text), public.berry_claim(text,integer,integer), public.berry_finish(text,uuid,jsonb), public.berry_history(), public.berry_edit(text,text,boolean) to service_role;

create or replace function public.berry_claim_fresh(post_key text, daily_limit integer, monthly_limit integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p berry_posts; d text; m text; du integer; mu integer; token uuid;
begin
  -- One global transactional lock protects quotas and same-post claims across server instances.
  perform pg_advisory_xact_lock(718203491);
  select * into p from berry_posts where key = post_key;
  if p.lock_until > now() then return jsonb_build_object('status','busy'); end if;
  d := 'day:' || to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD');
  m := 'month:' || to_char(now() at time zone 'Asia/Seoul','YYYY-MM');
  select used into du from berry_limits where key=d;
  select used into mu from berry_limits where key=m;
  if coalesce(du,0) >= daily_limit or coalesce(mu,0) >= monthly_limit then return jsonb_build_object('status','limit'); end if;
  insert into berry_limits(key,used) values(d,1),(m,1) on conflict(key) do update set used=berry_limits.used+1;
  token := gen_random_uuid();
  insert into berry_posts(key, lock_until, claim_id) values(post_key,now()+interval '2 minutes',token)
  on conflict(key) do update set lock_until=excluded.lock_until, claim_id=token, updated_at=now();
  return jsonb_build_object('status','claimed','token',token);
end; $$;

revoke all on function public.berry_claim_fresh(text,integer,integer) from public, anon, authenticated;
grant execute on function public.berry_claim_fresh(text,integer,integer) to service_role;
