"use client";

import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/error-message";

/** Runs a server change and reports the outcome in a toast. */
export function useAction() {
  const [pending, setPending] = useState(false);

  async function run(change: () => Promise<unknown>, success: string) {
    setPending(true);
    try {
      await change();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setPending(false);
    }
  }

  return { pending, run };
}
