"use client";

import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

/** Placeholder until the tool pages arrive in build step 2. */
export function Welcome() {
  const user = useQuery(api.users.current);
  if (!user) return null;
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">
        Welcome, {user.name}
      </h1>
      <p className="text-muted-foreground">
        You&apos;re signed in as {user.role === "admin" ? "an admin" : "a member"}
        . Tools are coming next.
      </p>
    </div>
  );
}
