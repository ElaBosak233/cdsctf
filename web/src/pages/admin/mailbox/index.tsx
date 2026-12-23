import { zodResolver } from "@hookform/resolvers/zod";
import {
  EthernetPortIcon,
  KeyRoundIcon,
  ListFilterIcon,
  MailCheckIcon,
  PowerIcon,
  ServerIcon,
  ShieldCheckIcon,
  UserRoundIcon,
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
import { TagsField } from "@/components/ui/tags-field";
import { TextField } from "@/components/ui/text-field";
import type { AdminConfig } from "@/models/config";
import { cn } from "@/utils";
import { isEmailDomainRule, splitEmailDomainRules } from "@/utils/email-domain";
import { ConfigForm } from "../_blocks/config-form";

function mailboxFormValues(email?: AdminConfig["email"]) {
  return {
    enabled: email?.enabled ?? false,
    host: email?.host ?? "",
    port: email?.port ?? 0,
    tls: email?.tls ?? "none",
    username: email?.username ?? "",
    domainInput: "",
    password: "",
    whitelist: [...new Set(email?.whitelist)],
  };
}

function domainRules(rules: string[]) {
  return [
    ...new Set(rules.map((rule) => rule.trim().toLowerCase()).filter(Boolean)),
  ];
}

export default function Index() {
  const { t } = useTranslation();

  const required = t("common:validation.required");
  const formSchema = z
    .object({
      enabled: z.boolean(),
      host: z.string(),
      port: z.number({ error: required }).min(0).max(65535),
      tls: z.enum(["starttls", "tls", "none"]),
      username: z.string(),
      password: z.string(),
      domainInput: z.string(),
      whitelist: z.array(z.string()),
    })
    .superRefine((values, context) => {
      if (values.enabled) {
        for (const field of ["host", "username"] as const) {
          if (!values[field].trim()) {
            context.addIssue({
              code: "custom",
              path: [field],
              message: required,
            });
          }
        }
      }
      if (
        !domainRules([...values.whitelist, values.domainInput]).every(
          isEmailDomainRule
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["whitelist"],
          message: t("admin:mailbox.form.whitelist.invalid"),
        });
      }
    });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: mailboxFormValues(),
  });
  const domainInput = form.watch("domainInput");

  return (
    <ConfigForm
      form={form}
      title={t("admin:mailbox._")}
      icon={<MailCheckIcon />}
      success={t("admin:mailbox.actions.update.success")}
      toValues={(config) => mailboxFormValues(config.email)}
      toRequest={({ password, domainInput, whitelist, ...email }) => ({
        email: {
          ...email,
          whitelist: domainRules([...whitelist, domainInput]),
          password: password || undefined,
        },
      })}
    >
      <FormField
        control={form.control}
        name={"enabled"}
        render={({ field }) => (
          <FormItem className={cn(["w-full"])}>
            <FormLabel>{t("admin:mailbox.form.enabled._")}</FormLabel>
            <Field>
              <FieldIcon>
                <PowerIcon />
              </FieldIcon>
              <Select
                onValueChange={(value) => {
                  field.onChange(value === "true");
                  if (
                    value === "false" &&
                    !formSchema.shape.port.safeParse(form.getValues("port"))
                      .success
                  ) {
                    form.resetField("port");
                  }
                }}
                value={String(field.value)}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="true">
                    {t("admin:mailbox.enabled.true")}
                  </SelectItem>
                  <SelectItem value="false">
                    {t("admin:mailbox.enabled.false")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <FormDescription>
              {t(
                field.value
                  ? "admin:mailbox.form.enabled.description.enabled"
                  : "admin:mailbox.form.enabled.description.disabled"
              )}
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />

      {form.watch("enabled") && (
        <>
          <div className={cn(["flex", "flex-col", "gap-3", "sm:flex-row"])}>
            <FormField
              control={form.control}
              name={"host"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>{t("admin:mailbox.form.host._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <ServerIcon />
                    </FieldIcon>
                    <FormControl>
                      <TextField
                        {...field}
                        placeholder={t("admin:mailbox.form.host.placeholder")}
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
              name={"port"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>{t("admin:mailbox.form.port._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <EthernetPortIcon />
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

            <FormField
              control={form.control}
              name={"tls"}
              render={({ field }) => (
                <FormItem className={cn(["w-full"])}>
                  <FormLabel>{t("admin:mailbox.form.tls._")}</FormLabel>
                  <Field>
                    <FieldIcon>
                      <ShieldCheckIcon />
                    </FieldIcon>
                    <Select
                      onValueChange={field.onChange}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="tls">
                          {t("admin:mailbox.tls.tls")}
                        </SelectItem>
                        <SelectItem value="starttls">
                          {t("admin:mailbox.tls.starttls")}
                        </SelectItem>
                        <SelectItem value="none">
                          {t("admin:mailbox.tls.none")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name={"username"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel>{t("admin:mailbox.form.username._")}</FormLabel>
                <Field>
                  <FieldIcon>
                    <UserRoundIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      placeholder={t("admin:mailbox.form.username.placeholder")}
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
            name={"password"}
            render={({ field }) => (
              <FormItem className={cn(["w-full"])}>
                <FormLabel optional>
                  {t("admin:mailbox.form.password._")}
                </FormLabel>
                <Field>
                  <FieldIcon>
                    <KeyRoundIcon />
                  </FieldIcon>
                  <FormControl>
                    <TextField
                      {...field}
                      type="password"
                      autoComplete="new-password"
                    />
                  </FormControl>
                </Field>
                <FormDescription>
                  {t("admin:mailbox.form.password.description")}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </>
      )}

      <FormField
        control={form.control}
        name="whitelist"
        render={({ field }) => (
          <FormItem className="w-full">
            <FormLabel optional>
              {t("admin:mailbox.form.whitelist._")}
            </FormLabel>
            <Field>
              <FieldIcon className="h-auto self-stretch">
                <ListFilterIcon aria-hidden="true" />
              </FieldIcon>
              <FormControl>
                <TagsField
                  value={field.value}
                  onValueChange={(rules) => field.onChange(domainRules(rules))}
                  inputValue={domainInput}
                  onInputValueChange={(value) =>
                    form.setValue("domainInput", value, {
                      shouldDirty: true,
                    })
                  }
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  parsePaste={splitEmailDomainRules}
                  commitOnBlur
                  placeholder="example.edu"
                />
              </FormControl>
            </Field>
            <FormDescription>
              {t("admin:mailbox.form.whitelist.description")}
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </ConfigForm>
  );
}
