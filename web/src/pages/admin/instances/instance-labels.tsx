import {
  BugIcon,
  FlagIcon,
  LibraryIcon,
  UserRoundIcon,
  UsersRoundIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { AdminInstance } from "@/api/management/instances";
import { Avatar } from "@/components/ui/avatar";
import { hasPermission, MANAGEMENT_CHALLENGE_PERMISSION } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { cn } from "@/utils";
import { getCategory } from "@/utils/category";

function InstanceMode({ instance }: { instance: AdminInstance }) {
  const { t } = useTranslation();
  return (
    <>
      {t(`instance:management.modes.${instance.mode}`)}
      {!!instance.game_id && (
        <span className="ml-1 font-mono text-muted-foreground text-xs">
          #{instance.game_id}
        </span>
      )}
    </>
  );
}

export function InstanceChallenge({
  instance,
  detail = false,
}: {
  instance: AdminInstance;
  detail?: boolean;
}) {
  const { challenge_id, challenge_title, challenge_category } = instance;
  const canManageChallenge = useAuthStore((state) =>
    hasPermission(state.user?.permissions, MANAGEMENT_CHALLENGE_PERMISSION)
  );
  const category =
    challenge_category == null ? null : getCategory(challenge_category);
  const Icon = category?.icon ?? LibraryIcon;
  const title = challenge_title || `#${challenge_id}`;
  const titleClassName = cn(
    "font-semibold",
    detail ? "wrap-anywhere" : "block truncate"
  );
  return (
    <div
      className={cn(
        "flex min-w-0 items-center",
        detail ? "gap-2" : "gap-1.5 @2xl:gap-3"
      )}
    >
      <span
        title={category?.name?.toUpperCase()}
        className={cn(
          "flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground",
          detail ? "size-7" : "size-5 @2xl:size-9"
        )}
        style={
          category?.color
            ? { backgroundColor: `${category.color}1a`, color: category.color }
            : undefined
        }
      >
        <Icon
          className={cn("size-4", !detail && "@max-2xl:size-3.5")}
          aria-hidden="true"
        />
      </span>
      <div className="min-w-0">
        {canManageChallenge ? (
          <Link
            to={`/admin/challenges/${challenge_id}`}
            title={title}
            className={cn(titleClassName, "underline-offset-4 hover:underline")}
          >
            {title}
          </Link>
        ) : (
          <span className={titleClassName} title={title}>
            {title}
          </span>
        )}
        {detail ? (
          challenge_title && (
            <span className="ml-1 font-mono text-muted-foreground text-xs">
              #{challenge_id}
            </span>
          )
        ) : (
          <div className="hidden truncate font-mono text-muted-foreground text-xs @2xl:block">
            {instance.id}
          </div>
        )}
      </div>
    </div>
  );
}

export function InstanceOwner({
  instance,
  kind = instance.team_id ? "team" : "user",
  variant = "row",
}: {
  instance: AdminInstance;
  kind?: "team" | "user";
  variant?: "row" | "compact" | "detail";
}) {
  const id = instance[`${kind}_id`];
  const name = instance[`${kind}_name`];
  const avatar = instance[`${kind}_avatar_hash`];
  const Fallback = kind === "team" ? UsersRoundIcon : UserRoundIcon;
  const compact = variant === "compact";
  const detail = variant === "detail";

  return (
    <div
      className={cn(
        "flex min-w-0 items-center",
        compact ? "gap-1.5 text-muted-foreground text-xs" : "gap-2"
      )}
    >
      <Avatar
        aria-hidden="true"
        className={cn(
          compact ? "size-5 text-[10px]" : detail ? "size-7" : "size-8"
        )}
        src={avatar && `/api/media?hash=${encodeURIComponent(avatar)}`}
        fallback={name?.charAt(0) || <Fallback className="size-3.5" />}
      />
      <div className="min-w-0">
        <div
          title={name ?? undefined}
          className={detail ? "wrap-anywhere" : "truncate"}
        >
          {name}
          {(!name || detail) && (
            <span
              className={cn(
                "font-mono",
                name && "ml-1 text-muted-foreground text-xs"
              )}
            >
              #{id}
            </span>
          )}
        </div>
        {variant === "row" && (
          <div className="truncate text-muted-foreground text-xs">
            <InstanceMode instance={instance} />
          </div>
        )}
      </div>
    </div>
  );
}

export function InstanceSummary({ instance }: { instance: AdminInstance }) {
  const { t } = useTranslation();
  const ModeIcon = {
    practice: LibraryIcon,
    game: FlagIcon,
    debug: BugIcon,
  }[instance.mode];

  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 [&>dt]:text-muted-foreground">
      <dt>{t("challenge:_")}</dt>
      <dd>
        <InstanceChallenge instance={instance} detail />
      </dd>
      <dt>{t("instance:management.creator")}</dt>
      <dd>
        <InstanceOwner instance={instance} kind="user" variant="detail" />
      </dd>
      {!!instance.team_id && (
        <>
          <dt>{t("team:_")}</dt>
          <dd>
            <InstanceOwner instance={instance} kind="team" variant="detail" />
          </dd>
        </>
      )}
      <dt>{t("instance:management.mode")}</dt>
      <dd className="flex items-center gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <ModeIcon className="size-4" aria-hidden="true" />
        </span>
        <span>
          <InstanceMode instance={instance} />
        </span>
      </dd>
    </dl>
  );
}
