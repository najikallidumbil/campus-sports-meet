-- Sports project SQL Editor. For a new account, set initial_password in your
-- private editor copy. Run this whole block as one statement.
do $assignment$
declare
  intended_email constant text := 'draw-admin@wafy-sports.invalid';
  initial_password text := ''; -- Enter the requested initial password between the quotes.
  target uuid;
  confirmed timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('sports_draw.bootstrap'), hashtext(lower(intended_email)));
  begin
    select id, email_confirmed_at into strict target, confirmed
    from auth.users where lower(email) = lower(intended_email) for update;
    if confirmed is null then
      raise exception 'The Auth user % exists but is unconfirmed. Verify ownership and confirm it before assigning privileges.', intended_email;
    end if;
  exception
    when too_many_rows then
      raise exception 'Multiple Auth users match %. Review their identities.', intended_email;
    when no_data_found then
      if length(initial_password) < 8 then
        raise exception 'New account: enter the initial password on the initial_password line in your private SQL Editor copy.';
      end if;
      target := gen_random_uuid();
      insert into auth.users (
        instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
        raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
        confirmation_token,email_change,email_change_token_new,recovery_token
      ) values (
        '00000000-0000-0000-0000-000000000000',target,'authenticated','authenticated',
        intended_email,extensions.crypt(initial_password,extensions.gen_salt('bf',10)),now(),
        '{"provider":"email","providers":["email"]}','{"display_name":"Draw Admin"}',now(),now(),'','','',''
      );
      insert into auth.identities(user_id,provider_id,provider,identity_data,created_at,updated_at)
      values(target,target::text,'email',jsonb_build_object('sub',target::text,'email',intended_email,'email_verified',true),now(),now());
  end;

  if exists(select 1 from public.staff where id=target) then
    raise exception 'This identity already has a staff assignment.';
  end if;
  insert into sports_draw.operators(user_id) values(target) on conflict(user_id) do nothing;
  update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}'::jsonb)
    || jsonb_build_object('display_name','Draw Admin') where id=target;
end;
$assignment$;
