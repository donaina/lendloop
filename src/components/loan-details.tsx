import { Badge } from "@/components/ui/badge";
import { formatRange, type LoanStatus, loanStatusLabels } from "@/lib/labels";

export function LoanDetails(props: {
  toolName: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  /** Set on the owner's side, where the borrower's name is shown. */
  borrower?: string;
}) {
  const statusLabel =
    props.borrower && props.status === "requested"
      ? "Waiting for you"
      : loanStatusLabels[props.status];
  const isOpen = props.status === "approved" || props.status === "active";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-medium">{props.toolName}</h2>
        <Badge variant={isOpen ? "default" : "outline"}>
          {statusLabel}
        </Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {props.borrower && `${props.borrower}, `}
        {formatRange(props.startDate, props.endDate)}
      </p>
    </>
  );
}
