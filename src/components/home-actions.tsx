"use client";

import { SignInButton } from "@clerk/nextjs";
import { useConvexAuth } from "convex/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function HomeActions() {
  const { isLoading, isAuthenticated } = useConvexAuth();

  if (isAuthenticated) {
    return (
      <Button asChild size="lg" variant="secondary">
        <Link href="/app">Open LendLoop</Link>
      </Button>
    );
  }
  return (
    <SignInButton mode="modal" forceRedirectUrl="/app">
      <Button size="lg" variant="secondary" disabled={isLoading}>
        Sign in
      </Button>
    </SignInButton>
  );
}
