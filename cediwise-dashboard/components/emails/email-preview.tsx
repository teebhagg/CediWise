import Image from "next/image";

interface EmailPreviewProps {
  subject: string;
  /** Must already be sanitized, or come from the local editor. */
  html: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

export function EmailPreview({ subject, html, ctaLabel, ctaUrl }: EmailPreviewProps) {
  return (
    <div className="rounded-xl border border-input bg-[#070A09] p-4 text-[#D4D4D8] scheme-dark">
      <div className="mb-4 rounded-lg border border-[#1F2937] bg-[#0E1210] p-3 text-center">
        <Image
          src="https://cediwise.app/cediwise-smooth-light-logo.png"
          alt="CediWise"
          width={40}
          height={40}
          className="mx-auto mb-2 rounded-md"
        />
        <p className="text-lg font-bold text-[#ECFEF6]">CediWise</p>
        <p className="text-xs text-[#9CA3AF]">Smart money decisions for Ghana</p>
      </div>
      <h3 className="mb-2 text-xl font-semibold text-[#F4F4F5]">{subject}</h3>
      <div
        className="prose prose-sm max-w-none prose-invert [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_blockquote]:border-l [&_blockquote]:border-[#1F2937] [&_blockquote]:pl-3 [&_blockquote]:italic [&_h2]:text-base [&_h2]:font-semibold [&_h2]:mt-3 [&_h2]:text-[#F4F4F5] [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-[#F4F4F5] [&_p]:text-[#D4D4D8] [&_li]:text-[#D4D4D8] [&_strong]:text-[#F4F4F5]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {ctaUrl ? (
        <div className="mt-4">
          <a href={ctaUrl} className="inline-flex rounded-full bg-[#34D399] px-4 py-2 text-sm font-bold text-[#052E22] no-underline">
            {ctaLabel || "Open CediWise"}
          </a>
        </div>
      ) : null}
    </div>
  );
}
