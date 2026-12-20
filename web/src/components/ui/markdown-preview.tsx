import { EyeIcon, PencilLineIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  MarkdownEditor,
  type MarkdownEditorProps,
} from "@/components/ui/markdown-editor";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Typography } from "@/components/ui/typography";
import { cn } from "@/utils";

interface MarkdownPreviewButtonProps {
  preview: boolean;
  onPreviewChange: (preview: boolean) => void;
  disabled?: boolean;
}

export function MarkdownPreviewButton({
  preview,
  onPreviewChange,
  disabled,
}: MarkdownPreviewButtonProps) {
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant="outline"
      icon={preview ? <PencilLineIcon /> : <EyeIcon />}
      disabled={disabled}
      onClick={() => onPreviewChange(!preview)}
    >
      {t(preview ? "common:actions.edit" : "common:actions.preview")}
    </Button>
  );
}

type MarkdownPreviewEditorProps = MarkdownEditorProps & {
  preview: boolean;
  emptyText: string;
  skipHtml?: boolean;
  framed?: boolean;
};

export function MarkdownPreviewEditor({
  preview,
  emptyText,
  skipHtml,
  framed = true,
  value = "",
  className,
  inert,
  ...props
}: MarkdownPreviewEditorProps) {
  return (
    <div
      className={cn(
        "@container grid min-h-64 min-w-0 flex-1 grid-cols-1 grid-rows-1",
        className
      )}
      inert={inert}
    >
      {/* Keep the editor mounted to preserve the selection and undo history. */}
      <MarkdownEditor
        className={cn("col-start-1 row-start-1", preview && "invisible")}
        toolbarClassName="flex-wrap @max-[18rem]:[&>button]:size-8"
        value={value}
        {...props}
      />
      {preview && (
        <ScrollArea
          className={cn(
            "col-start-1 row-start-1 overflow-hidden [contain:size]",
            framed && "rounded-md border bg-card"
          )}
        >
          {value.trim() ? (
            <Typography
              className={cn("wrap-anywhere", framed ? "p-4" : "py-2 pe-3")}
              aria-labelledby={props["aria-labelledby"]}
            >
              <MarkdownRender src={value} skipHtml={skipHtml} />
            </Typography>
          ) : (
            <p className="p-4 text-center text-sm text-muted-foreground">
              {emptyText}
            </p>
          )}
        </ScrollArea>
      )}
    </div>
  );
}
