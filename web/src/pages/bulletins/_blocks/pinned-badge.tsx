import { PinIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";

export function PinnedBadge() {
  const { t } = useTranslation();
  return (
    <Badge variant="tonal" className="bg-warning/10 text-foreground">
      <PinIcon aria-hidden className="text-warning" />
      {t("bulletin:pinned")}
    </Badge>
  );
}
