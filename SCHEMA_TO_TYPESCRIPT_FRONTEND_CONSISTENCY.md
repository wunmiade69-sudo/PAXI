# PAXI Schema-to-TypeScript-to-Frontend Consistency Record

**Live project:** `adgfjjrcsutmezzlovad`  
**Verification date:** 22 August 2026

## Contract chain

The application now uses the following contract chain for browser-side database access:

| Layer | Source of truth | Verification outcome |
|---|---|---|
| PostgreSQL schema | Live Paxi season 0 Supabase database and timestamped migrations | Live column inventory was retrieved for frontend-referenced tables. |
| Type definitions | `client/src/lib/supabase/database.types.ts` | Generated from the live project and committed as a versioned source artifact. |
| Browser client | `client/src/lib/supabase/supabaseClient.ts` | Instantiated with the generated `Database` type rather than an untyped client. |
| Services and components | `client/src/features/**` | `pnpm run check` passed after type binding. |

## Result

The current TypeScript build detects table, column, and RPC contract mismatches for calls performed through the typed Supabase client. This closes the previous gap where browser calls could compile while silently drifting from the live schema.

> Generated types do not prove a business transaction succeeds. They prove that compile-time table, field, relationship, and RPC shapes agree with the live database snapshot used for generation.

## Verification performed

| Check | Status | Evidence |
|---|---|---|
| Frontend table references exist in live schema | **PASS** | Live schema inventory was queried for the tables extracted from the browser source. |
| Generated type file available | **PASS** | `client/src/lib/supabase/database.types.ts` is present. |
| Typed client compiles | **PASS** | `pnpm run check` passed. |
| Production bundle compiles | **PASS** | `pnpm run build` passed. |
| Runtime business behavior | **PARTIAL** | Requires the authenticated action matrix in `E2E_TEST_MATRIX.md`. |

## Operating rule

After applying any new migration that changes a table, view, enum, function, or RPC used by the browser, regenerate `database.types.ts`, run `pnpm run check`, and test the affected user action before deployment. Do not edit generated database types manually to silence a mismatch; correct either the migration or the application contract.
