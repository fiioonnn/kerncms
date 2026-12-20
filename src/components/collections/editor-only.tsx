"use client";

import { useCan } from "@/components/kern/kern-provider";
import type { Permission } from "@/lib/permissions";

export function EditorOnly({ permission, children }: { permission: Permission; children: React.ReactNode }) {
  return useCan(permission) ? children : null;
}
