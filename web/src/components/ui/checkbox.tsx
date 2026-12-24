import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { CheckboxGroup } from "@base-ui/react/checkbox-group";
import { CheckIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/utils";
import { Label } from "./label";

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof BaseCheckbox.Root>) {
  return (
    <BaseCheckbox.Root
      data-slot="checkbox"
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-sm border border-input bg-input text-primary shadow-xs outline-none transition-colors data-checked:border-primary data-checked:bg-primary data-unchecked:bg-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <BaseCheckbox.Indicator>
        <CheckIcon className="size-3.5 text-primary-foreground" />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}

type CheckboxOptionProps = Omit<
  React.ComponentProps<typeof Checkbox>,
  "children" | "className"
> & {
  children: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
};

function CheckboxOption({
  children,
  description,
  className,
  ...props
}: CheckboxOptionProps) {
  return (
    <Label
      data-slot="checkbox-option"
      htmlFor={props.id}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-2 rounded-md border border-border bg-input/30 px-2.5 py-1.5 transition-colors",
        "has-data-checked:bg-primary/7.5",
        description &&
          "items-start gap-3 p-3 has-data-checked:border-primary/50",
        props.disabled
          ? "cursor-not-allowed opacity-50"
          : !props.readOnly &&
              "cursor-pointer hover:border-primary/40 hover:bg-primary/7.5 hover:has-data-checked:bg-primary/15",
        className
      )}
    >
      <Checkbox
        {...props}
        className={cn(
          "data-unchecked:border-primary/35",
          description && "mt-0.5"
        )}
      />
      <span className="min-w-0 wrap-anywhere">
        {children}
        {description && (
          <span className="mt-0.5 block font-normal text-muted-foreground text-xs">
            {description}
          </span>
        )}
      </span>
    </Label>
  );
}

export { Checkbox, CheckboxGroup, CheckboxOption };
