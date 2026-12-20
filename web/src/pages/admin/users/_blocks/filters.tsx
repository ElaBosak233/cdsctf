import { CircleUserRoundIcon, SearchIcon, ShieldIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ManagementAccess } from "@/api/management/users";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { MANAGEMENT_PERMISSIONS, PERMISSION_OPTIONS } from "@/models/user";

export const userStatuses = ["active", "banned"] as const;
export const userAccessOptions = [
  "management",
  "no_management",
  ...MANAGEMENT_PERMISSIONS,
] as const;

export type UserFilters = {
  q: string;
  status: (typeof userStatuses)[number] | null;
  access: ManagementAccess | (typeof MANAGEMENT_PERMISSIONS)[number] | null;
};

type UserFilterProps = {
  filters: UserFilters;
  onChange: (filters: Partial<UserFilters>) => void;
};

export function UserListFilters({ filters, onChange }: UserFilterProps) {
  const { t } = useTranslation();
  const { q, status, access } = filters;

  return (
    <>
      <Field size="sm" className="max-xl:w-56 max-xl:shrink-0">
        <FieldIcon>
          <SearchIcon />
        </FieldIcon>
        <TextField
          aria-label={t("user:search.query")}
          placeholder={t("user:search.query_placeholder")}
          value={q}
          onChange={(event) => onChange({ q: event.target.value })}
        />
      </Field>
      <Field size="sm" className="max-xl:w-40">
        <FieldIcon>
          <CircleUserRoundIcon />
        </FieldIcon>
        <Select
          value={status ?? "all"}
          onValueChange={(value) =>
            onChange({
              status: userStatuses.find((option) => option === value) ?? null,
            })
          }
        >
          <SelectTrigger aria-label={t("user:search.banned")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("user:search.all_statuses")}</SelectItem>
            <SelectItem value="active">{t("user:banned.false")}</SelectItem>
            <SelectItem value="banned">{t("user:banned.true")}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field size="sm" className="max-xl:w-60">
        <FieldIcon>
          <ShieldIcon />
        </FieldIcon>
        <Select
          value={access ?? "all"}
          onValueChange={(value) =>
            onChange({
              access:
                userAccessOptions.find((option) => option === value) ?? null,
            })
          }
        >
          <SelectTrigger aria-label={t("user:permissions._")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {t("user:search.all_permissions")}
            </SelectItem>
            <SelectItem value="management">
              {t("user:search.has_management")}
            </SelectItem>
            <SelectItem value="no_management">
              {t("user:search.no_management")}
            </SelectItem>
            <SelectSeparator />
            {PERMISSION_OPTIONS.filter(({ value }) =>
              userAccessOptions.some((option) => option === value)
            ).map(({ value, key }) => (
              <SelectItem key={value} value={value}>
                {t(`user:permissions.options.${key}._`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </>
  );
}
