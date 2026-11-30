import { DEFAULT_PERMISSION_GROUP_ID } from "../municipalityDefaults.js";
import { ATTENDANCE_PERMISSIONS, ATTENDANCE_PERMISSION_FIELD } from "../../../shared/whatsapp-attendance-contract.js";

// The default full access group of each municipality gains every service desk permission once. A group that already has the
// list, even an empty one its manager chose, keeps it as it is.
export async function grantDefaultGroupAttendancePermissions(pool) {
  await pool.query(
    `UPDATE config c
        SET value = (
              SELECT jsonb_agg(CASE WHEN g->>'id' = $1 AND NOT (g ? $2) THEN g || jsonb_build_object($2::text, $3::jsonb) ELSE g END ORDER BY position)
                FROM jsonb_array_elements(c.value) WITH ORDINALITY AS item(g, position)
            ),
            updated_at = NOW()
      WHERE c.key = 'permission_groups' AND jsonb_typeof(c.value) = 'array'
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(c.value) AS item(g) WHERE g->>'id' = $1 AND NOT (g ? $2))`,
    [DEFAULT_PERMISSION_GROUP_ID, ATTENDANCE_PERMISSION_FIELD, JSON.stringify(ATTENDANCE_PERMISSIONS)],
  );
}
