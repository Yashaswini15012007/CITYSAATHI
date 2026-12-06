import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { MobileBottomNavigation } from "@/components/MobileBottomNavigation";
import { Sidebar } from "@/components/Sidebar";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-navy-800">
      <AppHeader />

      <div className="flex flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>

      <footer className="hidden border-t border-slate-200 bg-white lg:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4 text-xs text-slate-500">
          <p className="font-medium text-navy-700">
            CitySaathi &mdash; Your city may be new, but travelling shouldn&apos;t be difficult.
          </p>
          <p>Chennai Student Edition &middot; Real-Time Transit, Fares &amp; Safety</p>
        </div>
      </footer>

      <MobileBottomNavigation />
    </div>
  );
}
