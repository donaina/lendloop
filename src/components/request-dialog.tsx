"use client";

import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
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
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

export function RequestDialog(props: { toolId: Id<"tools">; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Request</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request {props.name}</DialogTitle>
          <DialogDescription>
            Pick your dates. The owner approves or declines the request.
          </DialogDescription>
        </DialogHeader>
        <RequestForm toolId={props.toolId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RequestForm(props: { toolId: Id<"tools">; onDone: () => void }) {
  const request = useMutation(api.loans.request);
  const { pending, run } = useAction();
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await run(
      () => request({ toolId: props.toolId, startDate, endDate }),
      "Request sent to the owner",
    );
    if (sent) props.onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="startDate">First day</Label>
          <Input
            id="startDate"
            type="date"
            required
            min={today}
            value={startDate}
            onChange={(event) => {
              const next = event.target.value;
              setStartDate(next);
              if (endDate < next) setEndDate(next);
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="endDate">Last day</Label>
          <Input
            id="endDate"
            type="date"
            required
            min={startDate || today}
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </Button>
      </DialogFooter>
    </form>
  );
}
