import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils";

function Tabs({ className, ...props }: ComponentProps<typeof BaseTabs.Root>) {
  return (
    <BaseTabs.Root
      data-slot="tabs"
      className={cn(
        "flex min-w-0 gap-3 data-[orientation=horizontal]:flex-col",
        className
      )}
      {...props}
    />
  );
}

function TabsList({
  className,
  variant = "default",
  fullWidth,
  ...props
}: ComponentProps<typeof BaseTabs.List> & {
  variant?: "default" | "line";
  fullWidth?: boolean;
}) {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(
        "group/tabs-list inline-flex h-fit w-fit shrink-0 gap-1 text-muted-foreground data-[orientation=vertical]:flex-col",
        variant === "default" && "rounded-lg bg-muted p-1",
        fullWidth &&
          "@container/tabs w-full flex-wrap [&>[data-slot=tabs-trigger]]:flex-auto",
        className
      )}
      {...props}
    />
  );
}

function TabsTrigger({
  className,
  ...props
}: ComponentProps<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      data-slot="tabs-trigger"
      render={<Button size="sm" />}
      className={cn(
        "flex-1 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-active:text-foreground data-[orientation=vertical]:justify-start",
        "@max-[26rem]/tabs:gap-1.5 @max-[26rem]/tabs:px-2 @max-[26rem]/tabs:text-xs",
        "group-data-[variant=default]/tabs-list:data-active:bg-card group-data-[variant=default]/tabs-list:data-active:shadow-xs",
        "after:absolute after:hidden after:rounded-full after:bg-current group-data-[variant=line]/tabs-list:data-active:after:block",
        "data-[orientation=horizontal]:after:inset-x-2 data-[orientation=horizontal]:after:bottom-0 data-[orientation=horizontal]:after:h-0.5",
        "data-[orientation=vertical]:after:inset-y-2 data-[orientation=vertical]:after:start-0 data-[orientation=vertical]:after:w-0.5",
        className
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: ComponentProps<typeof BaseTabs.Panel>) {
  return (
    <BaseTabs.Panel
      data-slot="tabs-content"
      className={cn(
        "min-w-0 flex-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
