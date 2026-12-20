import { GlobeIcon, SearchIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";

export const bulletinStatuses = ["published", "draft"] as const;

type BulletinFilters = {
  q: string;
  status: (typeof bulletinStatuses)[number] | null;
};

type BulletinFilterProps = {
  filters: BulletinFilters;
  onChange: (filters: Partial<BulletinFilters>) => void;
};

export function BulletinListFilters({
  filters,
  onChange,
}: BulletinFilterProps) {
  const { t } = useTranslation();
  const { q, status } = filters;
  return (
    <>
      <Field size="sm" className="max-xl:w-56 max-xl:shrink-0">
        <FieldIcon>
          <SearchIcon />
        </FieldIcon>
        <TextField
          type="search"
          value={q}
          placeholder={t("common:search_title_or_id")}
          aria-label={t("common:search_title_or_id")}
          onChange={(event) => onChange({ q: event.target.value })}
        />
      </Field>
      <Field size="sm" className="max-xl:w-40">
        <FieldIcon>
          <GlobeIcon />
        </FieldIcon>
        <Select
          value={status ?? "all"}
          onValueChange={(value) =>
            onChange({
              status:
                bulletinStatuses.find((status) => status === value) ?? null,
            })
          }
        >
          <SelectTrigger aria-label={t("bulletin:list.status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("bulletin:list.all")}</SelectItem>
            <SelectItem value="published">
              {t("bulletin:list.published")}
            </SelectItem>
            <SelectItem value="draft">{t("bulletin:list.draft")}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </>
  );
}
