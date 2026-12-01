"use client"

import Link from "next/link"
import NextImage from "next/image"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/auth/provider"
import { useQuery } from "convex/react"
import { api } from "@convex/_generated/api"
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Download,
  FolderTree,
  Percent,
  FileText,
  Image as ImageIcon,
  Mail,
  BarChart3,
  Wallet,
  FileBarChart,
  Shield,
  Settings,
  Bell,
  LifeBuoy,
  X,
  ChevronRight,
  BookOpen,
  UserCircle,
  MessageSquare,
  ClipboardList,
  KeyRound,
  RotateCcw,
  FileUp,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Logo } from "@/components/logo"
import { useAdminSidebar } from "./admin-sidebar-context"
import { hasPermission, type Permission } from "@/lib/permissions"

const ROLE_LABELS: Record<string, string> = {
  superadmin: "Super Admin",
  owner: "Owner",
  admin: "Administrator",
  editor: "Editor",
  viewer: "Viewer",
};

interface NavItem {
  label: string
  href: string
  icon: React.ReactNode
  perm?: Permission
}

interface NavSection {
  title: string
  items: NavItem[]
}

const navSections: NavSection[] = [
  {
    title: "Main",
    items: [
      { label: "Dashboard", href: "/admin", icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: "Products", href: "/admin/products", icon: <Package className="h-4 w-4" /> },
      { label: "Product Import", href: "/admin/products/import", icon: <FileUp className="h-4 w-4" /> },
      { label: "Orders", href: "/admin/orders", icon: <ShoppingCart className="h-4 w-4" /> },
      { label: "Customers", href: "/admin/customers", icon: <Users className="h-4 w-4" /> },
      { label: "Downloads", href: "/admin/downloads", icon: <Download className="h-4 w-4" /> },
      { label: "Licenses", href: "/admin/licenses", icon: <KeyRound className="h-4 w-4" /> },
      { label: "Reviews", href: "/admin/reviews", icon: <MessageSquare className="h-4 w-4" /> },
    ],
  },
  {
    title: "Management",
    items: [
      { label: "Categories", href: "/admin/categories", icon: <FolderTree className="h-4 w-4" /> },
      { label: "Resources", href: "/admin/resources", icon: <BookOpen className="h-4 w-4" /> },
      { label: "Coupons", href: "/admin/coupons", icon: <Percent className="h-4 w-4" /> },
      { label: "Content", href: "/admin/content", icon: <FileText className="h-4 w-4" /> },
      { label: "Media", href: "/admin/media", icon: <ImageIcon className="h-4 w-4" /> },
      { label: "Email Marketing", href: "/admin/email", icon: <Mail className="h-4 w-4" /> },
    ],
  },
  {
    title: "Data",
    items: [
      { label: "Analytics", href: "/admin/analytics", icon: <BarChart3 className="h-4 w-4" /> },
      { label: "Payments", href: "/admin/payments", icon: <Wallet className="h-4 w-4" />, perm: "payments:read" },
      { label: "Refunds", href: "/admin/returns", icon: <RotateCcw className="h-4 w-4" />, perm: "returns:manage" },
      { label: "Reports", href: "/admin/reports", icon: <FileBarChart className="h-4 w-4" />, perm: "reports:read" },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Profile", href: "/admin/profile", icon: <UserCircle className="h-4 w-4" /> },
      { label: "Users", href: "/admin/users", icon: <Shield className="h-4 w-4" />, perm: "users:manage" },
      { label: "Auth & Security", href: "/admin/auth", icon: <KeyRound className="h-4 w-4" />, perm: "auth:manage" },
      { label: "Audit Log", href: "/admin/audit", icon: <ClipboardList className="h-4 w-4" />, perm: "audit:read" },
      { label: "Settings", href: "/admin/settings", icon: <Settings className="h-4 w-4" />, perm: "settings:manage" },
      { label: "Notifications", href: "/admin/notifications", icon: <Bell className="h-4 w-4" />, perm: "notifications:manage" },
      { label: "Support", href: "/admin/support", icon: <LifeBuoy className="h-4 w-4" /> },
    ],
  },
]

export default function AdminSidebar() {
  const pathname = usePathname()
  const { mobileOpen, setMobileOpen } = useAdminSidebar()
  const { user } = useAuth()
  const me = useQuery(api.users.current)

  const canAccess = (item: NavItem) => {
    if (item.perm) return hasPermission(me?.role, item.perm)
    return true
  }

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin"
    return pathname.startsWith(href)
  }

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "skeu-leather fixed top-0 left-0 z-50 h-full w-72 flex flex-col transition-transform duration-300 ease-out",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-black/40 px-4 shadow-[0_1px_0_rgba(255,255,255,0.06)]">
          <Link
            href="/admin"
            className="flex items-center transition-opacity hover:opacity-90"
            onClick={() => setMobileOpen(false)}
          >
            <Logo variant="horizontal-white" width={150} height={36} />
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/10 hover:[&::-webkit-scrollbar-thumb]:bg-white/20">
          <div className="space-y-6">
            {navSections.map((section, sectionIndex) => {
              const visibleItems = section.items.filter(canAccess)
              if (visibleItems.length === 0) return null
              return (
                <div key={section.title}>
                  {sectionIndex > 0 && (
                    <div className="skeu-seam mb-5 h-2" aria-hidden="true" />
                  )}
                  <p className="skeu-deboss mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">
                    {section.title}
                  </p>
                  <ul className="space-y-0.5">
                    {visibleItems.map((item) => {
                    const active = isActive(item.href)

                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-all duration-200",
                            active
                              ? "skeu-pocket text-white"
                              : "text-white/85 hover:bg-white/[0.05] hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                          )}
                        >
                          {active && (
                            <span
                              className="skeu-lamp absolute left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={cn(
                              "shrink-0 transition-colors duration-200",
                              active ? "text-[#DAA520]" : "text-white/50 group-hover:text-white/80"
                            )}
                          >
                            {item.icon}
                          </span>
                          <span className="flex-1 truncate">{item.label}</span>
                          {active && (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/70" />
                          )}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
          </div>
        </nav>

        {/* User mini profile */}
        <div className="shrink-0 border-t border-black/40 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <Link
            href="/admin/profile"
            className="skeu-pocket flex items-center gap-3 rounded-lg p-2.5 transition-colors hover:bg-white/[0.04]"
            onClick={() => setMobileOpen(false)}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-b from-[#f6dc8c] via-[#c4930f] to-[#8b6914] p-[2px] shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
              {user?.avatar ? (
                <NextImage src={user.avatar} alt={user.name ?? "Admin"} width={36} height={36} className="h-full w-full rounded-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center rounded-full bg-[#0B2545] text-xs font-bold text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]">
                  {(user?.name?.[0] ?? "A").toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {user?.name ?? "Admin"}
              </p>
              <p className="truncate text-xs text-white/70">
                {me ? (ROLE_LABELS[me.role] ?? me.role) : "Loading..."}
              </p>
            </div>
          </Link>
        </div>
      </aside>
    </>
  )
}
