import { Seal } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-full flex-1 flex-col items-center justify-center gap-10 px-6 py-12">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="flex flex-col items-center gap-6 text-center">
        <Seal className="w-52 sm:w-60" />
        <p className="pl-[0.45em] text-[26px] font-medium tracking-[0.45em] text-marfil">JB.BARBER</p>
      </div>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
