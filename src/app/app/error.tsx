"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/error-message";

export default function AppError(props: { error: unknown; retry: () => void }) {
  const { error, retry } = props;
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-bold tracking-tight">
        This page didn&apos;t load
      </h1>
      <p>{errorMessage(error)}</p>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
