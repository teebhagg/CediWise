import { cn } from "@/lib/utils";

export type SplitPart = { name: string; value: number; color: string };

/** One whole split into named parts, with every value written out. */
export function SplitBar({ parts, className, trackClassName }: { parts: SplitPart[]; className?: string; trackClassName?: string }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className={className}>
      <div className={cn("flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted", trackClassName)} aria-hidden="true">
        {total > 0 ? parts.filter((part) => part.value > 0).map((part) => (
          <div key={part.name} style={{ flexGrow: part.value, flexBasis: 0, backgroundColor: part.color }} />
        )) : null}
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        {parts.map((part) => (
          <div key={part.name} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: part.color }} aria-hidden="true" />
            <dt>{part.name}</dt>
            <dd className="ml-auto font-medium tabular-nums">
              {part.value.toLocaleString("en-GB")}
              {total > 0 ? <span className="ml-2 inline-block w-9 text-right font-normal opacity-75">{Math.round((part.value / total) * 100)}%</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
