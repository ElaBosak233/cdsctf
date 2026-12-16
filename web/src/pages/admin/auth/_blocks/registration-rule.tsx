import {
  CirclePauseIcon,
  InfoIcon,
  LockKeyholeIcon,
  PencilIcon,
  PowerIcon,
  SaveIcon,
  Settings2Icon,
  UserRoundPlusIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { IdpView } from "@/models/idp";
import { DeleteService } from "./delete-service";

export type RegistrationDraft = {
  enabled: boolean;
  allow: boolean;
};

export type LoginMethod = {
  key: string;
  name: string;
  idp?: IdpView;
  draft: RegistrationDraft;
  dirty: boolean;
};

interface RegistrationRuleProps {
  method: LoginMethod;
  saving: boolean;
  onChange: (draft: RegistrationDraft) => void;
  onSave: () => void;
}

export function RegistrationRule({
  method,
  saving,
  onChange,
  onSave,
}: RegistrationRuleProps) {
  const { t } = useTranslation();
  const { idp, name, dirty, draft } = method;
  const inactive = !draft.enabled;

  return (
    <div className="flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-8 md:col-start-2 md:row-span-2 md:row-start-1 lg:px-12 lg:py-9">
      <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
          <h1 className="min-w-0 wrap-anywhere font-semibold text-lg">
            {name}
          </h1>
          {idp ? (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                icon={<Settings2Icon />}
                render={<Link to={`/admin/auth/${idp.id}`} />}
              >
                {t("admin:auth.configure")}
              </Button>
              <DeleteService key={idp.id} idp={idp} disabled={saving} />
            </div>
          ) : (
            <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <LockKeyholeIcon className="size-3.5" />
              {t("admin:auth.always_on")}
            </span>
          )}
        </header>
        {idp && (
          <div className="flex items-center justify-between gap-5 border-b py-6">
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
              disabled={saving}
              checked={draft.enabled}
              onCheckedChange={(enabled) => onChange({ ...draft, enabled })}
            />
          </div>
        )}
        {!inactive && (
          <div className="flex items-center justify-between gap-5 border-b py-6">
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
              disabled={saving}
              checked={draft.allow}
              onCheckedChange={(allow) => onChange({ ...draft, allow })}
            />
          </div>
        )}
        {inactive && (
          <p className="mt-6 flex items-start gap-3 rounded-lg bg-muted/50 p-4 text-muted-foreground text-sm">
            <CirclePauseIcon className="size-5 shrink-0" />
            {t("admin:auth.inactive_help")}
          </p>
        )}
        <div className="flex-1" />
        <footer className="mt-7 flex flex-col gap-3 border-t pt-5">
          <p
            role="status"
            className="flex items-center gap-2 text-muted-foreground text-sm"
          >
            {dirty ? (
              <PencilIcon className="size-4" />
            ) : (
              <InfoIcon className="size-4" />
            )}
            {t(dirty ? "admin:auth.unsaved" : "admin:auth.method_only")}
          </p>
          <Button
            variant="solid"
            size="lg"
            icon={<SaveIcon />}
            onClick={onSave}
            disabled={!dirty}
            loading={saving}
          >
            {t("common:actions.save")}
          </Button>
        </footer>
      </section>
    </div>
  );
}
