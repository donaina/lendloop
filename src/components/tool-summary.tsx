import { BadgeCheck } from "lucide-react";
import type { ReactNode } from "react";
import { ToolShape } from "@/components/tool-shape";
import { Badge } from "@/components/ui/badge";
import {
  categoryLabels,
  type ToolCategory,
  type ToolStatus,
  toolStatusLabels,
} from "@/lib/labels";

/** How a tool looks in every list: its shape, name, badges and details. */
export function ToolSummary(props: {
  name: string;
  category: ToolCategory;
  status: ToolStatus;
  ownerTrusted?: boolean;
  /** Follows the category on the same line. */
  detail: string;
  children?: ReactNode;
}) {
  const isOut = props.status === "on_loan";
  return (
    <div className="flex gap-4">
      <span className="pegboard grid size-14 shrink-0 place-items-center rounded-md text-marker">
        <ToolShape category={props.category} isOut={isOut} className="size-9" />
      </span>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg leading-tight font-semibold">{props.name}</h3>
          <Badge variant={isOut ? "outline" : "default"}>
            {toolStatusLabels[props.status]}
          </Badge>
          {props.ownerTrusted && (
            <Badge variant="secondary">
              <BadgeCheck aria-hidden="true" />
              Trusted Lender
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground">
          {categoryLabels[props.category]}. {props.detail}
        </p>
        {props.children}
      </div>
    </div>
  );
}
