import { CropIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFormFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { AvatarField } from "@/components/widgets/avatar-field";

export type Cover = string | File | null;

export function CoverField({
  value,
  onChange,
  pending,
  setPending,
}: {
  value: Cover;
  onChange: (value: Cover) => void;
  pending: boolean;
  setPending: (pending: boolean) => void;
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<string>();
  const [crop, setCrop] = useState<ImageBitmap>();

  useEffect(() => {
    if (!(value instanceof File)) return;
    const src = URL.createObjectURL(value);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [value]);

  async function choose(file: File) {
    if (file.size > 10 * 1024 * 1024) {
      toast.error(t("common:editor.image_upload.size_error.title"), {
        description: t("common:editor.image_upload.size_error.description"),
      });
      return;
    }
    setPending(true);
    try {
      const image = await createImageBitmap(file);
      if (image.width * 9 === image.height * 16) {
        image.close();
        onChange(file);
      } else {
        setCrop(image);
      }
    } catch {
      toast.error(t("common:image.invalid"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <AvatarField
        label={t("bulletin:editor.cover")}
        square
        aspect="video"
        className="w-full max-w-sm sm:max-w-none"
        avatarClassName="w-full rounded-lg"
        pending={pending}
        src={
          value instanceof File ? preview : value && `/api/media?hash=${value}`
        }
        onUpload={choose}
        deleteDescription={t("bulletin:editor.cover_description")}
        onDelete={async () => onChange(null)}
      />
      {crop && (
        <CropDialog
          image={crop}
          onClose={(file) => {
            crop.close();
            setCrop(undefined);
            if (file) onChange(file);
          }}
        />
      )}
    </>
  );
}

function CropDialog({
  image,
  onClose,
}: {
  image: ImageBitmap;
  onClose: (file?: File) => void;
}) {
  const { t } = useTranslation();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [position, setPosition] = useState(50);
  const [pending, setPending] = useState(false);

  // A fixed aspect ratio leaves one axis to pan. Match the file to the preview.
  useEffect(() => {
    if (!canvas) return;
    const scale = Math.min(image.width / 16, image.height / 9);
    const unit = Math.max(1, Math.min(120, Math.floor(scale)));
    canvas.width = 16 * unit;
    canvas.height = 9 * unit;
    canvas
      .getContext("2d")
      ?.drawImage(
        image,
        ((image.width - scale * 16) * position) / 100,
        ((image.height - scale * 9) * position) / 100,
        scale * 16,
        scale * 9,
        0,
        0,
        canvas.width,
        canvas.height
      );
  }, [canvas, image, position]);

  function confirm() {
    if (!canvas || pending) return;
    setPending(true);
    canvas.toBlob((blob) => {
      if (blob) onClose(new File([blob], "cover.png", { type: blob.type }));
      else {
        setPending(false);
        toast.error(t("common:image.invalid"));
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <Card className="flex min-h-0 flex-col gap-5 rounded-elevated p-5 shadow-lg [@media(max-height:26rem)]:gap-2 [@media(max-height:26rem)]:p-3">
          <DialogHeader
            title={t("bulletin:editor.cover_crop")}
            icon={<CropIcon />}
          />
          <DialogBody className="gap-3">
            <canvas
              ref={setCanvas}
              className="aspect-video w-full max-w-[max(10rem,calc((100dvh-15rem)*16/9))] shrink-0 self-center rounded-lg bg-input"
              aria-label={t("bulletin:editor.cover")}
            />
            <label className="flex flex-col gap-2 text-sm font-medium">
              {t("bulletin:editor.cover_position")}
              <input
                type="range"
                className="w-full cursor-pointer accent-primary"
                value={position}
                onChange={(event) => setPosition(event.target.valueAsNumber)}
                disabled={pending}
              />
            </label>
          </DialogBody>
          <DialogFormFooter dirty={false} pending={pending}>
            <Button variant="solid" loading={pending} onClick={confirm}>
              {t("common:actions.confirm")}
            </Button>
          </DialogFormFooter>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
