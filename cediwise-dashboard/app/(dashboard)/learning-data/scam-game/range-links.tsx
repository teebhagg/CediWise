import Link from "next/link";

export function RangeLinks({ days }: { days: number }) {
  return (
    <div className="flex gap-1 rounded-lg border p-1">
      {[7, 30, 90].map((value) => (
        <Link
          key={value}
          href={`/learning-data/scam-game?days=${value}`}
          data-active={value === days}
          className="rounded-md px-3 py-1 text-sm text-muted-foreground data-[active=true]:bg-muted data-[active=true]:text-foreground"
        >
          {value} days
        </Link>
      ))}
    </div>
  );
}
