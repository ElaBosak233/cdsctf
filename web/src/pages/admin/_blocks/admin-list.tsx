import { FilterIcon, ListOrderedIcon, PlusCircleIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldIcon } from "@/components/ui/field";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { PageTitle } from "@/components/ui/page-title";
import { Pagination } from "@/components/ui/pagination";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ScrollableNav } from "@/components/ui/scrollable-nav";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sidebar } from "@/components/ui/sidebar";

export const pageSizes = [10, 20, 40, 60] as const;
type PageSize = (typeof pageSizes)[number];

interface AdminListProps {
  icon: ReactNode;
  title: string;
  onCreate?: () => void;
  filters: ReactNode;
  children: ReactNode;
  loading: boolean;
  summary: ReactNode;
  page: number;
  size: PageSize;
  totalPages: number;
  onPaginate: (pagination: { page: number; size?: PageSize }) => void;
}

export function AdminList({
  icon,
  title,
  onCreate,
  filters,
  children,
  loading,
  summary,
  page,
  size,
  totalPages,
  onPaginate,
}: AdminListProps) {
  const { t } = useTranslation();
  const fields = (
    <div
      role="group"
      aria-label={t("common:filter")}
      className="flex shrink-0 items-center gap-2 xl:flex-col xl:items-stretch xl:gap-3"
    >
      {filters}
    </div>
  );
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col xl:min-h-(--app-content-height) xl:flex-row xl:items-stretch">
      <ScrollableNav className="xl:hidden">
        {onCreate && (
          <>
            <Button
              icon={<PlusCircleIcon />}
              variant="solid"
              size="sm"
              className="shrink-0"
              onClick={onCreate}
            >
              {t("common:actions.add")}
            </Button>
            <div
              aria-hidden="true"
              className="mx-1 h-6 w-px shrink-0 bg-border"
            />
          </>
        )}
        {fields}
      </ScrollableNav>
      <Sidebar
        collapsible="none"
        className="hidden gap-4 overflow-y-auto px-4 py-5 xl:sticky xl:top-16 xl:flex xl:h-(--app-content-height) xl:w-64 xl:shrink-0 xl:flex-col xl:border-r xl:bg-card/30 xl:backdrop-blur-sm"
      >
        <PageTitle compact className="shrink-0" icon={icon}>
          {title}
        </PageTitle>
        {onCreate && (
          <Button
            icon={<PlusCircleIcon />}
            variant="solid"
            className="w-full shrink-0 justify-start"
            onClick={onCreate}
          >
            {t("common:actions.add")}
          </Button>
        )}
        <div className="flex shrink-0 flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <FilterIcon className="size-3.5" />
            {t("common:filter")}
          </div>
          {fields}
        </div>
      </Sidebar>
      <Card className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden rounded-none border-y-0 p-4 sm:p-6 lg:p-8 xl:h-(--app-content-height)">
        <ScrollArea className="@container min-h-0 flex-1 rounded-lg border shadow-sm ring-1 ring-border/50">
          <LoadingOverlay loading={loading} />
          {children}
        </ScrollArea>
        <footer className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="shrink-0 text-sm text-muted-foreground">
            {summary}
          </p>
          <div className="flex min-h-10 min-w-0 flex-wrap items-center gap-3">
            <Pagination
              size="sm"
              value={page}
              total={totalPages}
              onChange={(page) => onPaginate({ page })}
              className="max-w-full overflow-x-auto max-sm:[&_button]:size-7 max-sm:[&_button]:p-0"
            />
            <Field size="sm" className="w-32 sm:w-36">
              <FieldIcon>
                <ListOrderedIcon className="size-4" />
              </FieldIcon>
              <Select
                value={String(size)}
                onValueChange={(value) => {
                  const next = pageSizes.find(
                    (entry) => String(entry) === value
                  );
                  if (next) onPaginate({ size: next, page: 1 });
                }}
              >
                <SelectTrigger aria-label={t("common:pagination.page_size")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pageSizes.map((value) => (
                    <SelectItem key={value} value={String(value)}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </footer>
      </Card>
    </div>
  );
}
