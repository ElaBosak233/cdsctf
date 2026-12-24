import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CirclePauseIcon,
  FlagIcon,
  InfoIcon,
  LibraryIcon,
  MessageCircleIcon,
  MoonIcon,
  RadioIcon,
  RefreshCwIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useParams } from "react-router";
import { toast } from "sonner";
import { getGame, updateGame } from "@/api/management/games/game_id";
import { calculateGame } from "@/api/management/games/game_id/calculate";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import { Sidebar } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { useSharedRefresh } from "@/hooks/use-refresh";
import { useConfigStore } from "@/storages/config";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";
import { Context, gameKey } from "./context";

export default function Layout() {
  const { t } = useTranslation();

  const location = useLocation();
  const pathname = location.pathname;
  const sharedStore = useSharedStore();
  const configStore = useConfigStore();
  const { game_id } = useParams<{ game_id: string }>();
  const gameId = parseRouteNumericId(game_id);

  const client = useQueryClient();
  const {
    data: game,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: gameKey(gameId),
    queryFn: async () => {
      const res = await getGame({ id: gameId! });
      return res.game;
    },
    enabled: gameId != null,
  });

  useSharedRefresh(refetch, gameId != null);

  const options = useMemo(() => {
    return [
      {
        link: `/admin/games/${game_id}`,
        name: t("game:edit.info"),
        icon: <InfoIcon />,
      },
      {
        link: `/admin/games/${game_id}/challenges`,
        name: t("game:edit.challenge"),
        icon: <LibraryIcon />,
      },
      {
        link: `/admin/games/${game_id}/teams`,
        name: t("game:edit.team"),
        icon: <UsersRoundIcon />,
      },
      {
        link: `/admin/games/${game_id}/submissions`,
        name: t("game:edit.submission"),
        icon: <FlagIcon />,
      },
      {
        link: `/admin/games/${game_id}/notices`,
        name: t("game:edit.notice"),
        icon: <MessageCircleIcon />,
      },
      {
        link: `/admin/games/${game_id}/events`,
        name: t("game:edit.events"),
        icon: <RadioIcon />,
      },
    ];
  }, [game_id, t]);

  const [loading, setLoading] = useState<boolean>(false);
  const [updatingState, setUpdatingState] = useState<
    "paused" | "blacked_out" | null
  >(null);
  const [gameState, setGameState] = useState({
    paused: false,
    blacked_out: false,
  });

  useEffect(() => {
    if (!game) return;

    setGameState({
      paused: game.paused,
      blacked_out: game.blacked_out,
    });
  }, [game]);

  async function handleStateChange(
    state: "paused" | "blacked_out",
    checked: boolean
  ) {
    if (gameId == null || updatingState != null) return;

    const previous = gameState[state];
    setGameState((current) => ({ ...current, [state]: checked }));
    setUpdatingState(state);

    try {
      const res = await updateGame({ id: gameId, [state]: checked });
      client.setQueryData(gameKey(gameId), res.game);
      setGameState({
        paused: res.game.paused,
        blacked_out: res.game.blacked_out,
      });
      toast.success(
        t("game:actions.update.success", { title: res.game.title })
      );
      sharedStore.setRefresh();
    } catch (error) {
      setGameState((current) => ({ ...current, [state]: previous }));
      await notifyApiError(error);
    } finally {
      setUpdatingState(null);
    }
  }

  async function handleRecalculate() {
    setLoading(true);
    try {
      await calculateGame({ game_id: gameId! });
      toast.success(t("game:edit.recalculate"));
    } catch (error) {
      await notifyApiError(error);
    } finally {
      setLoading(false);
    }
  }

  if (!game) {
    return (
      <div className="relative flex flex-1">
        {isError || gameId == null ? (
          <div className="m-auto space-y-4 text-center">
            <p>{t("common:errors.default.title")}</p>
            {gameId != null && (
              <Button
                variant="outline"
                icon={<RefreshCwIcon />}
                loading={isFetching}
                onClick={() => void refetch()}
              >
                {t("common:actions.refresh")}
              </Button>
            )}
          </div>
        ) : (
          <LoadingOverlay loading />
        )}
      </div>
    );
  }

  return (
    <>
      <title>{`${game?.title} - ${configStore?.config?.meta?.title}`}</title>
      <Context.Provider value={{ game }}>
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
            <PageTitle as="h2" compact className="shrink-0" icon={<FlagIcon />}>
              {t("game:edit._")}
            </PageTitle>
            <nav className={cn(["flex", "flex-col", "gap-1", "flex-1"])}>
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
            <div
              className={cn(["border-t", "pt-4", "flex", "flex-col", "gap-1"])}
            >
              <div
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "justify-start",
                  "w-full",
                  "text-muted-foreground"
                )}
              >
                <CirclePauseIcon className="size-4" />
                <span className="flex-1">{t("game:form.paused._")}</span>
                <Switch
                  checked={gameState.paused}
                  disabled={game == null || updatingState != null}
                  onCheckedChange={(checked) =>
                    handleStateChange("paused", checked)
                  }
                  aria-label={t("game:form.paused._")}
                />
              </div>
              <div
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "justify-start",
                  "w-full",
                  "text-muted-foreground"
                )}
              >
                <MoonIcon className="size-4" />
                <span className="flex-1">{t("game:form.blacked_out._")}</span>
                <Switch
                  checked={gameState.blacked_out}
                  disabled={game == null || updatingState != null}
                  onCheckedChange={(checked) =>
                    handleStateChange("blacked_out", checked)
                  }
                  aria-label={t("game:form.blacked_out._")}
                />
              </div>
              <Button
                icon={<RefreshCwIcon className="size-4" />}
                variant="ghost"
                className={cn([
                  "justify-start",
                  "w-full",
                  "text-muted-foreground",
                ])}
                loading={loading}
                onClick={handleRecalculate}
              >
                {t("game:edit.recalculate")}
              </Button>
            </div>
          </Sidebar>
          <Card
            className={cn([
              "flex-1",
              "w-full",
              "min-w-0",
              "min-h-0",
              "border-y-0",
              "rounded-none",
              "flex",
              "flex-col",
              "xl:rounded-l-none",
            ])}
          >
            <Outlet key={game.id} />
          </Card>
        </div>
      </Context.Provider>
    </>
  );
}
