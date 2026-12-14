begin;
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

create or replace function public.berry_finish(post_key text, token uuid, payload jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update berry_posts set result=coalesce(payload,result), done=case when payload is null then done else false end, lock_until=null, claim_id=null, updated_at=now()
    where key=post_key and claim_id=token;
  return found;
end; $$;


commit;
