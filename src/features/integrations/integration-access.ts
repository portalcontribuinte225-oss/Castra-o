import { hasWorkspaceConfig } from "../../../shared/config-permission-contract.js";
import type { AnyRecord } from "../../types";

// Whether the user may work on an integration tab. When the municipality gave them a permission group, the group decides; with no group,
// only who manages the municipality (and the global administration) does, which `roleAllowed` tells.
export function canUseIntegration(canUsePermissions: boolean, group: AnyRecord | undefined, item: string, roleAllowed: boolean): boolean {
  return canUsePermissions ? hasWorkspaceConfig(group, item) : roleAllowed;
}
