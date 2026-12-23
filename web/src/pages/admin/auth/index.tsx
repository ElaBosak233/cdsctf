import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOutlet, useSearchParams } from "react-router";
import { getConfigs } from "@/api/management/configs";
import { getAdminIdps } from "@/api/management/idps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import type { IdpView } from "@/models/idp";
import { useConfigStore } from "@/storages/config";
import { BasicGrantSettings } from "./_blocks/basic-grant-settings";
import { CreateDialog } from "./_blocks/create-dialog";
import { MethodSelector } from "./_blocks/login-methods";
import {
  type LoginMethod,
  type MethodStatus,
  RegistrationRule,
} from "./_blocks/registration-rule";

export default function Index() {
  return useOutlet() ?? <LoginMethods />;
}

function LoginMethods() {
  const { t } = useTranslation();
  const title = useConfigStore((state) => state.config?.meta?.title);
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<Record<string, MethodStatus>>({});
  const reportStatus = useCallback((key: string, next: MethodStatus) => {
    setStatus((previous) => {
      if (!previous[key] && !next.dirty && !next.saving) return previous;
      return { ...previous, [key]: next };
    });
  }, []);
  const client = useQueryClient();
  const configQuery = useQuery({
    queryKey: ["admin", "config"],
    queryFn: getConfigs,
    select: (response) => response.config,
  });
  const idpsQuery = useQuery({
    queryKey: ["admin", "idps"],
    queryFn: getAdminIdps,
    select: (response) => response.idps,
  });

  if (
    (configQuery.isError && !configQuery.data) ||
    (idpsQuery.isError && !idpsQuery.data)
  ) {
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
    return {
      key,
      idp,
      name: idp?.name ?? t("admin:auth.local"),
      allow: idp?.registration_enabled ?? local_registration_enabled,
      dirty: status[key]?.dirty ?? false,
    };
  }
  const local = method();
  const methods = [local, ...idps.map(method)];
  const selected =
    methods.find((item) => item.key === params.get("idp")) ?? local;

  const hasDrafts = methods.some((method) => method.dirty);
  const saving = methods.some((method) => status[method.key]?.saving);

  function select(key: string) {
    setParams(key === "local" ? {} : { idp: key }, { replace: true });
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
          disabled={saving}
          onSelect={select}
          onAdd={() => setCreating(true)}
        />
        {methods.map((method) => (
          <RegistrationRule
            key={method.key}
            method={method}
            active={selected.key === method.key}
            hasDrafts={hasDrafts}
            onStatusChange={reportStatus}
            onUpdated={cacheIdp}
          />
        ))}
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
