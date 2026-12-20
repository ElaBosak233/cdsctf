import { useQuery } from "@tanstack/react-query";
import { LockIcon, MailIcon, UserRoundIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useParams } from "react-router";
import { getUser } from "@/api/management/users/user_id";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import { Sidebar } from "@/components/ui/sidebar";
import { useSharedRefresh } from "@/hooks/use-refresh";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { parseRouteNumericId } from "@/utils/query";
import { Context, userKey } from "./context";

export default function Layout() {
  const { t } = useTranslation();

  const location = useLocation();
  const pathname = location.pathname;
  const configStore = useConfigStore();
  const { user_id } = useParams<{ user_id: string }>();
  const userId = parseRouteNumericId(user_id);
  const {
    data: user,
    isPending,
    refetch,
  } = useQuery({
    queryKey: userKey(userId),
    queryFn: async () => {
      const res = await getUser({ id: userId! });
      return res.user;
    },
    enabled: userId != null,
  });

  useSharedRefresh(refetch, userId != null);

  const options = useMemo(() => {
    return [
      {
        link: `/admin/users/${user_id}`,
        name: t("user:edit.info"),
        icon: <UserRoundIcon />,
      },
      {
        link: `/admin/users/${user_id}/emails`,
        name: t("user:edit.email"),
        icon: <MailIcon />,
      },
      {
        link: `/admin/users/${user_id}/password`,
        name: t("user:edit.password"),
        icon: <LockIcon />,
      },
    ];
  }, [user_id, t]);

  return (
    <>
      <title>{`${user?.name} - ${configStore?.config?.meta?.title}`}</title>
      <Context.Provider value={{ user }}>
        <div
          className={cn([
            "flex",
            "flex-col",
            "xl:flex-row",
            "xl:min-h-(--app-content-height)",
            "flex-1",
            "min-h-0",
            "xl:items-stretch",
          ])}
        >
          <ScrollableNav className={cn(["xl:hidden"])}>
            {options?.map((option) => (
              <Button
                key={option.link}
                icon={option?.icon}
                variant={pathname === option?.link ? "tonal" : "ghost"}
                size="sm"
                className={cn(["shrink-0"])}
                render={<Link to={option?.link} />}
              >
                {option?.name}
              </Button>
            ))}
          </ScrollableNav>
          <Sidebar
            collapsible="none"
            className={cn([
              "hidden",
              "xl:flex",
              "xl:sticky",
              "xl:top-16",
              "xl:left-auto",
              "xl:z-auto",
              "xl:h-(--app-content-height)",
              "xl:w-64",
              "xl:shrink-0",
              "xl:flex-col",
              "xl:border-r",
              "xl:bg-card/30",
              "xl:backdrop-blur-sm",
              "py-6",
              "px-4",
              "gap-4",
              "my-6",
              "mx-4",
              "xl:my-0",
              "xl:mx-0",
            ])}
          >
            <PageTitle
              as="h2"
              compact
              className="shrink-0"
              icon={<UserRoundIcon />}
            >
              {t("user:edit._")}
            </PageTitle>
            <nav className={cn(["flex", "flex-col", "gap-1"])}>
              {options?.map((option) => (
                <Button
                  key={option.link}
                  icon={option?.icon}
                  variant={pathname === option?.link ? "tonal" : "ghost"}
                  className={cn(["justify-start"])}
                  render={<Link to={option?.link} />}
                >
                  {option?.name}
                </Button>
              ))}
            </nav>
          </Sidebar>
          <Card
            className={cn([
              "flex-1",
              "min-w-0",
              "min-h-0",
              "p-4",
              "sm:p-6",
              "xl:p-10",
              "border-y-0",
              "rounded-none",
              "flex",
              "flex-col",
              "xl:rounded-l-none",
            ])}
          >
            {user ? (
              <Outlet key={user.id} />
            ) : isPending && userId != null ? (
              <div className="relative min-h-32 flex-1" aria-busy="true">
                <LoadingOverlay loading />
              </div>
            ) : (
              <div className="m-auto space-y-4 text-center">
                <p role="alert">{t("common:errors.default.title")}</p>
                {userId != null && (
                  <Button variant="outline" onClick={() => void refetch()}>
                    {t("common:actions.refresh")}
                  </Button>
                )}
              </div>
            )}
          </Card>
        </div>
      </Context.Provider>
    </>
  );
}
