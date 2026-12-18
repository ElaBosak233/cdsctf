import { XIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/utils";
import { Button } from "./button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

type TagProps = React.ComponentProps<"span"> &
  (
    | { onRemove: () => void; removeLabel: string; disabled?: boolean }
    | { onRemove?: never; removeLabel?: never; disabled?: never }
  );

function Tag({
  children,
  className,
  onRemove,
  removeLabel,
  disabled,
  ...props
}: TagProps) {
  return (
    <span
      data-slot="tag"
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md bg-muted align-top text-xs",
        onRemove ? "pl-2" : "px-2 py-1",
        className
      )}
      {...props}
    >
      <span className="min-w-0 wrap-anywhere">{children}</span>
      {onRemove && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                square
                className="size-8 shrink-0 p-0"
                icon={<XIcon />}
                aria-label={removeLabel}
                disabled={disabled}
                onClick={onRemove}
              />
            }
          />
          <TooltipContent>{removeLabel}</TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

export { Tag };
