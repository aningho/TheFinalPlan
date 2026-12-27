-- Bootstrap fix: allow the first admin promotion from the Supabase SQL editor.
-- Previously prevent_profile_role_change() called is_admin(), which is false
-- when auth.uid() is null (SQL editor / service role), so the owner could never
-- promote themselves to admin. Signed-in users still cannot change roles unless
-- they are an MFA-verified admin (auth.uid() is non-null in that case).

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Only an admin with MFA may change roles';
  end if;
  return new;
end;
$$;
