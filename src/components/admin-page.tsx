"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConfirmButton } from "@/components/confirm-button";
import {
  List,
  ListEmpty,
  ListLoading,
  ListRow,
  ListSection,
  PageHeader,
} from "@/components/list-state";
import { LoanDetails } from "@/components/loan-details";
import { ToolSummary } from "@/components/tool-summary";
import { Switch } from "@/components/ui/switch";
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";

type Tools = FunctionReturnType<typeof api.admin.listTools>;

/** Picks what to show. The admin queries each check the role on the server. */
export function AdminPage() {
  const user = useQuery(api.users.current);
  if (user === undefined) return <ListLoading />;
  if (user?.role !== "admin") {
    return (
      <ListEmpty
        title="This page is for admins"
        description="Your account doesn't have access to it."
      />
    );
  }
  return <AdminSections />;
}

function AdminSections() {
  const tools = useQuery(api.admin.listTools);
  const loans = useQuery(api.admin.listAllLoans);

  return (
    <>
      <PageHeader title="Admin" />
      <ListSection title="Lenders">
        {tools === undefined ? <ListLoading /> : <Lenders tools={tools} />}
      </ListSection>
      <ListSection title="Listings">
        {tools === undefined ? <ListLoading /> : <Listings tools={tools} />}
      </ListSection>
      <ListSection title="Loans">
        {loans === undefined ? (
          <ListLoading />
        ) : loans.length === 0 ? (
          <ListEmpty
            title="No loans yet"
            description="Requests from neighbours show up here."
          />
        ) : (
          <List>
            {loans.map((loan) => (
              <ListRow key={loan._id}>
                <LoanDetails
                  {...loan}
                  people={`${loan.ownerName} to ${loan.borrowerName}`}
                />
              </ListRow>
            ))}
          </List>
        )}
      </ListSection>
    </>
  );
}

function Lenders({ tools }: { tools: Tools }) {
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { pending, run } = useAction();
  const lenders = [...new Map(tools.map((tool) => [tool.ownerId, tool]))]
    .map(([, { ownerId, ownerName, ownerTrusted }]) => ({
      id: ownerId,
      name: ownerName,
      isTrusted: ownerTrusted,
      count: tools.filter((tool) => tool.ownerId === ownerId).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (lenders.length === 0) {
    return (
      <ListEmpty
        title="No lenders yet"
        description="Anyone with a listed tool shows up here."
      />
    );
  }
  return (
    <List>
      {lenders.map(({ id, name, isTrusted, count }) => (
        <ListRow
          key={id}
          actions={
            <label className="flex min-h-10 items-center gap-3">
              Trusted Lender
              <Switch
                aria-label={`Trusted Lender: ${name}`}
                checked={isTrusted}
                disabled={pending}
                onCheckedChange={(trusted) =>
                  void run(
                    () => setTrusted({ userId: id, trusted }),
                    trusted
                      ? `${name} is now a Trusted Lender`
                      : `${name} is no longer a Trusted Lender`,
                  )
                }
              />
            </label>
          }
        >
          <h3 className="text-lg leading-tight font-semibold">{name}</h3>
          <p className="text-muted-foreground">
            {count === 1 ? "1 tool listed" : `${count} tools listed`}
          </p>
        </ListRow>
      ))}
    </List>
  );
}

function Listings({ tools }: { tools: Tools }) {
  const remove = useMutation(api.tools.remove);
  const { pending, run } = useAction();

  if (tools.length === 0) {
    return (
      <ListEmpty
        title="No tools listed"
        description="Tools show up here as neighbours add them."
      />
    );
  }
  return (
    <List>
      {tools.map((tool) => (
        <ListRow
          key={tool._id}
          actions={
            <ConfirmButton
              title={`Remove ${tool.name}?`}
              description={`It disappears from the board and any waiting requests are declined. ${tool.ownerName} would have to list it again.`}
              confirmLabel="Remove listing"
              disabled={pending}
              onConfirm={() =>
                void run(
                  () => remove({ toolId: tool._id }),
                  "Listing removed",
                )
              }
            >
              Remove listing
            </ConfirmButton>
          }
        >
          <ToolSummary {...tool} detail={`Listed by ${tool.ownerName}`} />
        </ListRow>
      ))}
    </List>
  );
}
