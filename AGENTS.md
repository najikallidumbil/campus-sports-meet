# College Sports Meet working agreement

The owner authorized a local sports starter, account-creation SQL and core staff workflows. Leave database provisioning, migration execution, deployment and sport-specific rules for later.

Treat the Arts Fest repository as read-only reference material. Never target its deployment, database, storage, Auth tenant or credentials. Use synthetic fixtures for development. Keep sports development, staging and production configuration distinct. Verify project identifiers at deployment and migration time.

Read REQUIREMENTS.md for scope, ARCHITECTURE.md for boundaries and reference findings, DATABASE_SCHEMA.md for invariants and IMPLEMENTATION_PLAN.md for sequencing. Record approved rule changes in these documents before encoding them.

Derive identity from a verified session and current database assignment. Require both server authorization and RLS. Keep privileged credentials server-only. Test direct database access as each real application role. Treat exports, subscriptions and cached responses as data access paths.

Keep changes reviewable. Review schema, policies and grants together. Require a staging rehearsal and restore test before a production schema change. Never place student data or login credentials in fixtures, logs or commits.
