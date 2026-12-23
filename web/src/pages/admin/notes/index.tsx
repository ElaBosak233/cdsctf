import { useQuery } from "@tanstack/react-query";
import { GlobeIcon, NotebookTextIcon, SearchIcon } from "lucide-react";
import {
  parseAsInteger,
  parseAsNumberLiteral,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { getAdminNotes } from "@/api/management/notes";
import { Avatar } from "@/components/ui/avatar";
import { Field, FieldIcon } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TextField } from "@/components/ui/text-field";
import { ChallengeChip } from "@/components/widgets/challenge-chip";
import { useDebounce } from "@/hooks/use-debounce";
import type { NoteView } from "@/models/note";
import { hasPermission, MANAGEMENT_USER_PERMISSION } from "@/models/user";
import { useAuthStore } from "@/storages/auth";
import { useConfigStore } from "@/storages/config";
import { cn } from "@/utils";
import { noteExcerpt } from "@/utils/note";
import { parseTimestamp } from "@/utils/time";
import { AdminList, pageSizes } from "../_blocks/admin-list";
import { CopyableId } from "../_blocks/copyable-id";
import { NoteActions, NoteVisibility } from "./review";

const maxPage = 0xffff_ffff; // The management API accepts an unsigned 32-bit page number.
const filters = {
  visibility: parseAsStringLiteral(["public", "private"] as const),
  page: parseAsInteger.withDefault(1),
  size: parseAsNumberLiteral(pageSizes).withDefault(10),
};

function NoteRow({ note }: { note: NoteView }) {
  const { t, i18n } = useTranslation();
  const canManageUsers = useAuthStore((state) =>
    hasPermission(state.user?.permissions, MANAGEMENT_USER_PERMISSION)
  );
  const excerpt = noteExcerpt(note.content);
  const name = note.user_name || `#${note.user_id}`;
  const updated = parseTimestamp(note.updated_at);
  return (
    <TableRow className="[&>td]:py-3 @max-[48rem]:grid @max-[48rem]:grid-cols-[minmax(0,1fr)_auto] @max-[48rem]:items-center @max-[48rem]:gap-3 @max-[48rem]:p-4 @max-[48rem]:[&>td]:p-0">
      <TableCell className="min-w-0 @max-[48rem]:col-span-2">
        <div className="flex min-w-0 items-center gap-3">
          <NotebookTextIcon
            aria-hidden
            className="size-8 shrink-0 rounded-lg bg-primary/10 p-2 text-primary"
          />
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "line-clamp-2 wrap-anywhere text-[13px] leading-5 @min-[64rem]:line-clamp-1",
                excerpt ? "text-foreground/90" : "text-muted-foreground"
              )}
            >
              {excerpt || t("challenge:notes_panel.no_preview")}
            </p>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <CopyableId id={note.id} />
              <ChallengeChip
                categoryId={note.challenge_category}
                title={note.challenge_title || `#${note.challenge_id}`}
              />
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell className="min-w-0">
        <Link
          to={
            canManageUsers
              ? `/admin/users/${note.user_id}`
              : `/users/${note.user_id}`
          }
          className="inline-flex max-w-full items-center gap-2 rounded-md align-middle hover:underline focus-visible:ring-2"
        >
          <Avatar
            className="size-8 shrink-0"
            src={
              note.user_avatar_hash &&
              `/api/media?hash=${note.user_avatar_hash}`
            }
            fallback={name.charAt(0)}
          />
          <span className="truncate">{name}</span>
        </Link>
      </TableCell>
      <TableCell className="@max-[48rem]:text-right">
        <NoteVisibility note={note} />
      </TableCell>
      <TableCell>
        <time
          className="text-xs text-muted-foreground"
          dateTime={note.updated_at}
        >
          {updated?.toLocaleString(i18n.language, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
      </TableCell>
      <TableCell>
        <NoteActions note={note} />
      </TableCell>
    </TableRow>
  );
}

export default function Index() {
  const { t } = useTranslation();
  const site = useConfigStore((state) => state.config?.meta?.title);
  const userId = useAuthStore((state) => state.user?.id);
  const [{ visibility, page: rawPage, size }, setFilters] =
    useQueryStates(filters);
  // Keep searches for private note text out of the browser URL.
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 200);
  const page = rawPage >= 1 && rawPage <= maxPage ? rawPage : 1;
  const params = {
    q: q || undefined,
    public: visibility === null ? undefined : visibility === "public",
    page,
    size,
  };
  const query = useQuery({
    queryKey: ["admin", "notes", userId, params],
    queryFn: () => getAdminNotes(params),
    enabled: userId != null,
    gcTime: 0,
    retry: 1,
    meta: { suppressErrorToast: true },
  });
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const loading = query.isPending || q !== search.trim();
  useEffect(() => {
    if (!loading && query.isSuccess && rawPage !== Math.min(page, pages))
      void setFilters({ page: Math.min(page, pages) });
  }, [loading, rawPage, page, pages, query.isSuccess, setFilters]);
  return (
    <>
      <title>{`${t("admin:notes._")} - ${site}`}</title>
      <AdminList
        title={t("admin:notes._")}
        icon={<NotebookTextIcon />}
        filters={
          <>
            <Field size="sm" className="max-xl:w-56 max-xl:shrink-0">
              <FieldIcon>
                <SearchIcon />
              </FieldIcon>
              <TextField
                type="search"
                value={search}
                placeholder={t("admin:notes.search_placeholder")}
                aria-label={t("admin:notes.search")}
                onChange={(event) => {
                  setSearch(event.target.value);
                  if (page !== 1) void setFilters({ page: 1 });
                }}
              />
            </Field>
            <Field size="sm" className="max-xl:w-40">
              <FieldIcon>
                <GlobeIcon />
              </FieldIcon>
              <Select
                value={visibility ?? "all"}
                onValueChange={(value) =>
                  void setFilters({
                    visibility:
                      value === "public" || value === "private" ? value : null,
                    page: 1,
                  })
                }
              >
                <SelectTrigger aria-label={t("admin:notes.visibility")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("admin:notes.all")}</SelectItem>
                  <SelectItem value="public">
                    {t("common:note_editor.public")}
                  </SelectItem>
                  <SelectItem value="private">
                    {t("common:note_editor.private")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </>
        }
        loading={loading}
        summary={query.data && t("admin:notes.result_count", { count: total })}
        page={page}
        size={size}
        totalPages={pages}
        onPaginate={(next) => void setFilters(next)}
      >
        <Table aria-busy={loading} className="table-fixed @max-[48rem]:block">
          <TableHeader className="sticky top-0 z-2 border-b bg-muted/80 backdrop-blur-sm [&_th]:bg-muted/95 @max-[48rem]:sr-only">
            <TableRow>
              <TableHead>{t("admin:notes.subject")}</TableHead>
              <TableHead className="w-40">{t("admin:notes.author")}</TableHead>
              <TableHead className="w-28">
                {t("admin:notes.visibility")}
              </TableHead>
              <TableHead className="w-48">
                {t("challenge:updated_at")}
              </TableHead>
              <TableHead className="w-28 text-center">
                {t("admin:notes.actions")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="@max-[48rem]:block">
            {loading || query.isError || !total ? (
              <TableRow className="@max-[48rem]:block">
                <TableCell
                  colSpan={5}
                  className="h-40 text-center text-muted-foreground @max-[48rem]:flex @max-[48rem]:items-center @max-[48rem]:justify-center"
                >
                  {!loading &&
                    (query.isError ? (
                      <p role="alert">{t("admin:notes.load_error")}</p>
                    ) : (
                      t(
                        q || visibility
                          ? "admin:notes.no_results"
                          : "admin:notes.empty"
                      )
                    ))}
                </TableCell>
              </TableRow>
            ) : (
              query.data?.notes.map((note) => (
                <NoteRow key={note.id} note={note} />
              ))
            )}
          </TableBody>
        </Table>
      </AdminList>
    </>
  );
}
