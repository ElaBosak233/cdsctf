import { useQuery } from "@tanstack/react-query";
import { HTTPError } from "ky";
import { ChevronLeftIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { getBulletin } from "@/api/bulletins/bulletin_id";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { Separator } from "@/components/ui/separator";
import { Typography } from "@/components/ui/typography";
import { RecordHistory } from "@/components/widgets/record-history";
import { useConfigStore } from "@/storages/config";
import { Cover } from "../_blocks/cover";
import { Message } from "../_blocks/message";
import { PinnedBadge } from "../_blocks/pinned-badge";

export default function Index() {
  const { t } = useTranslation();
  const site = useConfigStore((s) => s.config?.meta?.title);
  const { bulletin_id } = useParams();
  const id = Number(bulletin_id);
  const valid =
    Number.isSafeInteger(id) && id > 0 && String(id) === bulletin_id;
  const navigate = useNavigate();
  const { state } = useLocation();
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    root.current?.closest("[data-slot=scroll-area-viewport]")?.scrollTo(0, 0);
  }, []);
  const query = useQuery({
    queryKey: ["bulletins", id],
    queryFn: () => getBulletin(id),
    enabled: valid,
    gcTime: 0,
    retry: false,
    meta: { suppressErrorToast: true },
  });
  const bulletin = query.data?.bulletin;
  const missing =
    !valid ||
    (query.error instanceof HTTPError && query.error.response.status === 404);
  return (
    <main
      ref={root}
      className="relative mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 sm:py-10"
    >
      <title>{`${bulletin?.title ?? t("bulletin:_")} - ${site}`}</title>
      <Button
        size="sm"
        variant="ghost"
        icon={<ChevronLeftIcon />}
        className="-ml-3 self-start"
        onClick={() =>
          state?.fromBulletins
            ? void navigate(-1)
            : void navigate("/bulletins", { replace: true })
        }
      >
        {t("bulletin:_")}
      </Button>
      {missing ? (
        <Message>{t("bulletin:unavailable")}</Message>
      ) : query.isError ? (
        <Message>
          {t("bulletin:failed")}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            {t("bulletin:retry")}
          </Button>
        </Message>
      ) : bulletin ? (
        <>
          <header className="flex min-w-0 flex-col gap-4">
            <h1 className="wrap-anywhere text-2xl font-semibold leading-snug sm:text-3xl">
              {bulletin.title}
            </h1>
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
              {bulletin.pinned_at && <PinnedBadge />}
              <RecordHistory record={bulletin} inline />
            </div>
          </header>
          {bulletin.cover_hash ? (
            <Cover hash={bulletin.cover_hash} />
          ) : (
            <Separator />
          )}
          <Typography className="min-w-0 wrap-anywhere pb-10">
            <MarkdownRender src={bulletin.content} skipHtml />
          </Typography>
        </>
      ) : (
        <LoadingOverlay loading />
      )}
    </main>
  );
}
