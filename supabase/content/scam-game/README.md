# Scam game content

Source of truth for the Real or Scam levels and The Call signs. The app reads these
from `public.scam_game_content` and falls back to its bundled copy when the table
cannot be read.

## Files

- `levels.json` (key `levels`): level map, pass score and scenarios
- `call_signs.json` (key `call_signs`): The Call signs
- `report_lines.json` (key `report_lines`): where to report a scam

Each file is `{ "key", "version", "payload" }`. Bump `version` when content changes
so the app can tell which copy it holds.

## Updating content

Before the first deploy, edit the JSON file, run
`node supabase/scripts/build-scam-content-seed.mjs` (this rewrites the seed block in
`supabase/migrations/20261219130000_scam_game_content.sql`), then run it with `--check`.

After that migration has been applied anywhere, do not edit it. Put each content change
in a new timestamped migration (or a service-role seed run), because an applied
migration is never run again. Keep the script for generating those migrations.

The script only reads and writes local files. It does not touch any Supabase project.
Applying the migration to a database (local or remote) is a separate, explicit step.

## Not done yet

- No admin screen edits this content. An admin would need a server-side route with the service role.
- The seed is applied to the local database only. The hosted test and production
  projects have not been changed.
