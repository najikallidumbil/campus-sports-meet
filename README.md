# Campus Sports Meet starter

Requires Node 22.9 or newer. Install dependencies with `npm ci`, start Next.js with `npm run dev` and open the local URL printed in the terminal. With both Supabase settings absent, the scoreboard previews three unranked teams. Staff sign-in and edits require the separate sports project.
 ESTFF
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

The Draw Admin signs in at `/staff` with `admin@dot` and is redirected to `/draw`. The default server-side identity is `draw-admin@wafy-sports.invalid`. Existing installations using a different internal email must keep their `DRAW_AUTH_EMAIL` setting. The login alias is independent of the internal address. Only the private operator assignment grants fixture privileges.

**Provision from the Supabase dashboard**

1. Open the intended sports project. In SQL Editor run `select to_regclass('sports_draw.operators'), to_regprocedure('public.draw_identity()');`. Both values must be present. If missing, apply outstanding sports migrations in order using the staging and restore procedure above.
2. Open [the Draw Admin bootstrap SQL](supabase/assign-draw-operator.sql) in the same project's SQL Editor. Set the empty `initial_password` value in your private copy for a new account. For a custom internal email, use that address in both the SQL and the app environment.
3. Run the full block. It creates a confirmed email/password Auth user, its email identity and the draw assignment atomically. It reuses an existing confirmed user and preserves password and rotation state. An existing unconfirmed identity requires ownership verification and confirmation before receiving privileges.
4. Start the updated app and sign in at `/staff` with the requested alias. The first login opens password activation. Choose a unique password of at least 12 characters and sign in again. If an immediate sign-in asks for another login, sign out and retry with the new password. On **Generate draw**, choose a closed event with at least two eligible registrations.

**Provision from an operator shell**

Alternatively, configure `SUPABASE_URL`, `SPORTS_PROJECT_REF`, the matching `SUPABASE_SERVICE_ROLE_KEY`, `PGHOST`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `PGSSLROOTCERT` and `PGSSLMODE=verify-full` privately. Supply `DRAW_BOOTSTRAP_PASSWORD` from a secret store or hidden prompt. With psql on PATH run `node scripts/provision-draw-admin.mjs`. The provisioner checks existing Auth users before creation, verifies its project and alias metadata, and assigns the UUID to the draw-only role. An identity created using the dashboard should use the dashboard assignment procedure. Clear temporary secrets after setup.

Super Admin opens Draw management from the staff dashboard to configure draw events, authorize a revision, approve its exact replacement, or publish a match winner. Draw Admin signs in through the existing staff login. Generation requires closed registration and at least two eligible entries. Draft generation uses the database clock, existing meet lock and cryptographically shuffled UUID keys. Opening-round pairing prefers different teams while preserving unique entries. Fixture versions snapshot the entrants and lineup membership. Registration changes invalidate old previews. The public fixture remains visible during revision. Match advancement records an explicitly published match outcome, independently of official podiums and awards. Individual match times are not configured by the current scheduling schema.

Event-specific print sheets and PDF downloads are available on published brackets. Public student photos are checked against current photo permissions at read time.

## Super Admin portal

Staff sign-in routes the Super Admin to `/admin`. Each sidebar item has a direct URL. Students use server-side search and pages of 20. The accounts page lists current staff and draw assignments. Account provisioning continues through the existing private workflow.

Apply `2026112804_admin_portal.sql` after the earlier sports migrations. It adds role-checked reporting functions and shares the placement calculation between publication and private projections. Official totals retain the points recorded when each result was published. Draft-only totals show the full value of pending podiums. For a correction, the comparison reports the difference between the proposed and published awards. The projected total removes those prior awards before including the draft. Private leaderboard CSVs require a current Super Admin session.
