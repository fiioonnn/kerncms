import { can, mayPublish, type Access, type Permission } from "../../lib/permissions";
import type { RoleName } from "../../lib/kern-types";

// Only expose relevant tools to the model. Compound tools are checked
// again for the exact operation by the same server actions as the UI.
const required: Record<string, Permission[]> = {
  validate_config: ["settings.schema"],
  get_settings: ["settings.general", "settings.approval", "settings.analytics", "settings.redirects", "forms.settings", "storage.settings"],
  get_team: ["team.read"],
  get_analytics: ["analytics.read"],
  list_form_submissions: ["forms.read"],
  create_page: ["pages.create"],
  duplicate_page: ["pages.create"],
  save_page_blocks: ["pages.edit"],
  update_page_settings: ["pages.settings"],
  set_seo_keyword: ["pages.settings"],
  delete_page: ["pages.delete"],
  discard_page_changes: ["draft.discard"],
  save_entry: ["entries.create", "entries.edit"],
  duplicate_entry: ["entries.create"],
  delete_entry: ["entries.delete"],
  save_global: ["globals.edit"],
  save_redirects: ["settings.redirects"],
  update_media: ["media.edit"],
  delete_media: ["media.delete"],
  media_folders: ["media.folders"],
  update_form_submissions: ["forms.update"],
  delete_form_submissions: ["forms.delete"],
  resend_form_mail: ["forms.resend"],
  update_form_settings: ["forms.settings"],
  update_site_settings: ["settings.general", "settings.approval", "settings.analytics"],
  request_approval: ["approval.request"],
  review_approval: ["approval.review"],
  restore_version: ["history.restore"],
  discard_unsaved: ["draft.discard"],
  discard_all_changes: ["draft.clear"],
  restart_preview: ["preview.restart"],
  trash: ["trash.restore", "trash.delete"],
  team: ["team.invite", "team.assign", "team.remove"],
};

// Called after the central assistant access check. Unknown tools stay disabled.
export function mayUseTool(ctx: Access & { role: RoleName; site: { requireApproval: boolean } }, name: string) {
  if (["write_file", "edit_file", "delete_file"].includes(name)) return ctx.role === "owner" || ctx.role === "admin";
  if (name === "search") return can(ctx, "settings.schema") && can(ctx, "settings.repository");
  if (name === "publish") return mayPublish(ctx, ctx.site.requireApproval);
  if (["list_files", "read_file", "check_preview", "site_overview", "get_history", "seo_check", "list_media", "list_approvals", "list_trash"].includes(name))
    return true;
  return Object.hasOwn(required, name) && required[name].some((key) => can(ctx, key));
}
