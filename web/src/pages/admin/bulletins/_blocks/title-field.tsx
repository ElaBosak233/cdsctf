import { TypeIcon } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { TextField } from "@/components/ui/text-field";

export function BulletinTitleField({ size }: { size: "sm" | "md" }) {
  const { t } = useTranslation();
  const { control } = useFormContext<{ title: string }>();

  return (
    <FormField
      control={control}
      name="title"
      rules={{
        validate: (title) => !!title.trim() || t("common:validation.required"),
      }}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("bulletin:editor.title")}</FormLabel>
          <Field size={size}>
            <FieldIcon>
              <TypeIcon />
            </FieldIcon>
            <FormControl>
              <TextField {...field} maxLength={200} />
            </FormControl>
          </Field>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
