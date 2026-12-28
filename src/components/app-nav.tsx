"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/app/tools", label: "Tools" },
  { href: "/app/my-listings", label: "My listings" },
  { href: "/app/my-requests", label: "My requests" },
  { href: "/app/incoming", label: "Incoming" },
];

export function AppNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-5 overflow-x-auto text-sm">
      {links.map(({ href, label }) => {
        const isCurrent = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className={cn(
              "py-2 whitespace-nowrap text-muted-foreground hover:text-foreground",
              isCurrent && "font-medium text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
