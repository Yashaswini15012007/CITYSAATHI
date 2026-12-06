import { LogOut } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { APP_NAV_ITEMS, type NavItem } from "@/utils/navigation";

function SidebarSection({
  title,
  items,
}: {
  title: string;
  items: NavItem[];
}) {
  return (
    <div className="space-y-1">
      <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {title}
      </p>
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-xl border-l-4 px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? "border-saffron-500 bg-accent-50 font-semibold text-navy-900"
                : "border-transparent text-navy-800 hover:bg-slate-50 hover:text-navy-900"
            }`
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </div>
  );
}

export function Sidebar() {
  const { profile, user, isAuthenticated, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const coreItems = APP_NAV_ITEMS.filter((item) => item.section === "core");
  const safetyItems = APP_NAV_ITEMS.filter((item) => item.section === "safety");
  const accountItems = APP_NAV_ITEMS.filter((item) => item.section === "account");

  const handleLogout = async () => {
    await logout();
    showToast({
      tone: "info",
      title: "Signed out",
      message: "You have been logged out safely.",
    });
    navigate("/login", { replace: true });
  };

  return (
    <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-4 lg:flex">
      <div className="space-y-6">
        <SidebarSection title="Travel Modules" items={coreItems} />
        <SidebarSection title="Safety & Insights" items={safetyItems} />
        <SidebarSection title="Student Space" items={accountItems} />
      </div>

      {isAuthenticated && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div>
            <p className="truncate font-semibold text-navy-900">
              {profile?.full_name || "Student"}
            </p>
            <p className="truncate text-slate-500">
              {profile?.college || user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      )}
    </aside>
  );
}
