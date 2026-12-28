"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  formatRange,
  isOverdue,
  type LoanStatus,
  loanStatusLabels,
} from "@/lib/labels";

export function LoanDetails(props: {
  toolName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  /** Who else is on the loan, shown before the dates. */
  people?: string;
  /** Set on the owner's side, where a new request needs an answer. */
  isOwner?: boolean;
}) {
  const statusLabel =
    props.isOwner && props.status === "requested"
      ? "Waiting for you"
      : loanStatusLabels[props.status];
  const [now] = useState(() => Date.now());
  const isOpen = props.status === "approved" || props.status === "active";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg leading-tight font-semibold">{props.toolName}</h3>
        <Badge variant={isOpen ? "default" : "outline"}>{statusLabel}</Badge>
        {isOverdue(props, now) && <Badge variant="destructive">Overdue</Badge>}
      </div>
      <p className="text-muted-foreground">
        {props.people && `${props.people}, `}
        {formatRange(props.startDate, props.endDate)}
      </p>
    </>
  );
}
