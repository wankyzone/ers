"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CircleDollarSign,
  ClipboardList,
  LayoutDashboard,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from "lucide-react";

const RUNNER_NAVIGATION: Array<{
  label: string;
  href: string;
  icon: LucideIcon;
}> = [
  { label: "Overview", href: "/runner", icon: LayoutDashboard },
  { label: "Available errands", href: "/runner/errands", icon: ClipboardList },
  { label: "Active errands", href: "/runner/active", icon: ClipboardList },
  { label: "Earnings", href: "/runner/earnings", icon: CircleDollarSign },
  { label: "Verification", href: "/runner/verification", icon: ShieldCheck },
  { label: "Profile", href: "/runner/profile", icon: UserRound },
];

export default function RunnerSectionNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Runner workspace"
      className="mx-auto mt-6 w-full max-w-7xl overflow-x-auto overscroll-x-contain border-y border-white/10 bg-[#080d0a]/95 px-4 backdrop-blur-xl sm:px-6"
    >
      <ul className="flex min-h-14 w-max min-w-full items-center gap-1">
        {RUNNER_NAVIGATION.map(({ label, href, icon: Icon }) => {
          const isActive = pathname === href;
          return (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition sm:px-4 sm:text-sm ${
                  isActive
                    ? "bg-[#19c963]/15 text-[#a5f2bd]"
                    : "text-white/55 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
