import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOutlet, useSearchParams } from "react-router";
import { toast } from "sonner";
import { getConfigs, updateConfig } from "@/api/management/configs";
import { getAdminIdps, updateAdminIdp } from "@/api/management/idps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import type { IdpView } from "@/models/idp";
import { useConfigStore } from "@/storages/config";
import { notifyApiError } from "@/utils/query";
import { BasicGrantSettings } from "./_blocks/basic-grant-settings";
import { CreateDialog } from "./_blocks/create-dialog";
import { MethodSelector } from "./_blocks/login-methods";
import {
  type LoginMethod,
  type RegistrationDraft,
  RegistrationRule,
} from "./_blocks/registration-rule";

export default function Index() {
  const { t } = useTranslation();
  const title = useConfigStore((state) => state.config?.meta?.title);
  const outlet = useOutlet();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<
    Record<string, RegistrationDraft | undefined>
  >({});
  const client = useQueryClient();
  const configQuery = useQuery({
    queryKey: ["admin", "config"],
    queryFn: getConfigs,
    select: (response) => response.config,
    enabled: !outlet,
  });
  const idpsQuery = useQuery({
    queryKey: ["admin", "idps"],
    queryFn: getAdminIdps,
    select: (response) => response.idps,
    enabled: !outlet,
  });

  if (outlet) return outlet;
  if (configQuery.isError || idpsQuery.isError) {
    return (
      <div className="m-auto space-y-4 text-center">
        <p>{t("common:errors.default.title")}</p>
        <Button
          variant="outline"
          icon={<RefreshCwIcon />}
          onClick={() => {
            void configQuery.refetch();
            void idpsQuery.refetch();
          }}
        >
          {t("common:actions.refresh")}
        </Button>
      </div>
    );
  }
  const config = configQuery.data;
  const idps = idpsQuery.data;
  if (!config || !idps)
    return (
      <div className="relative flex-1">
        <LoadingOverlay loading />
      </div>
    );

  const { local_registration_enabled, basic_grant_policy } = config.auth;
  function method(idp?: IdpView): LoginMethod {
    const key = idp ? String(idp.id) : "local";
    const enabled = idp?.enabled ?? true;
    const allow = idp?.registration_enabled ?? local_registration_enabled;
    const draft = drafts[key] ?? { enabled, allow };
    return {
      key,
      idp,
      name: idp?.name ?? t("admin:auth.local"),
      draft,
      dirty:
        draft.enabled !== enabled || (draft.enabled && draft.allow !== allow),
    };
  }
  const local = method();
  const methods = [local, ...idps.map(method)];
  const selected =
    methods.find((item) => item.key === params.get("idp")) ?? local;

  function select(key: string) {
    setParams(key === "local" ? {} : { idp: key }, { replace: true });
  }

  function edit(draft?: RegistrationDraft) {
    setDrafts((current) => ({ ...current, [selected.key]: draft }));
  }

  function cacheIdp(idp: IdpView) {
    client.setQueryData<{ idps: IdpView[] }>(["admin", "idps"], (previous) => {
      const list = previous?.idps ?? [];
      return {
        idps: list.some((item) => item.id === idp.id)
          ? list.map((item) => (item.id === idp.id ? idp : item))
          : [...list, idp],
      };
    });
  }

  async function save() {
    if (!selected.dirty) return;
    setSaving(true);
    try {
      if (selected.idp) {
        const { draft, idp: current } = selected;
        const { idp } = await updateAdminIdp(current.id, {
          enabled:
            draft.enabled !== current.enabled ? draft.enabled : undefined,
          registration_enabled:
            draft.enabled && draft.allow !== current.registration_enabled
              ? draft.allow
              : undefined,
        });
        cacheIdp(idp);
        client.setQueryData(["admin", "idp", idp.id], idp);
        void client.invalidateQueries({ queryKey: ["idps"] });
        void client.invalidateQueries({ queryKey: ["idp", idp.id] });
      } else {
        const response = await updateConfig({
          auth: { local_registration_enabled: selected.draft.allow },
        });
        client.setQueryData(["admin", "config"], response);
        void client.invalidateQueries({ queryKey: ["configs"] });
      }
      edit();
      toast.success(t("admin:auth.saved", { name: selected.name }));
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <title>{`${t("admin:auth._")} - ${title}`}</title>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <CreateDialog
            onCreated={(idp) => {
              cacheIdp(idp);
              setCreating(false);
              select(String(idp.id));
            }}
          />
        </DialogContent>
      </Dialog>
      <div className="grid min-w-0 flex-1 grid-cols-1 grid-rows-[auto_1fr_auto] md:grid-cols-[16rem_minmax(0,1fr)] md:grid-rows-[1fr_auto] lg:grid-cols-[18rem_minmax(0,1fr)]">
        <MethodSelector
          methods={methods}
          selected={selected.key}
          onSelect={select}
          onAdd={() => setCreating(true)}
        />
        <RegistrationRule
          method={selected}
          saving={saving}
          onChange={edit}
          onSave={save}
        />
        <BasicGrantSettings
          policy={basic_grant_policy}
          emailEnabled={config.email?.enabled === true}
          hasOpenProvider={idps.some(
            (idp) => idp.enabled && idp.registration_enabled
          )}
          disabled={saving}
        />
      </div>
    </>
  );
}
