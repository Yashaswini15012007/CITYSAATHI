import { useState, type ReactNode } from "react";
import { AppContext } from "@/contexts/contextInstances";
import { env } from "@/utils/env";

export function AppProvider({ children }: { children: ReactNode }) {
  const [activeCity, setActiveCity] = useState<string>(env.defaultCity);

  return (
    <AppContext.Provider value={{ activeCity, setActiveCity }}>
      {children}
    </AppContext.Provider>
  );
}
