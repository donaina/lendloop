"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import {
  List,
  ListEmpty,
  ListLoading,
  ListRow,
  PageHeader,
} from "@/components/list-state";
import { LoanActivity } from "@/components/loan-activity";
import { LoanDetails } from "@/components/loan-details";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { api } from "../../convex/_generated/api";

export function MyRequests() {
  const loans = useQuery(api.loans.listMine);
  const cancel = useMutation(api.loans.cancel);
  const { pending, run } = useAction();

  return (
    <>
      <PageHeader title="My requests" />
      {loans === undefined ? (
        <ListLoading />
      ) : loans.length === 0 ? (
        <ListEmpty
          title="No requests yet"
          description="Find something to borrow and pick your dates."
        >
          <Button asChild>
            <Link href="/app/tools">Browse tools</Link>
          </Button>
        </ListEmpty>
      ) : (
        <List>
          {loans.map((loan) => (
            <ListRow
              key={loan._id}
              actions={
                (loan.status === "requested" || loan.status === "approved") && (
                  <ConfirmButton
                    title={`Cancel your request for ${loan.toolName}?`}
                    description="You'd need to send a new request to borrow it."
                    confirmLabel="Cancel request"
                    disabled={pending}
                    onConfirm={() =>
                      void run(
                        () => cancel({ loanId: loan._id }),
                        "Request cancelled",
                      )
                    }
                  >
                    Cancel request
                  </ConfirmButton>
                )
              }
            >
              <LoanDetails {...loan} />
              <LoanActivity loanId={loan._id} />
            </ListRow>
          ))}
        </List>
      )}
    </>
  );
}
