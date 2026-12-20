import type * as React from "react";

import { useTranslation } from "react-i18next";
import { cn } from "@/utils";

type LabelProps = React.ComponentProps<"label"> & { optional?: boolean };

function OptionalMark() {
  const { t } = useTranslation();
  return (
    <span
      data-slot="optional-mark"
      className="whitespace-nowrap text-xs font-normal text-muted-foreground"
    >
      {t("common:form.optional")}
    </span>
  );
}

function Label(props: LabelProps) {
  const { className, optional, children, ...rest } = props;

  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: The reusable component receives its association through htmlFor.
    <label
      data-slot="label"
      className={cn(
        [
          "text-sm",
          "font-medium",
          "select-none",
          "group-data-[disabled=true]:pointer-events-none",
          "group-data-[disabled=true]:opacity-50",
          "peer-disabled:cursor-not-allowed",
          "peer-disabled:opacity-50",
        ],
        className
      )}
      {...rest}
    >
      {children}
      {optional && <OptionalMark />}
    </label>
  );
}

export { Label, OptionalMark };
