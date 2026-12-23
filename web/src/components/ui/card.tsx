import { useRender } from "@base-ui/react/use-render";
import { cn } from "@/utils";

type CardProps = useRender.ComponentProps<"div"> & {
  /** Set when the entire card is a link or a button. */
  interactive?: boolean;
};

function Card(props: CardProps) {
  const { className, render, ref, interactive, ...rest } = props;
  return useRender({
    defaultTagName: "div",
    render,
    ref,
    props: {
      "data-slot": "card",
      className: cn(
        "rounded-lg border bg-card text-card-foreground shadow-xs",
        interactive &&
          "cursor-pointer text-left transition-[border-color,box-shadow] duration-200 hover:border-foreground/20 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none",
        className
      ),
      ...rest,
    },
  });
}

export { Card, type CardProps };
