import { MegaphoneIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
} from "@/components/ui/dialog";
import CreateForm from "./create-form";

interface CreateBulletinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function CreateBulletinDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateBulletinDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <Card className="flex min-h-0 flex-col overflow-hidden rounded-elevated shadow-lg">
          <DialogHeader
            className="p-5 pb-0"
            icon={<MegaphoneIcon />}
            title={t("bulletin:editor.new")}
          />
          <DialogBody className="p-5 pt-4">
            <CreateForm
              onCreated={() => {
                onOpenChange(false);
                onCreated();
              }}
            />
          </DialogBody>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
