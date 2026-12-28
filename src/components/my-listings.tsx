"use client";

import { useMutation, useQuery } from "convex/react";
import { ConfirmButton } from "@/components/confirm-button";
import {
  List,
  ListEmpty,
  ListLoading,
  ListRow,
  PageHeader,
} from "@/components/list-state";
import { ToolDialog } from "@/components/tool-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { categoryLabels, toolStatusLabels } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";

export function MyListings() {
  const tools = useQuery(api.tools.listMine);
  const remove = useMutation(api.tools.remove);
  const { pending, run } = useAction();

  return (
    <>
      <PageHeader title="My listings">
        <ToolDialog trigger={<Button>Add a tool</Button>} />
      </PageHeader>
      {tools === undefined ? (
        <ListLoading />
      ) : tools.length === 0 ? (
        <ListEmpty
          title="You haven't listed a tool"
          description="Add one and neighbours can ask to borrow it."
        />
      ) : (
        <List>
          {tools.map((tool) => (
            <ListRow
              key={tool._id}
              actions={
                <>
                  <ToolDialog
                    tool={tool}
                    trigger={<Button variant="outline">Edit</Button>}
                  />
                  <ConfirmButton
                    title={`Delete ${tool.name}?`}
                    description="It disappears from the board and any waiting requests are declined. You can't undo this."
                    confirmLabel="Delete tool"
                    disabled={pending}
                    onConfirm={() =>
                      void run(
                        () => remove({ toolId: tool._id }),
                        "Tool deleted",
                      )
                    }
                  >
                    Delete
                  </ConfirmButton>
                </>
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">{tool.name}</h2>
                <Badge
                  variant={tool.status === "available" ? "default" : "outline"}
                >
                  {toolStatusLabels[tool.status]}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {categoryLabels[tool.category]}. Condition: {tool.condition}
              </p>
            </ListRow>
          ))}
        </List>
      )}
    </>
  );
}
