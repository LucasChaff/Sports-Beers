# Deployment checklist

Use a separate staging project and synthetic users. Never commit production audit outputs, private keys or user records.

- Use server-verified identities, restrict profile access and enforce admin privileges on the server.
- Enforce pick ownership and deadlines in the database. Verify that locked picks and finalized results cannot be edited by players.
- Restrict avatar uploads and notification subscriptions to their owners. Use a trusted service for result synchronization.
- Render user-supplied names as text and validate image URLs.

## Verify the deployed project

Run [review.sql](review.sql) in the intended Supabase SQL Editor. It reads catalog metadata only. Inspect the result grid before sharing it privately. Policy expressions can reveal internal configuration.

- Check all 13 public tables plus storage.objects. Investigate missing objects, disabled RLS, broad grants, and permissive policies. Read USING and WITH CHECK together, including combined policies for each role.
- Check both roles for recalculate_points. A missing function row means the expected public function was not found. Review the function body, caller checks and search path separately, particularly for SECURITY DEFINER.
- The query does not certify effective access. Review column grants, views, storage bucket settings and Realtime publication separately.
- On staging, verify with an anonymous session, two distinct players and an admin. Confirm that each player can edit their own unlocked pick, cannot change another player's pick, cannot edit after lock and cannot write results. Confirm that the admin can publish results and that recalculation is consistent.

[Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Data API security](https://supabase.com/docs/guides/database/secure-data)
