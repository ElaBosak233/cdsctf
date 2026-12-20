import { EyeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Typography } from "@/components/ui/typography";
import { MarkdownRender } from "../ui/markdown-render";

interface ContentDialogProps {
  title: string;
  content: string;
  triggerText?: string;
  maxPreviewLength?: number;
  showPreview?: boolean;
}

export function ContentDialog({
  content,
  title,
  triggerText,
  maxPreviewLength = 10,
  showPreview = true,
}: ContentDialogProps) {
  const contentString =
    typeof content === "string" ? content : JSON.stringify(content);
  const preview =
    contentString.length > maxPreviewLength
      ? `${contentString.substring(0, maxPreviewLength)}...`
      : contentString;

  return (
    <div className="flex items-center">
      {showPreview && <span className="truncate max-w-xs">{preview}</span>}

      <Dialog>
        <DialogTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              square
              className={showPreview ? "ml-2 size-8" : "size-8"}
              icon={<EyeIcon />}
              aria-label={triggerText || title}
              title={triggerText || title}
            />
          }
        />
        <DialogContent size="wide">
          <Card className="flex min-h-[min(16rem,calc(100dvh-2rem))] min-w-0 flex-col gap-5 overflow-hidden rounded-elevated p-5 shadow-lg">
            <DialogHeader
              title={title}
              titleClassName="line-clamp-2 wrap-anywhere"
            />
            <DialogBody>
              <Typography>
                <MarkdownRender src={content} />
              </Typography>
            </DialogBody>
          </Card>
        </DialogContent>
      </Dialog>
    </div>
  );
}
