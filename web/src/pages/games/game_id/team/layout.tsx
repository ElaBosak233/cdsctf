import {
  CheckIcon,
  InfoIcon,
  LockIcon,
  TriangleAlertIcon,
  UserRoundMinusIcon,
  UserRoundXIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, Outlet, useLocation, useParams } from "react-router";
import { toast } from "sonner";
import { deleteTeam, setTeamReady } from "@/api/games/game_id/teams/us";
import { leaveTeam } from "@/api/games/game_id/teams/us/users";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { State } from "@/models/team";
import { useGameStore } from "@/storages/game";
import { useSharedStore } from "@/storages/shared";
import { cn } from "@/utils";
import { notifyApiError, parseRouteNumericId } from "@/utils/query";
import { getGamePhase } from "@/utils/time";
import WriteupRedirect from "./writeup";

export default function Layout() {
  const { t } = useTranslation();

  const sharedStore = useSharedStore();
  const { currentGame, selfTeam, members, setSelfTeam, setMembers } =
    useGameStore();
  const { game_id } = useParams();
  const gameId = parseRouteNumericId(game_id);
  const [departed, setDeparted] = useState(false);
  const location = useLocation();
  const pathname = location.pathname;
  const phase = getGamePhase(currentGame);
  const disabled =
    phase == null ||
    phase === "ended" ||
    selfTeam?.state !== State.Preparing ||
    currentGame?.id == null ||
    currentGame.id !== gameId ||
    selfTeam.game_id !== currentGame.id;
  const leaveDisabled = disabled || members?.length === 1;
  const disbandLabel = t("team:actions.disband._");
  const leaveLabel = t("team:actions.leave._");
  const teamName = (
    <p className="mb-1 wrap-anywhere font-medium text-foreground">
      {selfTeam?.name}
    </p>
  );
  const options = [
    {
      link: `/games/${currentGame?.id}/team`,
      name: t("team:info"),
      icon: <InfoIcon />,
    },
    {
      link: `/games/${currentGame?.id}/team/members`,
      name: t("team:members"),
      icon: <UsersRoundIcon />,
    },
  ];

  const [readyDialogOpen, setReadyDialogOpen] = useState<boolean>(false);

  async function handleSetReady() {
    if (!selfTeam?.id || !currentGame?.id) return;
    try {
      await setTeamReady({
        game_id: currentGame.id,
        id: selfTeam.id,
      });

      toast.success(t("team:actions.ready.success"), {
        description: t("team:actions.ready.description", {
          name: selfTeam?.name,
        }),
      });
      setReadyDialogOpen(false);
    } finally {
      sharedStore.setRefresh();
    }
  }

  const [disbandDialogOpen, setDisbandDialogOpen] = useState<boolean>(false);

  function finishDeparture() {
    if (useGameStore.getState().selfTeam?.id !== selfTeam?.id) return;
    setSelfTeam(undefined);
    setMembers([]);
    setDeparted(true);
  }

  async function handleDisband() {
    if (!selfTeam?.id || !currentGame?.id) return;
    try {
      await deleteTeam({
        team_id: selfTeam.id,
        game_id: currentGame.id,
      });

      toast.success(t("team:actions.disband.success"), {
        description: t("team:actions.disband.description", {
          name: selfTeam?.name,
        }),
      });
      finishDeparture();
    } finally {
      sharedStore.setRefresh();
    }
  }

  const [leaveDialogOpen, setLeaveDialogOpen] = useState<boolean>(false);

  async function handleLeave() {
    if (!selfTeam?.id || !currentGame?.id) return;
    try {
      await leaveTeam({
        team_id: selfTeam.id,
        game_id: currentGame.id,
      });

      toast.success(t("team:actions.leave.success"), {
        description: t("team:actions.leave.description", {
          name: selfTeam?.name,
        }),
      });
      finishDeparture();
    } catch (error) {
      await notifyApiError(error, {
        title: t("team:actions.leave.error"),
      });
    } finally {
      sharedStore.setRefresh();
    }
  }

  // Remove the former team's draft and its blocker before redirecting.
  if (departed) return <Navigate replace to={`/games/${game_id}`} />;
  if (new URLSearchParams(location.search).get("writeup") === "true") {
    return <WriteupRedirect />;
  }

  return (
    <SidebarProvider defaultOpen className="min-h-(--app-content-height)">
      <Sidebar
        collapsible="none"
        className={cn([
          "hidden",
          "lg:w-1/5",
          "bg-card/30",
          "backdrop-blur-sm",
          "lg:flex",
          "flex-col",
          "gap-3",
          "p-5",
          "border-r",
          "lg:sticky",
          "top-16",
        ])}
      >
        <SidebarContent className="overflow-visible">
          <div className={cn(["flex", "flex-1", "flex-col", "gap-3"])}>
            <SidebarMenu>
              {options?.map((option) => (
                <SidebarMenuItem key={option.link}>
                  <SidebarMenuButton
                    isActive={pathname === option.link}
                    className="h-11 justify-start px-8 text-sm"
                    render={<Link to={option.link} />}
                  >
                    {option.icon}
                    <span>{option.name}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            <Separator />
            <div className={cn(["flex-1"])} />
            <section className="rounded-lg border border-border/70 bg-card/60 p-3 shadow-xs">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-md",
                    selfTeam?.state === State.Preparing
                      ? "bg-success/10 text-success"
                      : "bg-error/10 text-error"
                  )}
                >
                  {selfTeam?.state === State.Preparing ? (
                    <CheckIcon className="size-4" />
                  ) : (
                    <LockIcon className="size-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {t("team:state._")}
                  </p>
                  <p className="truncate text-sm font-medium text-foreground">
                    {selfTeam?.state === State.Preparing
                      ? t("team:state.preparing")
                      : t("team:actions.locked")}
                  </p>
                </div>
              </div>
              <Separator className="my-3" />
              <div className="grid grid-cols-2 gap-2">
                <ConfirmDialog
                  open={disbandDialogOpen}
                  onOpenChange={setDisbandDialogOpen}
                  trigger={
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<UserRoundXIcon />}
                      level="error"
                      className="w-full px-2 text-xs"
                      disabled={disabled}
                    >
                      {disbandLabel}
                    </Button>
                  }
                  icon={<UserRoundXIcon />}
                  level="error"
                  title={disbandLabel}
                  confirmLabel={disbandLabel}
                  disabled={disabled}
                  onConfirm={handleDisband}
                >
                  {teamName}
                  {t("team:actions.disband.message")}
                </ConfirmDialog>
                <ConfirmDialog
                  open={leaveDialogOpen}
                  onOpenChange={setLeaveDialogOpen}
                  trigger={
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<UserRoundMinusIcon />}
                      level="warning"
                      className="w-full px-2 text-xs"
                      disabled={leaveDisabled}
                    >
                      {leaveLabel}
                    </Button>
                  }
                  icon={<UserRoundMinusIcon />}
                  level="warning"
                  title={leaveLabel}
                  confirmLabel={leaveLabel}
                  disabled={leaveDisabled}
                  onConfirm={handleLeave}
                >
                  {teamName}
                  {t("team:actions.leave.message")}
                </ConfirmDialog>
              </div>
              {selfTeam?.state === State.Preparing && (
                <ConfirmDialog
                  open={readyDialogOpen}
                  onOpenChange={setReadyDialogOpen}
                  trigger={
                    <Button
                      size="md"
                      className="mt-2 w-full"
                      icon={<CheckIcon />}
                      level="success"
                      variant="solid"
                      disabled={disabled}
                    >
                      {t("team:actions.ready._")}
                    </Button>
                  }
                  icon={<TriangleAlertIcon />}
                  level="warning"
                  title={t("team:actions.ready.title")}
                  confirmLabel={t("team:actions.ready.of_course")}
                  disabled={disabled}
                  onConfirm={handleSetReady}
                >
                  {teamName}
                  {t("team:actions.ready.message")}
                </ConfirmDialog>
              )}
            </section>
          </div>
        </SidebarContent>
      </Sidebar>
      <SidebarInset className="min-h-(--app-content-height)">
        <ScrollableNav className="lg:hidden">
          {options.map((option) => (
            <Button
              key={option.link}
              size="sm"
              variant={pathname === option.link ? "tonal" : "ghost"}
              icon={option.icon}
              render={<Link to={option.link} />}
            >
              {option.name}
            </Button>
          ))}
        </ScrollableNav>
        <div className={cn(["flex-1", "flex", "flex-col"])}>
          <Outlet key={game_id} />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
