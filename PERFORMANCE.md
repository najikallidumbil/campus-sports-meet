# Competition-day performance audit

Local Next.js production builds used three synthetic teams, 210 students, 28 events and 35 ms of simulated upstream latency. HTTP timings are medians of five reads. The burst issued 21 public reads alongside three manager reads.

| Measurement | Before | After |
|---|---:|---:|
| Home response | 71 ms | 29 ms |
| Manager overview response | 361 ms | 125 ms |
| Warm board API response | 78 ms | 15 ms |
| Manager overview upstream calls | 13 | 3 |
| Warm board API upstream calls | 1 | 0 |
| Home HTML bytes | 68,186 | 18,727 |
| Manager overview HTML bytes | 104,307 | 10,356 |
| Home DOM elements | 1,153 | 180 |
| Manager overview DOM elements | 1,806 | 60 |
| Home encoded JavaScript bytes | 140,300 | 139,145 |
| Manager encoded JavaScript bytes | 145,210 | 144,362 |
| 24 simultaneous reads | 391 ms | 206 ms |
| Upstream calls during burst | 60 | 9 |

## Causes and fixes

The manager overview previously fetched rosters, registrations, fixtures and standings together. It now uses a scoped summary. Rosters paginate, pickers render 24 matches initially, and editors fetch data for the selected event. The admin registration list paginates in PostgreSQL. The draw directory returns summaries and retrieves each bracket separately. Navigation uses client-side links across the main modules.

The home page previously rendered every published result. It now renders standings and the three latest results. Group photo lists mount when expanded. Avatars use fixed dimensions, lazy loading, deferred decoding and existing Drive thumbnails. PDF code loads on demand. Private data reads use the current verified assignment. Anonymous publication data uses a 30-second revalidation interval and immediate tag expiration after relevant application mutations.

The roster query plan changed from a bitmap scan plus sort to an index-only scan. A paired local PostgreSQL run on 210 synthetic students measured 5.329 ms before and 0.747 ms after. Four new indexes support team rosters, ordered student pages and registration lookups.

## Browser and database verification

Lighthouse 12.8.2 mobile measured 97 performance and 100 accessibility on the home page, with 2.2 s LCP and zero CLS. The manager overview scored 96 and 100, with 2.1 s LCP and zero CLS. In a separate Chromium profile with 80 ms latency and 200 KB/s downloads, manager LCP improved from 672 to 508 ms while home LCP moved from 756 to 820 ms. Both recorded zero CLS. Home-to-results navigation took 343 ms and retained the browser document. Recorded typing interactions took 16–48 ms. Field INP requires real-user measurements.

The production build, three database suites and direct HTTP tests passed. Browser checks covered 41 route and audience combinations at 320, 360, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 pixels. Checks included horizontal overflow, photo loading, menu operation, refresh and navigation. Tests covered all five staff login destinations, cross-team access, simultaneous registration attempts, result privacy, score corrections, unpublishing, fixture progression and published draw locking.

## Changed areas

- Public routes and components in app/page.tsx, app/public-championship.tsx, app/podium.tsx, app/results.tsx, app/result-card.tsx, app/fixtures, app/[section], app/photo.tsx and app/globals.css.
- Role-specific pages and data access in app/staff, app/draw, app/admin, lib/admin-data.ts, lib/team-state.ts, lib/draw-server.ts and lib/sports.ts.
- Login routing and cache invalidation in app/api/login, app/api/manage and app/api/draw.
- Migration in supabase/migrations/2026112805_portal_performance.sql. Reproducible checks in tests/performance.mjs, tests/query-plans.mjs, tests/results-http.mjs, tests/draws.test.mjs and the existing database and HTTP suites.

## Deployment and limits

Rehearse the migration on restored sports staging after the previous migrations, then deploy the matching build. Verify cache invalidation across the chosen hosting instances. Direct database edits outside the application use timed revalidation. Existing fixtures have no match-time field. The public page therefore links to published brackets without assigning upcoming times. Live hosting latency, external photo delivery, field vitals, long-session memory growth and sustained competition-day capacity remain unverified.

## Championship redesign verification

The redesigned production build was measured with the same synthetic gateway. The following comparison uses the previously optimized build as its baseline.

| Measurement | Previous design | Championship design |
|---|---:|---:|
| Home median response | 29 ms | 29 ms |
| Manager overview median response | 125 ms | 123 ms |
| Warm board API median response | 15 ms | 16 ms |
| Home encoded JavaScript | 139,145 bytes | 139,507 bytes |
| Manager encoded JavaScript | 144,362 bytes | 145,646 bytes |
| Home HTML | 18,727 bytes | 26,096 bytes |
| Manager HTML | 10,356 bytes | 15,660 bytes |
| Home Lighthouse performance | 97 | 94 |
| Manager Lighthouse performance | 96 | 99 |
| Home / manager Lighthouse LCP | 2.2 / 2.1 s | 2.2 / 2.2 s |

Both pages scored 100 for Lighthouse accessibility and zero CLS. The public results transition took 339 ms. The concurrent request burst finished in 178 ms with nine upstream calls. These are local lab measurements. Hosted performance and field INP require traffic from actual devices.
