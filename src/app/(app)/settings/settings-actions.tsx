"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SettingsSearch } from "./settings-search";

const ActionTarget = createContext<HTMLDivElement | null>(null);

export function SettingsLayout({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <ActionTarget.Provider value={target}>
      <div className="mb-5 flex items-center gap-2 sm:gap-3">
        <div className="min-w-0 w-80"><SettingsSearch /></div>
        <div ref={setTarget} className="flex shrink-0 items-center gap-2 empty:hidden ml-auto" />
      </div>
      {children}
    </ActionTarget.Provider>
  );
}

export function SettingsActions({ children }: { children: ReactNode }) {
  const target = useContext(ActionTarget);
  return target && createPortal(children, target);
}
