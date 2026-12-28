"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";
import { api } from "../../convex/_generated/api";

/** Syncs the Clerk user into Convex, then shows the page once the row exists. */
export function UserSync({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.current, isAuthenticated ? {} : "skip");
  const syncCurrent = useMutation(api.users.syncCurrent);
  const [error, setError] = useState<string | null>(null);

  const sync = useCallback(
    () =>
      syncCurrent().then(
        () => setError(null),
        (cause: unknown) => setError(errorMessage(cause)),
      ),
    [syncCurrent],
  );

  useEffect(() => {
    if (isAuthenticated) void sync();
  }, [isAuthenticated, sync]);

  if (user) return children;
  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{error}</p>
        <Button onClick={() => void sync()}>Try again</Button>
      </div>
    );
  }
  return <p role="status">Setting up your account…</p>;
}
