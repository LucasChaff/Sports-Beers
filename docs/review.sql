-- Run in the project's SQL editor as the owner. Metadata only, no user rows.
-- One result set. A missing relation, no policies or false RLS needs review.
BEGIN READ ONLY;
WITH targets AS (
 SELECT 'public' AS ns, unnest(ARRAY['players','settings','teams','team_seeds','series','games',
 'predictions','mvp_predictions','champion_predictions','double_down','leagues',
 'league_members','push_subscriptions']) AS tbl
 UNION ALL SELECT 'storage','objects'
), inventory AS (
 SELECT t.*, c.oid, c.relrowsecurity, c.relforcerowsecurity
 FROM targets t LEFT JOIN pg_namespace n ON n.nspname=t.ns
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=t.tbl
)
SELECT ns||'.'||tbl AS object_name, r.rolname AS db_role,
 jsonb_build_object('exists',i.oid IS NOT NULL,'rls',relrowsecurity,'forced',relforcerowsecurity,
 'grants',ARRAY(SELECT op FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) AS ops(op)
 WHERE has_table_privilege(r.oid,i.oid,op)),
 'policies',(SELECT jsonb_agg(jsonb_build_object('name',policyname,'roles',roles,'mode',permissive,
 'command',cmd,'using',qual,'check',with_check)) FROM pg_policies WHERE schemaname=i.ns AND tablename=i.tbl)
 ) AS review
FROM inventory i CROSS JOIN pg_roles r WHERE r.rolname IN ('anon','authenticated')
UNION ALL
SELECT p.oid::regprocedure::text,r.rolname,
 jsonb_build_object('execute',has_function_privilege(r.oid,p.oid,'EXECUTE'),
 'security_definer',p.prosecdef,'settings',p.proconfig)
FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid CROSS JOIN pg_roles r
WHERE n.nspname='public' AND p.proname='recalculate_points' AND r.rolname IN ('anon','authenticated')
ORDER BY 1,2;
COMMIT;
