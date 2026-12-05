"use client";

import {
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Settings,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  CUSTOMER_WORKSPACE_NAVIGATION,
  getCustomerNavigationHref,
} from "../../lib/customer-dashboard-data";

const NAVIGATION_ICONS: Record<
  (typeof CUSTOMER_WORKSPACE_NAVIGATION)[number]["href"],
  LucideIcon
> = {
  "#overview": LayoutDashboard,
  "#my-errands": ClipboardList,
  "#wallet": WalletCards,
  "#transactions": CreditCard,
  "#profile": Settings,
};

type CustomerNavigationHref =
  (typeof CUSTOMER_WORKSPACE_NAVIGATION)[number]["href"];

export default function CustomerSectionNavigation() {
  const [activeHref, setActiveHref] =
    useState<CustomerNavigationHref>("#overview");
  const navigationRef = useRef<HTMLElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const pendingNavigationRef = useRef<CustomerNavigationHref | null>(null);

  useEffect(() => {
    const initialHref = getCustomerNavigationHref(window.location.hash);
    const sections = CUSTOMER_WORKSPACE_NAVIGATION.flatMap(({ href }) => {
      const element = document.getElementById(href.slice(1));
      return element ? [{ href, element }] : [];
    });

    const syncActiveSection = (syncUrl = false) => {
      const focusLine = Math.min(220, Math.max(120, window.innerHeight * 0.25));
      const atPageEnd =
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 2;
      const selectedSection = sections.find(
        ({ href }) =>
          href === getCustomerNavigationHref(window.location.hash),
      );
      const selectedBounds =
        selectedSection?.element.getBoundingClientRect();
      const selectedAtFocusLine =
        selectedSection &&
        selectedBounds &&
        selectedBounds.top <= focusLine &&
        selectedBounds.bottom > focusLine;
      const pendingHref = pendingNavigationRef.current;
      const pendingSection = sections.find(({ href }) => href === pendingHref);
      const pendingBounds = pendingSection?.element.getBoundingClientRect();
      const pendingReachedFocusLine =
        pendingBounds &&
        pendingBounds.top <= focusLine &&
        pendingBounds.bottom > focusLine;
      const pendingReachedPageEnd =
        atPageEnd && pendingHref === sections.at(-1)?.href;
      if (pendingHref && !pendingReachedFocusLine && !pendingReachedPageEnd) {
        setActiveHref(pendingHref);
        return;
      }
      pendingNavigationRef.current = null;
      const current = atPageEnd
        ? sections.at(-1)
        : selectedAtFocusLine
          ? selectedSection
          : sections
            .map((section) => ({
              ...section,
              top: section.element.getBoundingClientRect().top,
            }))
            .filter(({ top }) => top <= focusLine)
            .sort((left, right) => left.top - right.top)
            .at(-1);
      if (!current) return;

      setActiveHref(current.href);

      if (
        syncUrl &&
        (!window.location.hash ||
          getCustomerNavigationHref(window.location.hash)) &&
        window.location.hash !== current.href
      ) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}${current.href}`,
        );
      }
    };

    const initialFrame = window.requestAnimationFrame(() => {
      if (initialHref) {
        document
          .getElementById(initialHref.slice(1))
          ?.scrollIntoView({ block: "start" });
      }
      syncActiveSection(false);
    });
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        syncActiveSection();
      });
    };
    const onScrollEnd = (event: Event) => {
      if (event.target === document) syncActiveSection(true);
    };
    const onHashChange = () => {
      const href = getCustomerNavigationHref(window.location.hash);
      if (!href) return;
      setActiveHref(href);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("resize", onScroll);
    window.addEventListener("hashchange", onHashChange);

    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("hashchange", onHashChange);
      window.cancelAnimationFrame(initialFrame);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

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
      aria-label="Customer workspace sections"
      className="customer-section-navigation sticky top-0 z-30 -mx-4 mt-6 touch-pan-x overflow-x-auto overscroll-x-contain border-y border-white/10 bg-[#080d0a]/95 px-4 backdrop-blur-xl [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:-mx-6 sm:px-6"
    >
      <ul className="mx-auto flex min-h-14 w-max min-w-full max-w-7xl items-center gap-1">
        {CUSTOMER_WORKSPACE_NAVIGATION.map(({ label, href }) => {
          const Icon = NAVIGATION_ICONS[href];
          const isActive = href === activeHref;

          return (
            <li key={href} className="shrink-0">
              <a
                ref={(element) => {
                  if (element) linkRefs.current.set(href, element);
                  else linkRefs.current.delete(href);
                }}
                href={href}
                aria-current={isActive ? "location" : undefined}
                onClick={() => {
                  pendingNavigationRef.current = href;
                  setActiveHref(href);
                }}
                className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition sm:px-4 sm:text-sm ${
                  isActive
                    ? "bg-[#19c963]/15 text-[#a5f2bd]"
                    : "text-white/55 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
