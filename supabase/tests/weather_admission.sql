begin;
select extensions.plan(16);

insert into auth.users(id,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('11111111-1111-4111-8111-111111111111','weather-member@opentrack360.invalid','', '{}'::jsonb,'{}'::jsonb,now(),now());
insert into private.member_accounts(auth_user_id,username_normalized,display_name,auth_email,status,must_rotate_password,session_epoch)
values ('11111111-1111-4111-8111-111111111111','weather.member','Weather Member','weather-member@opentrack360.invalid','active',false,1);
insert into private.member_sessions(session_id,user_id,session_epoch)
values ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1);
insert into private.circles(id,name,kind,created_by,expires_at,archived_at)
values
 ('33333333-3333-4333-8333-333333333333','Weather Light Circle','lightweight','11111111-1111-4111-8111-111111111111',null,null),
 ('44444444-4444-4444-8444-444444444444','Weather Standard Circle','standard','11111111-1111-4111-8111-111111111111',null,null);
insert into private.circle_members(circle_id,user_id,membership_state)
values
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','active'),
 ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','active');

select extensions.ok((select relrowsecurity from pg_class where oid='private.weather_user_rate_limits'::regclass),'weather account limit table enforces RLS');
select extensions.ok((select relrowsecurity from pg_class where oid='private.weather_provider_usage'::regclass),'weather global usage table enforces RLS');
select extensions.ok(not has_table_privilege('authenticated','private.weather_user_rate_limits','select'),'members cannot read weather rate limits directly');
select extensions.ok(not has_function_privilege('anon','public.opentrack_weather_admit_request(uuid,uuid,uuid)','execute'),'anonymous clients cannot consume weather quota');
select extensions.ok(not has_function_privilege('authenticated','public.opentrack_weather_admit_request(uuid,uuid,uuid)','execute'),'members cannot bypass the API weather limiter');
select extensions.ok(has_function_privilege('service_role','public.opentrack_weather_admit_request(uuid,uuid,uuid)','execute'),'the server can use the weather admission function');
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,200,'an active member can query weather in a lightweight Circle');
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444')->>'httpStatus')::integer,403,'weather is not available from a standard Circle');
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,401,'an unregistered or revoked session cannot query weather');
update private.member_accounts set must_rotate_password=true where auth_user_id='11111111-1111-4111-8111-111111111111';
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,428,'temporary-password accounts must rotate before querying weather');
update private.member_accounts set must_rotate_password=false where auth_user_id='11111111-1111-4111-8111-111111111111';
update private.weather_user_rate_limits set window_started_at=now()-interval '2 hours',requests=20 where user_id='11111111-1111-4111-8111-111111111111';
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,200,'the per-member limit resets after its one-hour window');
select extensions.is((select count(*) from generate_series(1,19) as n(i) where (public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer=200),19::bigint,'per-member cap allows 20 requests in its one-hour window');
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,429,'the next request exceeds the per-member hourly cap');
update private.weather_user_rate_limits set window_started_at=now()-interval '2 hours',requests=0 where user_id='11111111-1111-4111-8111-111111111111';
update private.weather_provider_usage set daily_window=(now() at time zone 'UTC')::date,daily_requests=8000,hourly_window=date_trunc('hour',now() at time zone 'UTC') at time zone 'UTC',hourly_requests=0,minute_window=date_trunc('minute',now() at time zone 'UTC') at time zone 'UTC',minute_requests=0 where singleton;
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,429,'the global daily request ceiling protects the provider free quota');
update private.weather_user_rate_limits set window_started_at=now()-interval '2 hours',requests=0 where user_id='11111111-1111-4111-8111-111111111111';
update private.weather_provider_usage set daily_window=(now() at time zone 'UTC')::date,daily_requests=0,hourly_window=date_trunc('hour',now() at time zone 'UTC') at time zone 'UTC',hourly_requests=4000,minute_window=date_trunc('minute',now() at time zone 'UTC') at time zone 'UTC',minute_requests=0 where singleton;
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,429,'the global hourly request ceiling protects the provider quota');
update private.weather_user_rate_limits set window_started_at=now()-interval '2 hours',requests=0 where user_id='11111111-1111-4111-8111-111111111111';
update private.weather_provider_usage set daily_window=(now() at time zone 'UTC')::date,daily_requests=0,hourly_window=date_trunc('hour',now() at time zone 'UTC') at time zone 'UTC',hourly_requests=0,minute_window=date_trunc('minute',now() at time zone 'UTC') at time zone 'UTC',minute_requests=480 where singleton;
select extensions.is((public.opentrack_weather_admit_request('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')->>'httpStatus')::integer,429,'the global minute request ceiling protects the provider quota');

rollback;
