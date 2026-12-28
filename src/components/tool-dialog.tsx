"use client";

import { useMutation } from "convex/react";
import { type FormEvent, type ReactNode, useState } from "react";
import { CategorySelect } from "@/components/category-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ToolCategory } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

type ToolValues = {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: string;
  description: string;
};

/** Adds a tool, or edits the one it is given. */
export function ToolDialog(props: { tool?: ToolValues; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{props.trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.tool ? "Edit tool" : "Add a tool"}</DialogTitle>
          <DialogDescription>
            Its name and category are public. Signed-in neighbours see the rest.
          </DialogDescription>
        </DialogHeader>
        <ToolForm tool={props.tool} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ToolForm(props: { tool?: ToolValues; onDone: () => void }) {
  const { tool } = props;
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { pending, run } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      name: String(form.get("name")),
      category: String(form.get("category")) as ToolCategory,
      condition: String(form.get("condition")),
      description: String(form.get("description")),
    };
    const saved = await run(
      () => (tool ? update({ toolId: tool._id, ...values }) : create(values)),
      tool ? "Changes saved" : "Tool added",
    );
    if (saved) props.onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          name="name"
          required
          maxLength={80}
          defaultValue={tool?.name}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="category">Category</Label>
        <CategorySelect
          id="category"
          name="category"
          defaultValue={tool?.category}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="condition">Condition</Label>
        <Input
          id="condition"
          name="condition"
          required
          maxLength={80}
          placeholder="Good, some wear"
          defaultValue={tool?.condition}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea
          id="description"
          name="description"
          maxLength={1000}
          defaultValue={tool?.description}
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : tool ? "Save changes" : "Add tool"}
        </Button>
      </DialogFooter>
    </form>
  );
}
