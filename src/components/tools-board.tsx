"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { CategorySelect } from "@/components/category-select";
import {
  List,
  ListEmpty,
  ListLoading,
  ListRow,
  PageHeader,
} from "@/components/list-state";
import { RequestDialog } from "@/components/request-dialog";
import { ToolSummary } from "@/components/tool-summary";
import type { ToolCategory } from "@/lib/labels";
import { api } from "../../convex/_generated/api";

export function ToolsBoard() {
  const [category, setCategory] = useState<ToolCategory | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});

  return (
    <>
      <PageHeader title="Tools">
        <CategorySelect
          aria-label="Filter by category"
          allLabel="All categories"
          value={category}
          onChange={(event) =>
            setCategory(event.target.value as ToolCategory | "")
          }
        />
      </PageHeader>
      {tools === undefined ? (
        <ListLoading />
      ) : tools.length === 0 ? (
        <ListEmpty
          title={category ? "Nothing in this category" : "No tools yet"}
          description={
            category
              ? "Try another category."
              : "Be the first: add a tool from My listings."
          }
        />
      ) : (
        <List>
          {tools.map((tool) => (
            <ListRow
              key={tool._id}
              actions={
                tool.isMine ? (
                  <span className="text-sm text-muted-foreground">
                    Your tool
                  </span>
                ) : (
                  <RequestDialog toolId={tool._id} name={tool.name} />
                )
              }
            >
              <ToolSummary {...tool} detail={`Condition: ${tool.condition}`}>
                {tool.description && <p>{tool.description}</p>}
              </ToolSummary>
            </ListRow>
          ))}
        </List>
      )}
    </>
  );
}
