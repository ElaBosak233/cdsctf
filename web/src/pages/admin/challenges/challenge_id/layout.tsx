import { useQuery } from "@tanstack/react-query";
import {
  ContainerIcon,
  FolderIcon,
  InfoIcon,
  LibraryIcon,
  PencilLineIcon,
  PlayIcon,
  ScrollTextIcon,
} from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useParams } from "react-router";
import { getChallenge } from "@/api/management/challenges/challenge_id";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import { Sidebar } from "@/components/ui/sidebar";
import { ChallengeDialog } from "@/components/widgets/challenge-dialog";
import { useSharedRefresh } from "@/hooks/use-refresh";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { parseRouteNumericId } from "@/utils/query";
import { Context, challengeKey } from "./context";

export default function Layout() {
  const { t } = useTranslation();

  const location = useLocation();
  const pathname = location.pathname;
  const configStore = useConfigStore();
  const { challenge_id } = useParams<{ challenge_id: string }>();
  const challengeId = parseRouteNumericId(challenge_id);

  const {
    data: challenge,
    isPending,
    refetch,
  } = useQuery({
    queryKey: challengeKey(challengeId),
    queryFn: async () => {
      const res = await getChallenge({
        id: challengeId!,
      });
      return res.challenge;
    },
    enabled: challengeId != null,
  });

  useSharedRefresh(refetch, challengeId != null);

  const options = useMemo(() => {
    return [
      {
        link: `/admin/challenges/${challenge_id}`,
        name: t("challenge:edit.info"),
        icon: <InfoIcon />,
      },
      {
        link: `/admin/challenges/${challenge_id}/checker`,
        name: t("challenge:edit.checker"),
        icon: <ScrollTextIcon />,
      },
      {
        link: `/admin/challenges/${challenge_id}/attachments`,
        name: t("challenge:edit.attachment"),
        icon: <FolderIcon />,
        disabled: !challenge?.has_attachment,
      },
      {
        link: `/admin/challenges/${challenge_id}/instance`,
        name: t("challenge:edit.instance"),
        icon: <ContainerIcon />,
        disabled: !challenge?.has_instance,
      },
      {
        link: `/admin/challenges/${challenge_id}/writeup`,
        name: t("common:writeup"),
        icon: <PencilLineIcon />,
        disabled: !challenge?.has_writeup,
      },
    ];
  }, [challenge_id, challenge, t]);

  return (
    <>
      <title>{`${challenge?.title ?? t("challenge:edit._")} - ${configStore?.config?.meta?.title}`}</title>
      <Context.Provider value={{ challenge }}>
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
            {options?.map((option) => {
              const Comp = option?.disabled ? Button : Link;
              return (
                <Button
                  key={option.link}
                  icon={option?.icon}
                  variant={pathname === option?.link ? "tonal" : "ghost"}
                  size="sm"
                  className={cn(["shrink-0"])}
                  disabled={option?.disabled}
                  render={<Comp to={option?.link} />}
                >
                  {option?.name}
                </Button>
              );
            })}
            <Dialog>
              <DialogTrigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    disabled={!challenge}
                  >
                    <PlayIcon className="size-4" />
                    {t("challenge:preview")}
                  </Button>
                }
              />
              <DialogContent size="preview" className="max-w-4xl">
                <ChallengeDialog digest={challenge} debug />
              </DialogContent>
            </Dialog>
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
              icon={<LibraryIcon />}
            >
              {t("challenge:edit._")}
            </PageTitle>
            <nav className={cn(["flex", "flex-col", "gap-1", "flex-1"])}>
              {options?.map((option) => {
                const Comp = option?.disabled ? Button : Link;
                return (
                  <Button
                    key={option.link}
                    icon={option?.icon}
                    variant={pathname === option?.link ? "tonal" : "ghost"}
                    className={cn(["justify-start"])}
                    disabled={option?.disabled}
                    render={<Comp to={option?.link} />}
                  >
                    {option?.name}
                  </Button>
                );
              })}
            </nav>
            <div className={cn(["border-t", "pt-4"])}>
              <Dialog>
                <DialogTrigger
                  render={
                    <Button
                      icon={<PlayIcon className="size-4" />}
                      disabled={!challenge}
                      variant="ghost"
                      className={cn([
                        "justify-start",
                        "w-full",
                        "text-muted-foreground",
                      ])}
                    >
                      {t("challenge:preview")}
                    </Button>
                  }
                />
                <DialogContent size="preview" className="max-w-4xl">
                  <ChallengeDialog digest={challenge} debug />
                </DialogContent>
              </Dialog>
            </div>
          </Sidebar>
          <Card
            className={cn([
              "flex-1",
              "min-h-0",
              "min-w-0",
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
            {challenge ? (
              <Outlet key={challenge.id} />
            ) : isPending && challengeId != null ? (
              <div className="relative min-h-32 flex-1" aria-busy="true">
                <LoadingOverlay loading />
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p role="alert" className="text-sm text-error">
                  {t(
                    challengeId == null
                      ? "challenge:errors.not_found"
                      : "common:errors.default.title"
                  )}
                </p>
                {challengeId != null && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void refetch()}
                  >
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
