create table private.weather_user_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  requests integer not null default 0 check (requests >= 0)
);

create table private.weather_provider_usage (
  singleton boolean primary key default true check (singleton),
  daily_window date not null,
  daily_requests integer not null default 0 check (daily_requests >= 0),
  hourly_window timestamptz not null,
  hourly_requests integer not null default 0 check (hourly_requests >= 0),
  minute_window timestamptz not null,
  minute_requests integer not null default 0 check (minute_requests >= 0)
);

insert into private.weather_provider_usage(singleton, daily_window, hourly_window, minute_window)
values (true, (now() at time zone 'UTC')::date,
  date_trunc('hour', now() at time zone 'UTC') at time zone 'UTC',
  date_trunc('minute', now() at time zone 'UTC') at time zone 'UTC')
on conflict (singleton) do nothing;

alter table private.weather_user_rate_limits enable row level security;
alter table private.weather_provider_usage enable row level security;
revoke all on table private.weather_user_rate_limits, private.weather_provider_usage from public, anon, authenticated, service_role;

create or replace function public.opentrack_weather_admit_request(
  p_user_id uuid,
  p_session_id uuid,
  p_circle_id uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a private.member_accounts%rowtype;
  v_now timestamptz := clock_timestamp();
  v_daily date;
  v_hour timestamptz;
  v_minute timestamptz;
  v_user_requests integer;
  v_daily_requests integer;
  v_hourly_requests integer;
  v_minute_requests integer;
begin
  select * into a
  from private.member_accounts
  where auth_user_id = p_user_id and status = 'active'
  for update;
  if a.account_id is null or not exists (
    select 1 from private.member_sessions s
    where s.session_id = p_session_id and s.user_id = p_user_id
      and s.session_epoch = a.session_epoch and s.revoked_at is null
  ) then
    return jsonb_build_object('httpStatus',401,'body',jsonb_build_object('error',jsonb_build_object('code','unauthorized','message','Unauthorized')));
  end if;
  if a.must_rotate_password then
    return jsonb_build_object('httpStatus',428,'body',jsonb_build_object('error',jsonb_build_object('code','password_rotation_required','message','Password rotation required')));
  end if;
  if not exists (
    select 1
    from private.circle_members cm
    join private.circles c on c.id = cm.circle_id
    where cm.circle_id = p_circle_id and cm.user_id = p_user_id
      and cm.membership_state = 'active' and c.kind = 'lightweight'
      and c.archived_at is null and (c.expires_at is null or c.expires_at > v_now)
  ) then
    return jsonb_build_object('httpStatus',403,'body',jsonb_build_object('error',jsonb_build_object('code','light_circle_required','message','Weather is available to active members of a lightweight Circle')));
  end if;

  insert into private.weather_user_rate_limits(user_id, window_started_at, requests)
  values (p_user_id, v_now, 1)
  on conflict (user_id) do update set
    window_started_at = case
      when private.weather_user_rate_limits.window_started_at < v_now - interval '1 hour' then v_now
      else private.weather_user_rate_limits.window_started_at
    end,
    requests = case
      when private.weather_user_rate_limits.window_started_at < v_now - interval '1 hour' then 1
      else private.weather_user_rate_limits.requests + 1
    end
  returning requests into v_user_requests;
  if v_user_requests > 20 then
    return jsonb_build_object('httpStatus',429,'body',jsonb_build_object('error',jsonb_build_object('code','rate_limited','message','Try again later')));
  end if;

  v_daily := (v_now at time zone 'UTC')::date;
  v_hour := date_trunc('hour', v_now at time zone 'UTC') at time zone 'UTC';
  v_minute := date_trunc('minute', v_now at time zone 'UTC') at time zone 'UTC';
  insert into private.weather_provider_usage(singleton, daily_window, daily_requests, hourly_window, hourly_requests, minute_window, minute_requests)
  values (true, v_daily, 1, v_hour, 1, v_minute, 1)
  on conflict (singleton) do update set
    daily_window = excluded.daily_window,
    daily_requests = case when private.weather_provider_usage.daily_window = excluded.daily_window then private.weather_provider_usage.daily_requests + 1 else 1 end,
    hourly_window = excluded.hourly_window,
    hourly_requests = case when private.weather_provider_usage.hourly_window = excluded.hourly_window then private.weather_provider_usage.hourly_requests + 1 else 1 end,
    minute_window = excluded.minute_window,
    minute_requests = case when private.weather_provider_usage.minute_window = excluded.minute_window then private.weather_provider_usage.minute_requests + 1 else 1 end
  returning daily_requests, hourly_requests, minute_requests
  into v_daily_requests, v_hourly_requests, v_minute_requests;
  if v_daily_requests > 8000 or v_hourly_requests > 4000 or v_minute_requests > 480 then
    return jsonb_build_object('httpStatus',429,'body',jsonb_build_object('error',jsonb_build_object('code','rate_limited','message','Try again later')));
  end if;

  return jsonb_build_object('httpStatus',200,'body',jsonb_build_object('allowed',true));
end;
$$;

revoke all on function public.opentrack_weather_admit_request(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.opentrack_weather_admit_request(uuid,uuid,uuid) to service_role;
