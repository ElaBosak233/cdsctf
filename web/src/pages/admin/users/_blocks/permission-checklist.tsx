import { useTranslation } from "react-i18next";
import { CheckboxOption } from "@/components/ui/checkbox";
import { OptionalMark } from "@/components/ui/label";
import { PERMISSION_OPTIONS, type Permission } from "@/models/user";

interface PermissionChecklistProps {
  value: Permission[];
  onChange: (value: Permission[]) => void;
}

function PermissionChecklist({ value, onChange }: PermissionChecklistProps) {
  const { t } = useTranslation();

  function togglePermission(permission: Permission, checked: boolean) {
    const next = checked
      ? [...new Set([...value, permission])]
      : value.filter((current) => current !== permission);
    onChange(next.sort());
  }

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 font-medium text-sm">
        {t("user:form.permissions._")}
        <OptionalMark />
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {PERMISSION_OPTIONS.map(({ value: permission, key }) => (
          <CheckboxOption
            key={permission}
            id={`permission-${key}`}
            checked={value.includes(permission)}
            onCheckedChange={(checked) => togglePermission(permission, checked)}
            aria-label={t(`user:permissions.options.${key}._`)}
            description={t(`user:permissions.options.${key}.description`)}
          >
            {t(`user:permissions.options.${key}._`)}
          </CheckboxOption>
        ))}
      </div>
    </fieldset>
  );
}

export { PermissionChecklist };
