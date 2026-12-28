import type { ReactNode } from "react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

export function ListLoading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
  );
}

export function ListEmpty(props: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>{props.title}</EmptyTitle>
        <EmptyDescription>{props.description}</EmptyDescription>
      </EmptyHeader>
      {props.children && <EmptyContent>{props.children}</EmptyContent>}
    </Empty>
  );
}

export function PageHeader(props: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex min-h-10 flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">{props.title}</h1>
      {props.children}
    </div>
  );
}

/** Groups a list under its own heading. */
export function ListSection(props: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 space-y-4 first-of-type:mt-0">
      <h2 className="text-xl font-semibold">{props.title}</h2>
      {props.children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y rounded-lg border">{children}</ul>;
}

export function ListRow(props: { children: ReactNode; actions?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 p-4">
      <div className="min-w-0 flex-1 basis-60 space-y-1 break-words">
        {props.children}
      </div>
      {props.actions && (
        <div className="flex flex-wrap gap-2">{props.actions}</div>
      )}
    </li>
  );
}
