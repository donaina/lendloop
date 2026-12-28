import { HomeActions } from "@/components/home-actions";
import { PublicTools } from "@/components/public-tools";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-start gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
      <p className="text-lg text-muted-foreground">
        Borrow what you need. Lend what you don&apos;t.
      </p>
      <HomeActions />
      <section className="mt-6 w-full space-y-4">
        <h2 className="text-xl font-semibold">Available now</h2>
        <PublicTools />
      </section>
    </main>
  );
}
