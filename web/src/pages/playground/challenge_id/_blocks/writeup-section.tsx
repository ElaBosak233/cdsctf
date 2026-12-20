import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  LightbulbIcon,
  NotebookTextIcon,
} from "lucide-react";
import { useContext, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { listNotes } from "@/api/notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { MarkdownRender } from "@/components/ui/markdown-render";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Typography } from "@/components/ui/typography";
import type { NoteView } from "@/models/note";
import { noteExcerpt } from "@/utils/note";
import { parseTimestamp } from "@/utils/time";
import { useReadingParams } from "../../params";
import { Context } from "../context";

function NoteAuthor({ note }: { note: NoteView }) {
  const { t, i18n } = useTranslation();
  const name = note.user_name || `#${note.user_id}`;
  const updated = parseTimestamp(note.updated_at);
  return (
    <span className="flex min-w-0 flex-1 basis-36 items-center gap-2.5">
      <Avatar
        src={
          note.user_avatar_hash && `/api/media?hash=${note.user_avatar_hash}`
        }
        fallback={name.charAt(0)}
        className="size-8 text-sm"
        aria-hidden
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold">{name}</span>
        {updated && (
          <time
            dateTime={note.updated_at}
            className="font-mono text-xs text-muted-foreground"
          >
            <span className="sr-only">{t("challenge:updated_at")} </span>
            {updated.toLocaleString(i18n.language, {
              dateStyle: "short",
              timeStyle: "short",
              hour12: false,
            })}
          </time>
        )}
      </span>
    </span>
  );
}

function Article({
  content,
  skipHtml,
}: {
  content: string;
  skipHtml?: boolean;
}) {
  return (
    <ScrollArea className="min-h-0 min-w-0 flex-1 overflow-hidden">
      <Typography className="min-w-0 wrap-anywhere pr-3 pb-6">
        <MarkdownRender src={content} skipHtml={skipHtml} />
      </Typography>
    </ScrollArea>
  );
}

function PanelMessage({
  icon: Icon = NotebookTextIcon,
  message,
}: {
  icon?: typeof NotebookTextIcon;
  message: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-3 overflow-y-auto px-3 py-4 text-center text-sm text-muted-foreground">
      <Icon className="size-6 shrink-0" />
      <p role="status">{message}</p>
    </div>
  );
}

export function WriteupSection() {
  const { t } = useTranslation();
  const { challenge } = useContext(Context);
  const [params, setParams] = useReadingParams();
  const { display, writeup_view: view, note_id: noteId, page } = params;
  const size = Math.min(params.size, 100);
  const challengeId = challenge?.id;
  const detail = view === "note";
  const official = view === "writeup";
  const browsingNotes = display === "writeup" && !official;
  const backButton = useRef<HTMLButtonElement>(null);
  const openedNote = useRef<number | null>(null);
  useEffect(() => {
    if (detail && openedNote.current != null) backButton.current?.focus();
  }, [detail]);

  const request = detail
    ? { id: noteId ?? undefined }
    : { page, size, sorts: "-updated_at,-id" };
  const query = useQuery({
    queryKey: ["public_notes", challengeId, request],
    queryFn: () => listNotes({ challenge_id: challengeId, ...request }),
    enabled:
      browsingNotes && challengeId != null && (!detail || noteId != null),
    gcTime: 0,
    // Ky already retries transient GET failures.
    retry: false,
    meta: { suppressErrorToast: true },
  });
  const pageCount = Math.max(1, Math.ceil((query.data?.total ?? 0) / size));
  const outOfRange =
    browsingNotes && !detail && query.isSuccess && page > pageCount;
  useEffect(() => {
    if (outOfRange) setParams({ page: pageCount });
  }, [outOfRange, pageCount, setParams]);

  if (!challenge) return null;
  if (official) {
    return challenge.has_writeup && challenge.writeup?.trim() ? (
      <Article content={challenge.writeup} />
    ) : (
      <PanelMessage
        icon={LightbulbIcon}
        message={t("challenge:writeup_empty")}
      />
    );
  }

  const notes =
    query.data?.notes.filter(
      (note) => note.public && note.challenge_id === challengeId
    ) ?? [];
  const selected =
    detail && query.isSuccess
      ? notes.find((note) => note.id === noteId)
      : undefined;

  function renderNotes() {
    if (detail && noteId == null) {
      return <PanelMessage message={t("challenge:notes_panel.unavailable")} />;
    }
    if (query.isPending || outOfRange || (query.isFetching && !notes.length)) {
      return (
        <div
          className="relative min-h-0 flex-1"
          role="status"
          aria-label={t("common:loading")}
        >
          <LoadingOverlay loading />
        </div>
      );
    }
    if (query.isError) {
      return (
        <PanelMessage
          icon={CircleAlertIcon}
          message={t("challenge:notes_panel.load_error")}
        />
      );
    }
    if (detail) {
      if (!selected) {
        return (
          <PanelMessage message={t("challenge:notes_panel.unavailable")} />
        );
      }
      return selected.content.trim() ? (
        <Article key={selected.id} content={selected.content} skipHtml />
      ) : (
        <PanelMessage message={t("challenge:notes_panel.no_content")} />
      );
    }
    if (!notes.length) {
      return <PanelMessage message={t("challenge:notes_panel.empty")} />;
    }

    return (
      <>
        <ScrollArea
          key={page}
          className="min-h-0 min-w-0 flex-1 overflow-hidden"
        >
          <div className="flex flex-col gap-3 p-1 pr-3 pb-3">
            {notes.map((note) => (
              <Card
                key={note.id}
                interactive
                render={<button type="button" />}
                className="flex min-w-0 flex-col gap-2 p-3"
                ref={(card) => {
                  if (card && openedNote.current === note.id) {
                    openedNote.current = null;
                    card.focus();
                  }
                }}
                onClick={() => {
                  openedNote.current = note.id;
                  void setParams({ writeup_view: "note", note_id: note.id });
                }}
              >
                <span className="flex w-full min-w-0 items-center gap-2">
                  <NoteAuthor note={note} />
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                </span>
                <span className="line-clamp-2 wrap-anywhere text-sm leading-relaxed text-muted-foreground">
                  {noteExcerpt(note.content) ||
                    t("challenge:notes_panel.no_preview")}
                </span>
              </Card>
            ))}
          </div>
        </ScrollArea>
        {pageCount > 1 && (
          <nav
            aria-label={t("common:pagination._")}
            className="flex items-center justify-center gap-1"
          >
            <Button
              size="sm"
              square
              icon={<ChevronLeftIcon />}
              aria-label={t("challenge:notes_panel.previous")}
              disabled={page <= 1}
              onClick={() => void setParams({ page: page - 1 })}
            />
            <span className="font-mono text-xs text-muted-foreground">
              {page} / {pageCount}
            </span>
            <Button
              size="sm"
              square
              icon={<ChevronRightIcon />}
              aria-label={t("challenge:notes_panel.next")}
              disabled={page >= pageCount}
              onClick={() => void setParams({ page: page + 1 })}
            />
          </nav>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {detail && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={backButton}
            size="sm"
            square
            className="shrink-0 px-0"
            icon={<ChevronLeftIcon />}
            aria-label={t("challenge:notes_panel.back")}
            onClick={() =>
              void setParams({ writeup_view: null, note_id: null })
            }
          />
          {selected && <NoteAuthor note={selected} />}
        </div>
      )}
      {renderNotes()}
    </div>
  );
}
