import type { ReactNode } from "react";

export type HeadingLevel = "h1" | "h2" | "h3";

interface StatePanelProps {
  visual: ReactNode;
  title: string;
  description: string;
  headingLevel?: HeadingLevel | undefined;
  children?: ReactNode;
}

export function StatePanel({
  visual,
  title,
  description,
  headingLevel: Heading = "h2",
  children,
}: StatePanelProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-8 py-6 text-center">
      {visual}
      <Heading className="mt-3 font-heading text-[18px] leading-[26px] font-semibold">
        {title}
      </Heading>
      <p className="m-0 max-w-[260px] text-base text-pretty text-text-2">{description}</p>
      {children && <div className="mt-3 flex w-full max-w-[220px] flex-col gap-2">{children}</div>}
    </div>
  );
}
