import { useQuery } from "@tanstack/react-query";
import { MegaphoneIcon } from "lucide-react";
import {
  parseAsInteger,
  parseAsNumberLiteral,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { getAdminBulletins } from "@/api/management/bulletins";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { useConfigStore } from "@/storages/config";
import { AdminList, pageSizes } from "../_blocks/admin-list";
import { CreateBulletinDialog } from "./_blocks/create-dialog";
import { BulletinListFilters, bulletinStatuses } from "./_blocks/filters";
import { BulletinRow } from "./_blocks/row";

const filters = {
  create: parseAsNumberLiteral([1] as const),
  q: parseAsString.withDefault(""),
  status: parseAsStringLiteral(bulletinStatuses),
  page: parseAsInteger.withDefault(1),
  size: parseAsNumberLiteral(pageSizes).withDefault(10),
};

export default function Index() {
  const { t } = useTranslation();
  const site = useConfigStore((state) => state.config?.meta?.title);
  const [{ create, q, status, page: rawPage, size }, setFilters] =
    useQueryStates(filters);
  const setCreating = (open: boolean) =>
    void setFilters({ create: open ? 1 : null });
  const keyword = useDebounce(q.trim(), 200);
  const page = rawPage >= 1 && rawPage <= 0xffff_ffff ? rawPage : 1;
  const params = {
    q: keyword || undefined,
    published: status === null ? undefined : status === "published",
    page,
    size,
  };
  const query = useQuery({
    queryKey: ["admin_bulletins", params],
    queryFn: () => getAdminBulletins(params),
    enabled: q.trim() === keyword,
    gcTime: 0,
    retry: 1,
    meta: { suppressErrorToast: true },
  });
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const loading = query.isPending || q.trim() !== keyword;
  useEffect(() => {
    const current = Math.min(page, pages);
    if (!loading && query.isSuccess && rawPage !== current)
      void setFilters({ page: current });
  }, [loading, rawPage, page, pages, query.isSuccess, setFilters]);

  return (
    <>
      <title>{`${t("bulletin:_")} - ${site}`}</title>
      <AdminList
        title={t("bulletin:_")}
        icon={<MegaphoneIcon />}
        onCreate={() => setCreating(true)}
        filters={
          <BulletinListFilters
            filters={{ q, status }}
            onChange={(next) => void setFilters({ ...next, page: 1 })}
          />
        }
        loading={loading}
        summary={
          query.data && t("bulletin:list.result_count", { count: total })
        }
        page={page}
        size={size}
        totalPages={pages}
        onPaginate={(next) => void setFilters(next)}
      >
        <Table aria-busy={loading} className="table-fixed @max-[55rem]:block">
          <TableHeader className="sticky top-0 z-2 border-b bg-muted/80 backdrop-blur-sm [&_th]:bg-muted/95 @max-[55rem]:sr-only">
            <TableRow>
              <TableHead>{t("bulletin:_")}</TableHead>
              <TableHead className="w-32">
                {t("bulletin:list.status")}
              </TableHead>
              <TableHead className="w-88">{t("bulletin:list.time")}</TableHead>
              <TableHead className="w-28 text-center">
                {t("bulletin:list.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="@max-[55rem]:block">
            {loading || query.isError || !total ? (
              <TableRow className="@max-[55rem]:block">
                <TableCell
                  colSpan={4}
                  className="h-40 text-center text-muted-foreground @max-[55rem]:flex @max-[55rem]:items-center @max-[55rem]:justify-center"
                >
                  {!loading &&
                    (query.isError ? (
                      <p role="alert">{t("bulletin:list.load_error")}</p>
                    ) : (
                      t(
                        keyword || status
                          ? "bulletin:list.no_results"
                          : "bulletin:list.empty"
                      )
                    ))}
                </TableCell>
              </TableRow>
            ) : (
              query.data?.bulletins.map((bulletin) => (
                <BulletinRow key={bulletin.id} bulletin={bulletin} />
              ))
            )}
          </TableBody>
        </Table>
      </AdminList>
      <CreateBulletinDialog
        open={create === 1}
        onOpenChange={setCreating}
        onCreated={() =>
          void setFilters({ q: null, status: "draft", page: 1, create: null })
        }
      />
    </>
  );
}
