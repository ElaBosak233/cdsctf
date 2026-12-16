import {
  ArrowRightIcon,
  CalendarCheckIcon,
  FlagIcon,
  PlayIcon,
  SwordsIcon,
  ThumbsDownIcon,
  UserRoundIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Image } from "@/components/ui/image";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { Typography } from "@/components/ui/typography";
import { useEmailGrant } from "@/hooks/use-email-grant";
import { useTickerTime } from "@/hooks/use-ticker-time";
import { State } from "@/models/team";
import { BASIC_PERMISSION, hasPermission } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { useGameStore } from "@/storages/game";
import { cn } from "@/utils";
import { emailSettingsPath, getLoginUrl } from "@/utils/redirect";
import { getGamePhase, parseTimestamp, secondsUntil } from "@/utils/time";
import { TeamGatheringDialog } from "./_blocks/team-gathering-dialog";

export default function Index() {
  const { t } = useTranslation();

  const { currentGame } = useGameStore();
  const currentTime = useTickerTime();
  useParams<{ game_id: string }>();

  const status = useMemo(() => {
    if (!currentGame) return "loading";

    const phase = getGamePhase(currentGame, currentTime);
    if (phase === "frozen") return "ongoing";
    return phase ?? "loading";
  }, [currentGame, currentTime]);

  return (
    <>
      <title>{`${currentGame?.title}`}</title>
      <div
        className={cn([
          "w-full",
          "flex",
          "flex-col",
          "lg:px-10",
          "xl:px-30",
          "lg:flex-row",
          "justify-center",
          "gap-12",
        ])}
      >
        <div
          className={cn([
            "w-full",
            "lg:sticky",
            "lg:top-16",
            "lg:w-2/5",
            "lg:h-(--app-content-height)",
            "flex",
            "flex-col",
            "lg:justify-between",
            "py-10",
            "px-20",
            "lg:px-0",
            "gap-10",
          ])}
        >
          <div className={cn(["flex", "flex-col", "gap-5", "items-center"])}>
            <Image
              src={
                currentGame?.poster_hash
                  ? `/api/media?hash=${currentGame.poster_hash}`
                  : undefined
              }
              className={cn([
                "object-cover",
                "rounded-elevated",
                "overflow-hidden",
                "border",
                "aspect-video",
                "w-full",
                "bg-card/50",
                "shadow-sm",
                "select-none",
              ])}
              fallback={
                <FlagIcon
                  className={cn(["size-20", "text-secondary-foreground"])}
                  strokeWidth={1}
                />
              }
            />
            <h2 className={cn(["text-2xl"])}>{currentGame?.title}</h2>
            {currentGame?.sketch && (
              <p
                className={cn([
                  "max-w-3/4",
                  "text-sm",
                  "text-secondary-foreground",
                  "text-ellipsis",
                  "text-center",
                  "overflow-hidden",
                ])}
              >
                {currentGame?.sketch}
              </p>
            )}
            <Badge
              className={cn(
                ["bg-info", "text-info-foreground", "select-none"],
                status === "ongoing" && [
                  "bg-success",
                  "text-success-foreground",
                ],
                status === "ended" && ["bg-error", "text-error-foreground"],
                status === "upcoming" && ["bg-info", "text-info-foreground"]
              )}
              size={"sm"}
            >
              {parseTimestamp(currentGame?.started_at)?.toLocaleString() ?? "-"}
              <ArrowRightIcon />
              {parseTimestamp(currentGame?.ended_at)?.toLocaleString() ?? "-"}
            </Badge>
            <div
              className={cn([
                "w-full",
                "flex",
                "flex-col",
                "items-center",
                "select-none",
              ])}
            >
              <span className={cn(["text-sm", "text-secondary-foreground"])}>
                {(() => {
                  if (!currentGame) return "";

                  const nowValue = currentTime;
                  const diff = (target: string | null | undefined) =>
                    Math.max(0, secondsUntil(target, nowValue) ?? 0);

                  const phase = getGamePhase(currentGame, nowValue);
                  if (phase === "upcoming") {
                    const remain = diff(currentGame?.started_at);
                    return t("game:status.upcoming.remaining", {
                      hours: Math.floor(remain / 3600),
                      minutes: Math.floor((remain % 3600) / 60),
                      seconds: remain % 60,
                    });
                  } else if (phase === "ongoing") {
                    const remain = diff(currentGame?.ended_at);
                    return t("game:status.ongoing.remaining", {
                      hours: Math.floor(remain / 3600),
                      minutes: Math.floor((remain % 3600) / 60),
                      seconds: remain % 60,
                    });
                  } else if (phase === "frozen") {
                    const remain = diff(currentGame?.ended_at);
                    return t("game:status.frozen.remaining", {
                      hours: Math.floor(remain / 3600),
                      minutes: Math.floor((remain % 3600) / 60),
                      seconds: remain % 60,
                    });
                  } else {
                    return t("game:status.ended.remaining");
                  }
                })()}
              </span>
            </div>
          </div>
          <div>
            <GameActionButton
              status={status as "ongoing" | "ended" | "upcoming"}
            />
          </div>
        </div>
        <Card
          className={cn([
            "lg:w-3/5",
            "min-h-full",
            "p-15",
            "rounded-none",
            "border-y-0",
            "shadow-md",
            "relative",
          ])}
        >
          <Typography>
            <LoadingOverlay loading={!currentGame} />
            {currentGame &&
              (currentGame?.description ? (
                <MarkdownRender src={currentGame?.description} />
              ) : (
                <div
                  className={cn([
                    "absolute",
                    "inset-0",
                    "flex",
                    "flex-col",
                    "justify-center",
                    "items-center",
                    "gap-5",
                    "select-none",
                  ])}
                >
                  <ThumbsDownIcon className={cn(["size-12"])} />
                  {t("game:description.empty")}
                </div>
              ))}
          </Typography>
        </Card>
      </div>
    </>
  );
}

interface GameActionProps {
  status: "ongoing" | "ended" | "upcoming";
}

export function GameActionButton({ status }: GameActionProps) {
  const { t } = useTranslation();

  const { status: authStatus, user } = useAuthStore();
  const { canVerify, isLoading } = useEmailGrant();
  const { selfTeam } = useGameStore();
  const navigate = useNavigate();
  const { game_id } = useParams<{ game_id: string }>();

  const [teamGatheringDialogOpen, setTeamGatheringDialogOpen] = useState(false);

  const invalidMessage = useMemo(() => {
    if (selfTeam?.state === State.Banned) {
      return t("team:state.banned");
    } else if (selfTeam?.state === State.Preparing) {
      return t("team:state.preparing");
    } else if (selfTeam?.state === State.Pending) {
      return t("team:state.pending");
    }
    return undefined;
  }, [selfTeam, t]);

  /** GameDetail has ended. */
  if (status === "ended") {
    return (
      <Button
        className="w-full"
        variant="solid"
        level="error"
        size="lg"
        icon={<CalendarCheckIcon />}
        disabled
      >
        {t("game:status.ended.remaining")}
      </Button>
    );
  }

  /** Visitor is not signed in. */
  if (authStatus !== "authenticated" || !user?.id) {
    return (
      <Button
        className="w-full"
        variant="solid"
        level="warning"
        size="lg"
        icon={<UserRoundIcon />}
        onClick={() => navigate(getLoginUrl(`/games/${game_id}/challenges`))}
      >
        {t("team:actions.participate_after_login")}
      </Button>
    );
  }

  if (!hasPermission(user.permissions, BASIC_PERMISSION)) {
    if (isLoading) return null;
    if (!canVerify) {
      return (
        <p className="text-center text-sm text-muted-foreground">
          {t("user:emails.basic_contact_admin")}
        </p>
      );
    }
    return (
      <Button
        className="w-full"
        variant="outline"
        size="lg"
        onClick={() => navigate(emailSettingsPath)}
      >
        {t("account:guard.basic_required")}
      </Button>
    );
  }

  /** Signed in but not in a team yet. */
  if (!selfTeam) {
    return (
      <>
        <Button
          className="w-full"
          variant="solid"
          level="info"
          size="lg"
          icon={<SwordsIcon />}
          onClick={() => setTeamGatheringDialogOpen(true)}
        >
          {t("team:actions.gather._")}
        </Button>

        <Dialog
          open={teamGatheringDialogOpen}
          onOpenChange={setTeamGatheringDialogOpen}
        >
          <DialogContent>
            <TeamGatheringDialog
              onClose={() => setTeamGatheringDialogOpen(false)}
            />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  /** Signed in with a team: show participate when allowed. */
  const isOngoing = status === "ongoing";
  const canParticipate = isOngoing && selfTeam.state === State.Passed;

  return (
    <Button
      className="w-full"
      variant="solid"
      level="success"
      size="lg"
      icon={<PlayIcon />}
      disabled={!canParticipate}
      onClick={() => navigate(`/games/${game_id}/challenges`)}
    >
      <span>{t("team:actions.participate", { name: selfTeam.name })}</span>
      {invalidMessage && (
        <span>{t("team:state.state_wrapper", { state: invalidMessage })}</span>
      )}
    </Button>
  );
}
