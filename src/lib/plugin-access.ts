import { can, type Access } from "./permissions";
import type { RoleName } from "./kern-types";

export function canOpenPlugin(ctx: Access & { user: { canManagePlugins?: boolean }; role: RoleName; customRoleId?: string | null }, id: string) {
  if (!ctx.user.canManagePlugins) return false;
  if (id === "test-kit") return !ctx.customRoleId && (ctx.role === "owner" || ctx.role === "admin");
  return can(ctx, "forms.read");
}
