-- Security advisor fixes: fixed search_path, and no anonymous access to the access-check helper.
alter function public.prevent_audit_mutation() set search_path = '';
revoke execute on function public.has_company_access(uuid) from public, anon;
grant execute on function public.has_company_access(uuid) to authenticated, service_role;
