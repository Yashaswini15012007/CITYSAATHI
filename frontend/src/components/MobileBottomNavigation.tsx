import { MoreHorizontal } from "lucide-react";
import { NavLink } from "react-router-dom";
import { MOBILE_PRIMARY_TABS } from "@/utils/navigation";

export function MobileBottomNavigation() {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_PRIMARY_TABS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex min-h-[56px] flex-col items-center justify-center gap-1 border-t-2 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? "border-saffron-500 bg-accent-50/50 font-semibold text-accent-600"
                  : "border-transparent text-slate-500 hover:text-navy-900"
              }`
            }
          >
            <Icon className="h-5 w-5" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
        <NavLink
          to="/fare-checker"
          className={({ isActive }) =>
            `flex min-h-[56px] flex-col items-center justify-center gap-1 border-t-2 px-1 py-1.5 text-[11px] font-medium transition-colors ${
              isActive
                ? "border-saffron-500 bg-accent-50/50 font-semibold text-accent-600"
                : "border-transparent text-slate-500 hover:text-navy-900"
            }`
          }
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="truncate">Fares</span>
        </NavLink>
      </div>
    </nav>
  );
}
