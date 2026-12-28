"use client";

import { useQuery } from "convex/react";
import { ToolShape } from "@/components/tool-shape";
import { categories, categoryLabels } from "@/lib/labels";
import { api } from "../../convex/_generated/api";

/** The shadow board. With nothing to show, only the outlines are left. */
export function PublicTools() {
  const tools = useQuery(api.tools.listPublic);

  if (!tools?.length) {
    return (
      <div className="space-y-8">
        <p role="status" className="text-lg">
          {tools === undefined
            ? "Fetching the tools…"
            : "Every tool is out right now. Sign in to add one."}
        </p>
        <div className="flex flex-wrap gap-8 text-white/60">
          {categories.map((category) => (
            <ToolShape
              key={category}
              category={category}
              isOut
              className="size-20"
            />
          ))}
        </div>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
      {tools.map((tool, index) => (
        // The public query leaves out ids on purpose.
        <li key={index} className="min-w-0 break-words">
          <ToolShape
            category={tool.category}
            className="mb-4 size-20 text-marker sm:size-24"
          />
          <p className="text-lg leading-tight font-semibold">{tool.name}</p>
          <p className="text-white/85">{categoryLabels[tool.category]}</p>
        </li>
      ))}
    </ul>
  );
}
