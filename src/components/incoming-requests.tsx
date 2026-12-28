"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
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

type IncomingLoan = FunctionReturnType<typeof api.loans.listIncoming>[number];

export function IncomingRequests() {
  const loans = useQuery(api.loans.listIncoming);

  return (
    <>
      <PageHeader title="Incoming requests" />
      {loans === undefined ? (
        <ListLoading />
      ) : loans.length === 0 ? (
        <ListEmpty
          title="No requests for your tools"
          description="When a neighbour asks to borrow something, it shows up here."
        />
      ) : (
        <List>
          {loans.map((loan) => (
            <ListRow key={loan._id} actions={<LoanActions loan={loan} />}>
              <LoanDetails {...loan} people={loan.borrowerFirstName} isOwner />
              <LoanActivity loanId={loan._id} />
            </ListRow>
          ))}
        </List>
      )}
    </>
  );
}

function LoanActions({ loan }: { loan: IncomingLoan }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const cancel = useMutation(api.loans.cancel);
  const markPickedUp = useMutation(api.loans.markPickedUp);
  const markReturned = useMutation(api.loans.markReturned);
  const { pending, run } = useAction();
  const args = { loanId: loan._id };

  switch (loan.status) {
    case "requested":
      return (
        <>
          <Button
            disabled={pending}
            onClick={() => void run(() => approve(args), "Request approved")}
          >
            Approve
          </Button>
          <ConfirmButton
            title={`Decline ${loan.borrowerFirstName}'s request?`}
            description="They'd need to send a new request."
            confirmLabel="Decline request"
            disabled={pending}
            onConfirm={() => void run(() => decline(args), "Request declined")}
          >
            Decline
          </ConfirmButton>
        </>
      );
    case "approved":
      return (
        <>
          <Button
            disabled={pending}
            onClick={() =>
              void run(() => markPickedUp(args), "Marked as picked up")
            }
          >
            Mark picked up
          </Button>
          <ConfirmButton
            title={`Cancel this loan to ${loan.borrowerFirstName}?`}
            description="The dates open up for other neighbours."
            confirmLabel="Cancel loan"
            disabled={pending}
            onConfirm={() => void run(() => cancel(args), "Loan cancelled")}
          >
            Cancel loan
          </ConfirmButton>
        </>
      );
    case "active":
      return (
        <Button
          disabled={pending}
          onClick={() => void run(() => markReturned(args), "Marked as returned")}
        >
          Mark returned
        </Button>
      );
    default:
      return null;
  }
}
