"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { api } from "../../convex/_generated/api";

const links = [
  { href: "/app/tools", label: "Tools" },
  { href: "/app/my-listings", label: "My listings" },
  { href: "/app/my-requests", label: "My requests" },
  { href: "/app/incoming", label: "Incoming" },
];

export function AppNav() {
  const pathname = usePathname();
  // Only decides whether to show the link. Convex checks the role itself.
  const isAdmin = useQuery(api.users.current)?.role === "admin";
  const shown = isAdmin
    ? [...links, { href: "/app/admin", label: "Admin" }]
    : links;
  return (
    <nav aria-label="Main" className="flex gap-3 overflow-x-auto text-sm sm:gap-5 sm:text-base">
      {shown.map(({ href, label }) => {
        const isCurrent = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className={cn(
              "border-b-3 border-transparent py-2 whitespace-nowrap text-muted-foreground hover:text-foreground",
              isCurrent && "border-marker font-medium text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
