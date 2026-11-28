# Campus Sports Meet starter

Requires Node 22.9 or newer. Install dependencies with `npm ci`, start Next.js with `npm run dev` and open the local URL printed in the terminal. With both Supabase settings absent, the scoreboard previews three unranked teams. Staff sign-in and edits require the separate sports project.

## Connect the sports database when ready

1. In a **new empty sports-only Supabase project**, enable email/password Auth, disable public signup and verify the project reference in the dashboard. The SQL assumes standard Supabase Auth tables, PostgreSQL 15+ and pgcrypto installed in extensions.
2. Review and run `supabase/schema.sql` once. It creates the three teams, private staff and roster records, individual and team entries, RLS and public score projections.
3. In a private SQL Editor session paste `supabase/accounts.sql`. Replace the admin-password placeholder **in the assignment only** with the password you specified for sportsadmin@sports.com. Run the whole transaction once. Save the generated passwords for team1@sports.com, team2@sports.com and team3@sports.com securely from the SELECT result. If your editor displays only the last statement's result, use a SQL client that displays all result sets. Never commit a filled-in script. Rotate the shared initial admin password before public deployment.
4. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the root `.env.local`. For a new checkout, copy `.env.example` to `.env.local` first. Next.js loads these server-side variables automatically. Restart the dev server after edits. Use the sports project's publishable or legacy anonymous key. Private queries forward the signed-in user's access token.
5. Sign in as admin, rename teams and add individual or team events. Leaders can add students and register or withdraw their own entries. Team renames preserve login emails, students and registrations. Sign in again after the access token expires.

## Competition upgrade

For an existing sports database, apply the outstanding numbered migrations in supabase/migrations in order, then run supabase/seeds/competition.sql. Rehearse on a restored sports staging copy, verify the project reference and confirm the restore procedure before production. The baseline schema and accounts scripts are for initial provisioning. Apply the upgrade before serving the updated app.

The migration carries individual registrations into entry_members, preserves previous official awards and accepts existing group entries without inventing members. Uncatalogued legacy individual events start in A and team events in C. Review these assignments before publication. The seed reuses matching event names and records a stable catalog key so reruns preserve administrator edits.

The staff workspace shares one event catalog across all three teams. Category A starts at two participants per team and B at three. Each team may enter one group per C event. Managers can save incomplete groups privately. Global closure overrides each event switch. The overall per-student cap is optional. The per-team limit counts students, and group size is the exact number required for each new or edited lineup. Tighter limits govern subsequent registrations. Existing entries keep their IDs. Event deletion is restricted when entries exist.

Admins preview and save placements privately. Publishing replaces one event's official awards in a transaction. Editing a draft leaves current public points intact. Changed scoring rules take effect on the next publication. Existing official awards without recorded placements retain their points and have no medal count. Public views project only standings, event details and the names and photo URLs of winning entrants. Public photos require an admin-approved student ID in public.public_photo_permissions. Staff continue to see existing roster photos. Before upgrading, review duplicate legacy team groups, since the new unique constraint will abort the migration if they exist. Photo rendering uses existing HTTPS photo_url, profile_photo_url or image_link fields; logos use logo_url. Private storage objects require an authorized image delivery URL.

Run npm test for the isolated PostgreSQL workflow, npm run typecheck for TypeScript and npm run build for the production build.

## Result publication

The third numbered migration adds private editorial state and an append-only application audit history. Apply migrations in order before using the result desk. Existing official awards keep their points. Publication dates and publishers for historical records remain unknown until a new publication. A draft correction preserves the current official snapshot. Bulk publication validates every selected result version and commits the whole selection together. Batch-ready drafts have all three podium places filled. Individual publication also supports shorter podiums.

The public board API and manager results section read one database snapshot via official_board. Public photo permissions apply to both result cards and the admin's public-format preview. Visible result pages refresh every 30 seconds and on return to the tab.

## Registration controls

The fourth migration retains the existing global and event switches. Category switches start open and all optional windows start unset. Manage them under **Staff dashboard → Registration control**. Dates are entered and displayed in Asia/Kolkata. Global reopen restores only the global switch. A closed category, closed event or expired time window continues to block manager changes. To extend an expired window, edit its closing time or clear it. Existing entries remain visible. The database evaluates the clock on every mutation, so deadline enforcement requires no scheduled job.

Closing, reopening and schedule changes are recorded with actor and old/new settings. An administrator editing a closed lineup must confirm an audited override. Official winning entries are protected even during an override. Apply this migration in sequence in sports staging before serving the updated dashboard.

## Draws and fixtures

The fifth migration adds the private sports_draw schema and fixture RPCs. Apply outstanding sports migrations in order on an isolated staging copy before production. Existing users keep their staff assignment. Draw operators use a separate assignment and cannot call the staff management RPC. Public fixtures and the scoreboard read published data only. When the configured database still has the baseline schema, standings use the original public projections and staff retain scoped roster and registration reads.

Configure DRAW_LOGIN_USERNAME with the requested login alias and DRAW_AUTH_EMAIL with a unique, valid internal Auth email in the app's server environment. In a private operator shell configure the same settings, SUPABASE_URL, SPORTS_PROJECT_REF, the sports SUPABASE_SERVICE_ROLE_KEY, and a project-matched PostgreSQL connection with PGHOST, PGUSER, PGDATABASE, PGPASSWORD, PGSSLROOTCERT and PGSSLMODE=verify-full. Provide DRAW_BOOTSTRAP_PASSWORD through a secret store or hidden prompt. Run node scripts/provision-draw-admin.mjs with psql on PATH. Supabase Auth hashes the password; the database only links the verified user UUID. Never place provisioning secrets in frontend settings or committed files. If Auth creation succeeds and database assignment is interrupted, rerun with DRAW_RECOVERY_USER_ID set to the verified UUID. Clear provisioning secrets after use. The first login must change the password and sign in again. Use the same login alias afterwards.

Super Admin opens Draw management from the staff dashboard to configure draw events, authorize a revision, approve its exact replacement, or publish a match winner. Draw Admin signs in through the existing staff login. Generation requires closed registration and at least two eligible entries. Draft generation uses the database clock, existing meet lock and cryptographically shuffled UUID keys. Opening-round pairing prefers different teams while preserving unique entries. Fixture versions snapshot the entrants and lineup membership. Registration changes invalidate old previews. The public fixture remains visible during revision. Match advancement records an explicitly published match outcome, independently of official podiums and awards. Individual match times are not configured by the current scheduling schema.

Event-specific print sheets and PDF downloads are available on published brackets. Public student photos are checked against current photo permissions at read time.

## Super Admin portal

Staff sign-in routes the Super Admin to `/admin`. Each sidebar item has a direct URL. Students use server-side search and pages of 20. The accounts page lists current staff and draw assignments. Account provisioning continues through the existing private workflow.

Apply `2026112804_admin_portal.sql` after the earlier sports migrations. It adds role-checked reporting functions and shares the placement calculation between publication and private projections. Official totals retain the points recorded when each result was published. Draft-only totals show the full value of pending podiums. For a correction, the comparison reports the difference between the proposed and published awards. The projected total removes those prior awards before including the draft. Private leaderboard CSVs require a current Super Admin session.
