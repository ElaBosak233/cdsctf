import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { IdCardIcon, LogInIcon, UserRoundPlusIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { getIdps } from "@/api/idps";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { useEmailGrant } from "@/hooks/use-email-grant";
import { useAuthStore } from "@/storages/auth";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import {
  emailSettingsPath,
  getSafeRedirect,
  rememberIdpRedirect,
  withRedirect,
} from "@/utils/redirect";
import { LoginForm } from "./_blocks/login-form";

export default function Index() {
  const { config } = useConfigStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { status, user } = useAuthStore();
  const { canVerify, isLoading } = useEmailGrant();
  const authenticatedByForm = useRef(false);
  const redirect = getSafeRedirect(searchParams.get("redirect"));
  const registerUrl = withRedirect("/account/register", redirect);

  const getIdpUrl = (idpId: number | undefined, portal: string | null) =>
    portal || withRedirect(`/account/idps/${idpId ?? ""}`, redirect);

  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    if (isLoading) return;

    navigate(canVerify ? emailSettingsPath : redirect, {
      replace: true,
    });
    if (authenticatedByForm.current) return;
    toast.warning(t("account:login.warning.already_logged_in"), {
      id: "login-already",
    });
  }, [canVerify, isLoading, navigate, redirect, status, t, user]);

  const { data: idps = [] } = useQuery({
    queryKey: ["idps"],
    queryFn: getIdps,
    select: (response) => response.idps ?? [],
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <title>{`${t("account:login._")} - ${config?.meta?.title}`}</title>
      <div
        className={cn([
          "flex-1",
          "flex",
          "items-center",
          "justify-center",
          "p-3",
          "sm:p-6",
        ])}
      >
        <Card
          className={cn([
            "p-2",
            "w-full",
            "max-w-200",
            "flex",
            "justify-between",
          ])}
        >
          <div className={cn(["w-full", "md:flex-1/2", "flex", "flex-col"])}>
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
                <LogInIcon />
                {t("account:login._")}
              </div>
              <div className={cn(["text-sm", "text-secondary-foreground"])}>
                {`${t("account:login.continue")} ${config?.meta?.title}`}
              </div>
              <div className={cn(["pt-6"])}>
                <LoginForm
                  onAuthenticated={() => {
                    authenticatedByForm.current = true;
                  }}
                />
              </div>
              <div className={cn(["md:hidden", "flex", "flex-col", "gap-2"])}>
                {config?.auth?.local_registration_enabled && (
                  <Button
                    className={cn(["w-full"])}
                    size={"lg"}
                    variant={"tonal"}
                    icon={<UserRoundPlusIcon />}
                    render={<Link to={registerUrl} />}
                  >
                    {t("account:register.not_yet")}
                  </Button>
                )}
                {idps.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          className={cn(["w-full"])}
                          size={"lg"}
                          variant={"tonal"}
                          icon={<IdCardIcon />}
                        />
                      }
                    >
                      {t("account:idp.third_party")}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className={cn(["min-w-64"])}>
                      {idps.map((idp) => (
                        <DropdownMenuItem
                          key={idp.id}
                          className={cn(["flex", "items-center", "gap-2"])}
                          render={
                            <a
                              href={getIdpUrl(idp.id, idp.portal)}
                              onClick={() => rememberIdpRedirect(redirect)}
                            />
                          }
                        >
                          <Avatar
                            square
                            className={cn(["size-5", "bg-transparent"])}
                            src={
                              idp.avatar_hash &&
                              `/api/media?hash=${idp.avatar_hash}`
                            }
                            fallback={idp.name?.charAt(0)}
                          />
                          {idp.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          </div>
          <Separator
            orientation={"vertical"}
            className={cn(["hidden", "md:block", "h-81", "my-auto"])}
          />
          <div
            className={cn(["hidden", "md:flex", "flex-col", "flex-1/2", "p-6"])}
          >
            <div
              className={cn([
                "flex",
                "flex-col",
                "flex-1",
                "items-center",
                "justify-center",
                "select-none",
              ])}
            >
              <img
                alt={config?.meta?.title || ""}
                decoding={"async"}
                src={"/api/configs/logo"}
                draggable={false}
                className={cn(["drop-shadow-md", "aspect-square", "h-32"])}
              />
              <span className={cn(["mt-4", "text-2xl", "font-semibold"])}>
                {config?.meta?.title}
              </span>
              <span className={cn(["text-sm", "text-secondary-foreground"])}>
                {config?.meta?.description}
              </span>
            </div>
            {config?.auth?.local_registration_enabled && (
              <Button
                className={cn("w-full")}
                size={"lg"}
                variant={"tonal"}
                icon={<UserRoundPlusIcon />}
                render={<Link to={registerUrl} />}
              >
                {t("account:register.not_yet")}
              </Button>
            )}
            {idps.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      className={cn("w-full", "mt-2")}
                      size={"lg"}
                      variant={"tonal"}
                      icon={<IdCardIcon />}
                    />
                  }
                >
                  {t("account:idp.third_party")}
                </DropdownMenuTrigger>
                <DropdownMenuContent className={cn(["min-w-64"])}>
                  {idps.map((idp) => (
                    <DropdownMenuItem
                      key={idp.id}
                      className={cn(["flex", "items-center", "gap-2"])}
                      render={
                        <a
                          href={getIdpUrl(idp.id, idp.portal)}
                          onClick={() => rememberIdpRedirect(redirect)}
                        />
                      }
                    >
                      <Avatar
                        square
                        className={cn(["size-5", "bg-transparent"])}
                        src={
                          idp.avatar_hash &&
                          `/api/media?hash=${idp.avatar_hash}`
                        }
                        fallback={idp.name?.charAt(0)}
                      />
                      {idp.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
