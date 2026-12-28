import { HomeActions } from "@/components/home-actions";
import { PublicTools } from "@/components/public-tools";

export default function HomePage() {
  return (
    <div className="pegboard flex-1 text-white">
      <div className="mx-auto w-full max-w-5xl px-6">
        <header className="flex items-center justify-between gap-4 py-5">
          <span className="text-2xl font-bold tracking-tight">LendLoop</span>
          <HomeActions />
        </header>
        <main className="pt-14 pb-20 sm:pt-20">
          <h1 className="text-5xl leading-[1.05] font-bold tracking-tight text-balance sm:text-7xl">
            <span className="block">Borrow what you need.</span>{" "}
            <span className="block">Lend what you don&apos;t.</span>
          </h1>
          <section className="mt-16 sm:mt-20">
            <h2 className="mb-8 text-2xl font-semibold">On the board now</h2>
            <PublicTools />
          </section>
        </main>
      </div>
    </div>
  );
}
