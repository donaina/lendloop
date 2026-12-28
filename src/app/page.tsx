import { HomeActions } from "@/components/home-actions";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
      <p className="text-lg text-muted-foreground">
        Borrow what you need. Lend what you don&apos;t.
      </p>
      <HomeActions />
    </main>
  );
}
