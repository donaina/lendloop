"use client";

import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { activityLabels, formatAgo } from "@/lib/labels";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

const MINUTE = 60_000;

/** The latest thing automation did for a loan: "Reminder sent 2 days ago". */
export function LoanActivity({ loanId }: { loanId: Id<"loans"> }) {
  const latest = useQuery(api.loans.activity, { loanId })?.[0];
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);

  if (!latest) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {activityLabels[latest.kind]}{" "}
      <time dateTime={new Date(latest.createdAt).toISOString()}>
        {formatAgo(latest.createdAt, now)}
      </time>
    </p>
  );
}
