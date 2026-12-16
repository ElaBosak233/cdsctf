import { UserRoundPlusIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router";

import { Card } from "@/components/ui/card";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { RegisterForm } from "./_blocks/register-form";

export default function Index() {
  const configStore = useConfigStore();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  if (configStore.config?.auth?.local_registration_enabled === false) {
    return (
      <Navigate
        replace
        to={{ pathname: "/account/login", search: params.toString() }}
      />
    );
  }

  return (
    <>
      <title>{`${t("account:register._")} - ${configStore?.config?.meta?.title}`}</title>
      <div className={cn(["flex-1", "flex", "items-center", "justify-center"])}>
        <Card className={cn(["p-2", "w-200", "flex", "justify-between"])}>
          <div className={cn(["flex-1/2", "flex", "flex-col"])}>
            <div className={cn(["flex", "flex-col", "space-y-1.5", "p-6"])}>
              <div
                className={cn([
                  "text-2xl",
                  "font-semibold",
                  "leading-none",
                  "tracking-tight",
                  "flex",
                  "gap-2",
                  "items-center",
                ])}
              >
                <UserRoundPlusIcon />
                {t("account:register._")}
              </div>
              <div className={cn(["text-sm", "text-secondary-foreground"])}>
                {t("account:register.continue", {
                  title: configStore?.config?.meta?.title,
                })}
              </div>
              <div className={cn(["pt-6"])}>
                <RegisterForm />
              </div>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
