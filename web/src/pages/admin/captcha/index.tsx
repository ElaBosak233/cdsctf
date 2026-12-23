import { zodResolver } from "@hookform/resolvers/zod";
import {
  BotIcon,
  ClockIcon,
  KeyIcon,
  LinkIcon,
  LockIcon,
  LockKeyholeIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { NumberField } from "@/components/ui/number-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import type { AdminConfig } from "@/models/config";
import { cn } from "@/utils";
import { ConfigForm } from "../_blocks/config-form";

function captchaFormValues(captcha?: AdminConfig["captcha"]) {
  return {
    provider: captcha?.provider ?? "none",
    difficulty: captcha?.difficulty ?? 2,
    turnstile: {
      url: captcha?.turnstile?.url ?? "",
      site_key: captcha?.turnstile?.site_key ?? "",
      secret_key: captcha?.turnstile?.secret_key ?? "",
    },
  };
}

export default function Index() {
  const { t } = useTranslation();

  const required = t("common:validation.required");
  const formSchema = z
    .object({
      provider: z.enum(["none", "pow", "image", "turnstile"]),
      difficulty: z.number({ error: required }).nonnegative(),
      turnstile: z.object({
        url: z.string(),
        site_key: z.string(),
        secret_key: z.string(),
      }),
    })
    .superRefine(({ provider, turnstile }, context) => {
      if (provider !== "turnstile") return;
      for (const field of ["url", "site_key", "secret_key"] as const) {
        if (!turnstile[field].trim()) {
          context.addIssue({
            code: "custom",
            path: ["turnstile", field],
            message: required,
          });
        }
      }
    });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: captchaFormValues(),
  });

  return (
    <ConfigForm
      form={form}
      title={t("admin:captcha._")}
      icon={<BotIcon />}
      success={t("admin:captcha.actions.update.success")}
      toValues={(config) => captchaFormValues(config.captcha)}
      toRequest={(captcha) => ({ captcha })}
    >
      <div className={cn(["flex", "flex-col", "gap-3", "sm:flex-row"])}>
        <FormField
          control={form.control}
          name={"provider"}
          render={({ field }) => (
            <FormItem className={cn(["w-full"])}>
              <FormLabel>{t("admin:captcha.form.provider._")}</FormLabel>
              <FormDescription>
                {t("admin:captcha.form.provider.description")}
              </FormDescription>
              <Field>
                <FieldIcon>
                  <LockIcon />
                </FieldIcon>
                <Select
                  {...field}
                  onValueChange={(value) => {
                    field.onChange(value);
                    if (
                      value !== "image" &&
                      value !== "pow" &&
                      !formSchema.shape.difficulty.safeParse(
                        form.getValues("difficulty")
                      ).success
                    ) {
                      form.resetField("difficulty");
                    }
                  }}
                  value={field.value}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">
                      {t("admin:captcha.provider.none")}
                    </SelectItem>
                    <SelectItem value="pow">
                      {t("admin:captcha.provider.pow")}
                    </SelectItem>
                    <SelectItem value="image">
                      {t("admin:captcha.provider.image")}
                    </SelectItem>
                    <SelectItem value="turnstile">
                      {t("admin:captcha.provider.turnstile")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <FormMessage />
            </FormItem>
          )}
        />
        {["image", "pow"].includes(form.watch("provider") ?? "") && (
          <FormField
            control={form.control}
            name={"difficulty"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("admin:captcha.form.difficulty._")}</FormLabel>
                <FormDescription>
                  {t("admin:captcha.form.difficulty.description")}
                </FormDescription>
                <Field>
                  <FieldIcon>
                    <ClockIcon />
                  </FieldIcon>
                  <FormControl>
                    <NumberField
                      value={field.value}
                      onValueChange={(value) => field.onChange(value)}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
      </div>
      {form.watch("provider") === "turnstile" && (
        <>
          <FormField
            control={form.control}
            name={"turnstile.url"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("admin:captcha.form.turnstile.url._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <LinkIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      value={field.value || ""}
                      onChange={field.onChange}
                    />
                  </FormControl>
                </Field>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className={cn(["flex", "flex-col", "gap-3", "sm:flex-row"])}>
            <FormField
              control={form.control}
              name={"turnstile.site_key"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>
                    {t("admin:captcha.form.turnstile.site_key._")}
                  </FormLabel>
                  <Field>
                    <FieldIcon>
                      <KeyIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        {...field}
                        value={field.value || ""}
                        onChange={field.onChange}
                      />
                    </FormControl>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name={"turnstile.secret_key"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>
                    {t("admin:captcha.form.turnstile.secret_key._")}
                  </FormLabel>
                  <Field>
                    <FieldIcon>
                      <LockKeyholeIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        {...field}
                        type="password"
                        autoComplete="new-password"
                        value={field.value || ""}
                        onChange={field.onChange}
                      />
                    </FormControl>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </>
      )}
    </ConfigForm>
  );
}
