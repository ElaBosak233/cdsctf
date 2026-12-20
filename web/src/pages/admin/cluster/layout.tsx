import {
  BoxesIcon,
  ChevronRightIcon,
  LayoutDashboardIcon,
  NetworkIcon,
  RouteIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation } from "react-router";
import { useClusterAccess, useClusterOverview } from "@/api/management/cluster";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import { Sidebar } from "@/components/ui/sidebar";
import { cn } from "@/utils";

export default function Layout() {
  const { t } = useTranslation("cluster");
  const { pathname } = useLocation();
  const path = pathname.replace(/\/$/, "");
  // The overview page already polls this query while it is mounted.
  const { data } = useClusterOverview(path !== "/admin/cluster");
  const { data: access } = useClusterAccess();
  const traffic = access?.traffic;
  const counts = data?.instances;
  const options = [
    {
      link: "/admin/cluster",
      name: t("nav.overview"),
      icon: <LayoutDashboardIcon />,
      summary:
        data?.nodes_status === "available"
          ? t("nav.nodes", { total: data.nodes.length })
          : null,
    },
    {
      link: "/admin/cluster/instances",
      name: t("nav.instances"),
      icon: <BoxesIcon />,
      summary: counts
        ? t("nav.active", {
            total: counts.active,
            abnormal: counts.unhealthy + counts.unknown,
          })
        : null,
    },
    {
      link: "/admin/cluster/access",
      name: t("access.title"),
      icon: <RouteIcon />,
      summary: traffic ? t(`traffic.${traffic}`) : null,
    },
    {
      link: "/admin/cluster/network",
      name: t("network.title"),
      icon: <ShieldCheckIcon />,
    },
  ];

  function navigation(compact: boolean) {
    return options.map(({ link, icon, name, summary }) => {
      const active = path === link;
      return (
        <Button
          key={link}
          size="sm"
          render={<Link to={link} aria-current={active ? "page" : undefined} />}
          variant={active ? "tonal" : "ghost"}
          className={cn(
            "shrink-0",
            compact
              ? "max-sm:gap-1 max-sm:px-2 max-[360px]:[&_svg]:hidden"
              : "h-auto w-full justify-start gap-3 p-3 text-left"
          )}
        >
          {compact ? (
            icon
          ) : (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10">
              {icon}
            </span>
          )}
          <span className="min-w-0 flex-1">
            {name}
            {!compact && summary && (
              <span className="mt-1 block wrap-anywhere text-wrap font-normal text-muted-foreground text-xs">
                {summary}
              </span>
            )}
          </span>
          {!compact && active && <ChevronRightIcon />}
        </Button>
      );
    });
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
      <ScrollableNav
        className="lg:hidden"
        contentClassName="max-sm:gap-1 max-sm:px-2"
      >
        {navigation(true)}
      </ScrollableNav>
      <Sidebar
        collapsible="none"
        className="sticky top-16 hidden h-(--app-content-height) w-64 shrink-0 flex-col gap-1 border-r bg-card/30 px-4 py-5 lg:flex"
      >
        <PageTitle
          as="h2"
          compact
          className="mb-3 shrink-0"
          icon={<NetworkIcon />}
        >
          {t("_")}
        </PageTitle>
        <nav aria-label={t("_")} className="flex flex-col gap-1">
          {navigation(false)}
        </nav>
      </Sidebar>
      <Card className="flex min-h-0 min-w-0 flex-1 flex-col rounded-none border-0 shadow-none">
        <Outlet />
      </Card>
    </div>
  );
}
