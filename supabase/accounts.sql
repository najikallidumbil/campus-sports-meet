-- Run manually in the sports project's SQL Editor after schema.sql.
-- Replace the admin placeholder locally with the requested initial password.
-- One-time bootstrap. Existing accounts cause a rollback, never a password reset.
begin;
create temporary table initial_logins(email text,password text) on commit preserve rows;
do $$
declare
 i integer; uid uuid; addr text; pw text;
 admin_password text := 'REPLACE_WITH_REQUESTED_ADMIN_PASSWORD';
begin
 if admin_password = 'REPLACE_WITH_REQUESTED_ADMIN_PASSWORD' then
   raise exception 'Set the admin password in a private copy first';
 end if;
 for i in 0..3 loop
   uid := gen_random_uuid();
   addr := case when i=0 then 'sportsadmin@sports.com' else format('team%s@sports.com',i) end;
   pw := case when i=0 then admin_password else encode(extensions.gen_random_bytes(18),'hex') end;
   insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,email_change,email_change_token_new,recovery_token)
   values ('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',addr,
    extensions.crypt(pw,extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
   insert into auth.identities(user_id,provider_id,provider,identity_data,created_at,updated_at)
   values(uid,uid::text,'email',jsonb_build_object('sub',uid::text,'email',addr,'email_verified',true),now(),now());
   insert into public.staff values(uid,case when i=0 then 'admin' else 'leader' end,nullif(i,0));
   insert into initial_logins values(addr,pw);
 end loop;
end $$;
commit;
select * from initial_logins order by email;
