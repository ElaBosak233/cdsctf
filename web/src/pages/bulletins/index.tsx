import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MegaphoneIcon } from "lucide-react";
import { parseAsInteger, useQueryState } from "nuqs";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigationType } from "react-router";
import { getBulletins } from "@/api/bulletins";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { Pagination } from "@/components/ui/pagination";
import { Separator } from "@/components/ui/separator";
import { RecordTime, RecordUser } from "@/components/widgets/record-history";
import { useConfigStore } from "@/storages/config";
import { Cover } from "./_blocks/cover";
import { Message } from "./_blocks/message";
import { PinnedBadge } from "./_blocks/pinned-badge";

const pageSize = 10;

export default function Index() {
  const { t } = useTranslation();
  const site = useConfigStore((s) => s.config?.meta?.title);
  const [rawPage, setPage] = useQueryState(
    "page",
    parseAsInteger.withDefault(1)
  );
  const page = rawPage >= 1 && rawPage <= 0xffff_ffff ? rawPage : 1;
  const params = { page, size: pageSize };
  const query = useQuery({
    queryKey: ["bulletins", params],
    queryFn: () => getBulletins(params),
    placeholderData: keepPreviousData,
    retry: false,
    meta: { suppressErrorToast: true },
  });
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / pageSize));
  const busy = query.isPending || query.isPlaceholderData;
  useEffect(() => {
    const current = Math.min(page, pages);
    if (!busy && query.isSuccess && rawPage !== current) void setPage(current);
  }, [busy, rawPage, page, pages, query.isSuccess, setPage]);

  const root = useRef<HTMLElement>(null);
  const navigation = useNavigationType();
  const { key } = useLocation();
  const scrollKey = `bulletins:scroll:${key}`;
  const restored = useRef(false);
  const viewport = useCallback(() => {
    return root.current?.closest("[data-slot=scroll-area-viewport]");
  }, []);
  useLayoutEffect(() => {
    if (restored.current || busy) return;
    restored.current = true;
    const top =
      navigation === "POP" ? Number(sessionStorage.getItem(scrollKey)) : 0;
    viewport()?.scrollTo(0, top);
  }, [navigation, scrollKey, busy, viewport]);

  return (
    <main
      ref={root}
      className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 sm:py-10"
    >
      <title>{`${t("bulletin:_")} - ${site}`}</title>
      <PageTitle icon={<MegaphoneIcon />}>{t("bulletin:_")}</PageTitle>
      <Separator />
      <div className="relative flex flex-1 flex-col gap-4" aria-busy={busy}>
        <LoadingOverlay loading={busy} />
        {query.isError ? (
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
        ) : !busy && !query.data?.total ? (
          <Message>{t("bulletin:empty")}</Message>
        ) : (
          query.data?.bulletins.map((bulletin) => (
            <Card
              key={bulletin.id}
              interactive
              render={
                <Link
                  to={`/bulletins/${bulletin.id}`}
                  state={{ fromBulletins: true }}
                  onClick={() =>
                    sessionStorage.setItem(
                      scrollKey,
                      String(viewport()?.scrollTop || 0)
                    )
                  }
                />
              }
              className="flex min-w-0 flex-col-reverse gap-4 rounded-xl p-4 sm:flex-row sm:gap-7 sm:p-5"
            >
              <div className="flex min-w-0 flex-col gap-2 sm:flex-1">
                {(bulletin.pinned_at || bulletin.updated_by_name) && (
                  <div className="flex min-w-0 items-center gap-3 text-muted-foreground">
                    {bulletin.pinned_at && <PinnedBadge />}
                    <RecordUser record={bulletin} kind="updated" />
                  </div>
                )}
                <h2 className="line-clamp-2 wrap-anywhere font-semibold text-lg">
                  {bulletin.title}
                </h2>
                {bulletin.excerpt && (
                  <p className="line-clamp-2 wrap-anywhere text-sm text-muted-foreground leading-relaxed">
                    {bulletin.excerpt}
                  </p>
                )}
                <RecordTime
                  record={bulletin}
                  kind="updated"
                  label={t("bulletin:edited")}
                  className="mt-auto self-end text-xs text-muted-foreground"
                />
              </div>
              {bulletin.cover_hash && (
                <Cover
                  hash={bulletin.cover_hash}
                  className="sm:w-48 sm:self-start md:w-56"
                />
              )}
            </Card>
          ))
        )}
      </div>
      {pages > 1 && (
        <Pagination
          className="max-w-full self-center overflow-x-auto max-sm:[&_button]:size-7 max-sm:[&_button]:p-0"
          aria-label={t("common:pagination._")}
          size="sm"
          max={5}
          value={page}
          total={pages}
          onChange={(value) => {
            viewport()?.scrollTo(0, 0);
            void setPage(value);
          }}
        />
      )}
    </main>
  );
}
