import { WrenchIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { hasAnyPermission, MANAGEMENT_PERMISSIONS } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { cn } from "@/utils";
import { Appearance } from "./apperance";
import { AuthSection } from "./auth-section";
import { Context } from "./context";
import { HighlightBanner } from "./highlight-banner";
import { MobileTab } from "./m-tab";
import { TabSection } from "./tab-section";
import { Title } from "./title";

function Navbar() {
  const { t } = useTranslation();
  const { status, user } = useAuthStore();
  const location = useLocation();
  const pathname = location.pathname;
  const { game_id } = useParams<{ game_id?: string }>();

  const mode = useMemo(() => {
    if (pathname.startsWith("/games") && game_id) {
      return "game";
    }
    return "default";
  }, [pathname, game_id]);

  return (
    <Context.Provider value={{ mode }}>
      <header
        className={cn([
          "sticky",
          "top-0",
          "h-16",
          "bg-card/80",
          "backdrop-blur-xs",
          "select-none",
          "border-b",
          "flex",
          "items-center",
          "z-40",
        ])}
      >
        <div
          className={cn([
            "w-full",
            "max-[20rem]:px-1",
            "px-3",
            "sm:px-5",
            "flex",
            "items-center",
            "justify-between",
          ])}
        >
          <div className={cn(["flex", "min-w-0", "items-center"])}>
            <MobileTab />
            <Button
              render={<Title />}
              size="lg"
              className={cn(["min-w-0", "max-[20rem]:px-1", "px-2", "sm:px-5"])}
            />
            <div
              className={cn([
                "ml-10",
                "hidden",
                "lg:flex",
                "shrink-0",
                "gap-3",
                "items-center",
              ])}
            >
              <TabSection />
            </div>
          </div>
          <div
            className={cn([
              "flex",
              "shrink-0",
              "gap-1",
              "sm:gap-3",
              "items-center",
            ])}
          >
            <Appearance />
            {status === "authenticated" &&
              hasAnyPermission(user?.permissions, MANAGEMENT_PERMISSIONS) && (
                <Button
                  render={<Link to="/admin" />}
                  icon={<WrenchIcon />}
                  size={"sm"}
                  variant={"tonal"}
                  className="max-[23rem]:aspect-square max-[23rem]:px-0"
                  aria-label={t("admin:open")}
                >
                  <span className="max-[23rem]:hidden">{t("admin:_")}</span>
                </Button>
              )}
            <AuthSection />
          </div>
        </div>
      </header>
      {!pathname.startsWith("/admin") && <HighlightBanner />}
    </Context.Provider>
  );
}

export { Navbar };
