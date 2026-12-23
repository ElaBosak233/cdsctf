import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/utils";

type PageTitleProps = ComponentProps<"h1"> & {
  as?: "h1" | "h2";
  icon: ReactNode;
  description?: ReactNode;
  compact?: boolean;
};

export function PageTitle({
  as: Heading = "h1",
  icon,
  children,
  description,
  compact,
  className,
  ...props
}: PageTitleProps) {
  const badge = (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center bg-primary/10 text-primary",
        compact
          ? "size-8 rounded-lg [&>svg]:size-4"
          : "size-10 rounded-badge [&>svg]:size-5"
      )}
    >
      {icon}
    </span>
  );
  const headingStyle = compact
    ? "text-sm font-medium"
    : cn("font-semibold", Heading === "h1" ? "text-lg" : "text-base");
  const layout = cn(
    "flex min-w-0 items-center wrap-anywhere",
    compact ? "gap-2" : "gap-3",
    className
  );

  if (description) {
    return (
      <div className={layout}>
        {badge}
        <div className="min-w-0">
          <Heading className={headingStyle} {...props}>
            {children}
          </Heading>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
    );
  }
  return (
    <Heading className={cn(layout, headingStyle)} {...props}>
      {badge}
      {children}
    </Heading>
  );
}
