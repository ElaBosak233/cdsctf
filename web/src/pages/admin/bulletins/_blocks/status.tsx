import { FilePenLineIcon, GlobeIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

export function BulletinStatus({ published }: { published: boolean }) {
  const { t } = useTranslation();
  return published ? (
    <Badge variant="tonal" className="bg-success/10 text-success">
      <GlobeIcon />
      {t("bulletin:list.published")}
    </Badge>
  ) : (
    <Badge variant="tonal">
      <FilePenLineIcon />
      {t("bulletin:list.draft")}
    </Badge>
  );
}
