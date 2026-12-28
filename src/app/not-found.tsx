import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-start gap-4 px-6 py-16">
      <h1 className="text-3xl font-bold tracking-tight">
        There&apos;s no page here
      </h1>
      <p>Check the address, or go back to the board.</p>
      <Button asChild>
        <Link href="/">Go to LendLoop</Link>
      </Button>
    </main>
  );
}
