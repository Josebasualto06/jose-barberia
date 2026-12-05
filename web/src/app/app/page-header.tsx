import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";

type Props = {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  action?: React.ReactNode;
};

export function PageHeader({ title, description, back, action }: Props) {
  return (
    <div className="mb-6">
      {back && (
        <Link
          href={back.href}
          className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-arena hover:text-marfil"
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="title-display text-[40px] break-words text-marfil">{title}</h1>
          {description && <p className="mt-2 text-sm text-arena">{description}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}
