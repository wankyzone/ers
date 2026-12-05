"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Settings,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { CUSTOMER_WORKSPACE_NAVIGATION } from "../../lib/customer-dashboard-data";

const NAVIGATION_ICONS: Record<
  (typeof CUSTOMER_WORKSPACE_NAVIGATION)[number]["href"],
  LucideIcon
> = {
  "/customer": LayoutDashboard,
  "/customer/errands": ClipboardList,
  "/customer/wallet": WalletCards,
  "/customer/transactions": CreditCard,
  "/customer/profile": Settings,
};

export default function CustomerSectionNavigation() {
  const pathname = usePathname();
  const navigationRef = useRef<HTMLElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const activeHref =
    CUSTOMER_WORKSPACE_NAVIGATION.find(({ href }) => href === pathname)?.href ??
    "/customer";

  useEffect(() => {
    const navigation = navigationRef.current;
    const link = linkRefs.current.get(activeHref);
    if (!navigation || !link) return;

    const navigationBounds = navigation.getBoundingClientRect();
    const linkBounds = link.getBoundingClientRect();
    const leftInset = linkBounds.left - navigationBounds.left;
    const rightInset = linkBounds.right - navigationBounds.right;

    if (leftInset < 8) {
      navigation.scrollBy({ left: leftInset - 8, behavior: "smooth" });
    } else if (rightInset > -8) {
      navigation.scrollBy({ left: rightInset + 8, behavior: "smooth" });
    }
  }, [activeHref]);

  return (
    <nav
      ref={navigationRef}
      aria-label="Customer workspace"
      className="customer-section-navigation sticky top-0 z-30 mx-auto mt-6 w-full max-w-7xl touch-pan-x overflow-x-auto overscroll-x-contain border-y border-white/10 bg-[#080d0a]/95 px-4 backdrop-blur-xl [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:px-6"
    >
      <ul className="mx-auto flex min-h-14 w-max min-w-full max-w-7xl items-center gap-1">
        {CUSTOMER_WORKSPACE_NAVIGATION.map(({ label, href }) => {
          const Icon = NAVIGATION_ICONS[href];
          const isActive = href === activeHref;

          return (
            <li key={href} className="shrink-0">
              <Link
                ref={(element) => {
                  if (element) linkRefs.current.set(href, element);
                  else linkRefs.current.delete(href);
                }}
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
