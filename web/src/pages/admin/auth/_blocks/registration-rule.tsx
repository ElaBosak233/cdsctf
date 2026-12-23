import { useQueryClient } from "@tanstack/react-query";
import {
  CirclePauseIcon,
  FingerprintPatternIcon,
  KeyRoundIcon,
  LockKeyholeIcon,
  PowerIcon,
  UserRoundPlusIcon,
} from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { updateConfig } from "@/api/management/configs";
import { updateAdminIdp } from "@/api/management/idps";
import { Form } from "@/components/ui/form";
import { FormActions } from "@/components/ui/form-actions";
import { PageTitle } from "@/components/ui/page-title";
import { Switch } from "@/components/ui/switch";
import { useFormDraft } from "@/hooks/use-form-draft";
import type { IdpView } from "@/models/idp";
import { notifyApiError } from "@/utils/query";
import defaultScript from "../idp_id/_blocks/examples/default.lua?raw";
import { DeleteService } from "./delete-service";
import { ServiceFields } from "./service-fields";

export type MethodStatus = {
  dirty: boolean;
  saving: boolean;
};

export type LoginMethod = {
  key: string;
  name: string;
  idp?: IdpView;
  allow: boolean;
  dirty: boolean;
};

function methodValues(allow: boolean, idp?: IdpView) {
  return {
    enabled: idp?.enabled ?? true,
    allow,
    name: idp?.name ?? "",
    portal: idp?.portal ?? "",
    script: idp ? idp.script || defaultScript : "",
  };
}

export type MethodValues = ReturnType<typeof methodValues>;

interface RegistrationRuleProps {
  method: LoginMethod;
  active: boolean;
  hasDrafts: boolean;
  onStatusChange: (key: string, status: MethodStatus) => void;
  onUpdated: (idp: IdpView) => void;
}

export function RegistrationRule({
  method,
  active,
  hasDrafts,
  onStatusChange,
  onUpdated,
}: RegistrationRuleProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { idp, name, key } = method;
  const [avatarPending, setAvatarPending] = useState(false);
  const saved = methodValues(method.allow, idp);
  const form = useForm({ defaultValues: saved });
  const { dirty, ready, discard, commit, conflict, resetKey } = useFormDraft(
    form,
    saved,
    key
  );
  const { isSubmitting: saving, dirtyFields, defaultValues } = form.formState;
  useLayoutEffect(() => {
    onStatusChange(key, { dirty, saving });
  }, [key, dirty, saving, onStatusChange]);

  // Keep each method's draft, but only mount the selected editor and its lint query.
  if (!active) return null;

  const enabled = form.watch("enabled");
  const allow = form.watch("allow");

  async function save(values: MethodValues) {
    if (!ready || !dirty || saving || avatarPending) return;
    try {
      if (idp) {
        const { idp: updated } = await updateAdminIdp(idp.id, {
          enabled: dirtyFields.enabled ? values.enabled : undefined,
          registration_enabled:
            values.enabled && dirtyFields.allow ? values.allow : undefined,
          name: dirtyFields.name ? values.name.trim() : undefined,
          portal: dirtyFields.portal ? values.portal.trim() || null : undefined,
          script: dirtyFields.script ? values.script : undefined,
        });
        commit(methodValues(updated.registration_enabled, updated));
        onUpdated(updated);
        client.setQueryData(["admin", "idp", idp.id], updated);
        void client.invalidateQueries({ queryKey: ["idps"] });
        void client.invalidateQueries({ queryKey: ["idp", idp.id] });
        toast.success(t("admin:auth.saved", { name: updated.name }));
      } else {
        const response = await updateConfig({
          auth: { local_registration_enabled: values.allow },
        });
        commit(methodValues(response.config.auth.local_registration_enabled));
        client.setQueryData(["admin", "config"], response);
        void client.invalidateQueries({ queryKey: ["configs"] });
        toast.success(t("admin:auth.saved", { name }));
      }
    } catch (error) {
      await notifyApiError(error);
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-8 md:col-start-2 md:row-span-2 md:row-start-1 lg:px-12 lg:py-9">
      <Form {...form}>
        <form
          autoComplete="off"
          onSubmit={form.handleSubmit(save)}
          className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6"
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
            <PageTitle
              icon={idp ? <FingerprintPatternIcon /> : <KeyRoundIcon />}
            >
              {name}
            </PageTitle>
            {idp ? (
              <DeleteService idp={idp} disabled={saving || avatarPending} />
            ) : (
              <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
                <LockKeyholeIcon className="size-3.5" />
                {t("admin:auth.always_on")}
              </span>
            )}
          </header>
          <div
            inert={!ready || saving}
            className="flex min-w-0 flex-1 flex-col gap-6"
          >
            {idp && (
              <div className="flex items-center justify-between gap-5">
                <div>
                  <label
                    htmlFor="enable-service"
                    className="flex w-fit cursor-pointer items-center gap-2 font-medium text-sm"
                  >
                    <PowerIcon className="size-4 shrink-0 text-muted-foreground" />
                    {t("admin:auth.enable_service")}
                  </label>
                  <p
                    id="service-help"
                    className="mt-1 pl-6 text-muted-foreground text-sm"
                  >
                    {t("admin:auth.service_help")}
                  </p>
                </div>
                <Switch
                  id="enable-service"
                  aria-describedby="service-help"
                  checked={enabled}
                  onCheckedChange={(checked) => {
                    form.setValue("enabled", checked, { shouldDirty: true });
                    if (!checked) {
                      form.setValue(
                        "allow",
                        defaultValues?.allow ?? method.allow,
                        { shouldDirty: true }
                      );
                    }
                  }}
                />
              </div>
            )}
            {enabled ? (
              <div className="flex items-center justify-between gap-5">
                <div>
                  <label
                    htmlFor="allow-registration"
                    className="flex w-fit cursor-pointer items-center gap-2 font-medium text-sm"
                  >
                    <UserRoundPlusIcon className="size-4 shrink-0 text-muted-foreground" />
                    {t("admin:auth.allow")}
                  </label>
                  <p
                    id="registration-help"
                    className="mt-1 pl-6 text-muted-foreground text-sm"
                  >
                    {t(idp ? "admin:auth.idp_help" : "admin:auth.local_help")}
                  </p>
                </div>
                <Switch
                  id="allow-registration"
                  aria-describedby="registration-help"
                  checked={allow}
                  onCheckedChange={(checked) =>
                    form.setValue("allow", checked, { shouldDirty: true })
                  }
                />
              </div>
            ) : (
              <p className="flex items-start gap-3 rounded-lg bg-muted/50 p-4 text-muted-foreground text-sm">
                <CirclePauseIcon className="size-5 shrink-0" />
                {t("admin:auth.inactive_help")}
              </p>
            )}
            {idp && (
              <ServiceFields
                idp={idp}
                resetKey={resetKey}
                avatarPending={avatarPending}
                setAvatarPending={setAvatarPending}
              />
            )}
          </div>
          <FormActions
            dirty={dirty}
            guard={hasDrafts || dirty}
            pending={saving}
            disabled={!ready || avatarPending}
            conflict={conflict}
            confirmDiscard={dirtyFields.script}
            onDiscard={discard}
          />
        </form>
      </Form>
    </div>
  );
}
