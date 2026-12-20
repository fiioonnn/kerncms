"use client";

import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";

const Target = createContext<HTMLDivElement | null>(null);
const Register = createContext<React.RefCallback<HTMLDivElement> | null>(null);

export function TopbarProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <Register.Provider value={setTarget}>
      <Target.Provider value={target}>{children}</Target.Provider>
    </Register.Provider>
  );
}

export function TopbarSlot() {
  const register = useContext(Register);
  return <div ref={register} className="@container/trail min-w-0 flex-1 px-2 empty:hidden lg:pl-0 max-[559px]:order-last max-[559px]:basis-full max-[559px]:pb-3" />;
}

export function TopbarTitle({ children }: { children: React.ReactNode }) {
  const target = useContext(Target);
  return target ? createPortal(children, target) : <div className="sr-only">{children}</div>;
}
