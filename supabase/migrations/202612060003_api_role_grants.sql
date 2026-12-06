-- New Supabase projects no longer grant table access to API roles by default.
-- Server (service_role) gets full access; signed-in users get access that row level security still limits; anonymous gets none.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated, anon;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role, authenticated;
alter default privileges in schema public grant usage, select on sequences to service_role, authenticated;
