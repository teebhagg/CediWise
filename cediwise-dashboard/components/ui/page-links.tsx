import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import Link from "next/link";

/** Previous and next links for a list whose page is in the URL. */
export function PageLinks({ page, pageCount, href, label }: { page: number; pageCount: number; href: (page: number) => string; label: string }) {
  if (pageCount <= 1) return null;
  const link = cn(buttonVariants({ variant: "outline", size: "sm" }));
  return (
    <nav className="flex items-center justify-between border-t px-5 py-3 text-sm" aria-label={label}>
      {page > 1 ? <Link className={link} href={href(page - 1)}>Previous</Link> : <span />}
      <span className="text-muted-foreground">Page {page} of {pageCount}</span>
      {page < pageCount ? <Link className={link} href={href(page + 1)}>Next</Link> : <span />}
    </nav>
  );
}
