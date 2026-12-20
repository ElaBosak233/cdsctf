import { useQuery } from "@tanstack/react-query";
import { KeyIcon, RefreshCcwIcon, UsersRoundIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { createToken, getToken } from "@/api/games/game_id/teams/us/token";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldIcon } from "@/components/ui/field";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { TextField } from "@/components/ui/text-field";
import { useRefresh } from "@/hooks/use-refresh";
import { State } from "@/models/team";
import { useGameStore } from "@/storages/game";
import { cn } from "@/utils";
import { getGamePhase } from "@/utils/time";

export default function Index() {
  const { t } = useTranslation();
  const { currentGame, selfTeam, members } = useGameStore();
  const { tick, bump } = useRefresh();

  const phase = getGamePhase(currentGame ?? {});
  const disabled =
    phase == null || phase === "ended" || selfTeam?.state !== State.Preparing;

  const { data: token } = useQuery({
    queryKey: ["game_token", currentGame?.id, selfTeam?.id, tick],
    queryFn: () =>
      getToken({
        game_id: currentGame?.id,
        team_id: selfTeam?.id,
      }),
    enabled: !!currentGame?.id && !!selfTeam?.id,
    select: (res) => res.token,
  });

  async function handleCreateToken() {
    if (!currentGame || !selfTeam) return;
    await createToken({
      game_id: currentGame.id!,
      team_id: selfTeam.id!,
    });
    bump();
  }

  return (
    <>
      <title>{`${t("team:members")} - ${currentGame?.title}`}</title>
      <div
        className={cn([
          "flex",
          "flex-col",
          "flex-1",
          "p-4",
          "sm:p-6",
          "lg:p-10",
          "xl:mx-50",
          "lg:mx-30",
          "gap-5",
        ])}
      >
        <PageTitle as="h2" icon={<UsersRoundIcon />}>
          {t("team:members")}
        </PageTitle>
        <Separator />
        {!disabled && (
          <div
            className={cn([
              "flex",
              "flex-col",
              "gap-3",
              "items-stretch",
              "sm:flex-row",
              "sm:items-center",
            ])}
          >
            <Field className={cn(["flex-1", "min-w-0"])}>
              <FieldIcon>
                <KeyIcon />
              </FieldIcon>
              <TextField
                readOnly
                disabled={disabled}
                value={token ? `${selfTeam?.id ?? ""}:${token}` : ""}
                placeholder={t("team:invite_code.empty")}
                onChange={() => {}}
              />
            </Field>

            <Button
              icon={<RefreshCcwIcon />}
              variant={"solid"}
              onClick={handleCreateToken}
              size={"lg"}
            >
              {t("team:invite_code.actions.generate")}
            </Button>
          </div>
        )}
        <div className={cn(["grid", "grid-cols-1", "sm:grid-cols-2", "gap-5"])}>
          {members?.map((user) => (
            <Card
              key={user.id}
              interactive
              render={<Link to={`/users/${user.id}`} />}
              className="flex min-w-0 items-center gap-3 p-3"
            >
              <Avatar
                src={
                  user?.avatar_hash && `/api/media?hash=${user?.avatar_hash}`
                }
                fallback={user?.name?.charAt(0)}
              />
              <div className="min-w-0 wrap-anywhere">
                <p className="font-medium">{user.name}</p>
                <p className="text-sm text-muted-foreground">
                  # {user.username}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
