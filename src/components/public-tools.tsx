"use client";

import { useQuery } from "convex/react";
import { ListEmpty, ListLoading } from "@/components/list-state";
import { categoryLabels } from "@/lib/labels";
import { api } from "../../convex/_generated/api";

export function PublicTools() {
  const tools = useQuery(api.tools.listPublic);
  if (tools === undefined) return <ListLoading />;
  if (tools.length === 0) {
    return (
      <ListEmpty
        title="Nothing available right now"
        description="Sign in to list the first tool."
      />
    );
  }
  return (
    <ul className="divide-y rounded-lg border">
      {tools.map((tool, index) => (
        // The public query leaves out ids on purpose.
        <li key={index} className="flex justify-between gap-4 p-4">
          <span className="min-w-0 break-words font-medium">{tool.name}</span>
          <span className="shrink-0 text-muted-foreground">
            {categoryLabels[tool.category]}
          </span>
        </li>
      ))}
    </ul>
  );
}
