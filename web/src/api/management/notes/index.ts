import type { NoteView } from "@/models/note";
import { api, toSearchParams } from "@/utils/query";

export interface AdminNoteFilters {
  q?: string;
  public?: boolean;
  page: number;
  size: number;
}

export function getAdminNotes(filters: AdminNoteFilters) {
  return api
    .get("management/notes", {
      searchParams: toSearchParams(filters),
      cache: "no-store",
    })
    .json<{ notes: NoteView[]; total: number }>();
}

export function makeNotePrivate({ id, updated_at }: NoteView) {
  return api.patch(`management/notes/${id}`, {
    searchParams: { updated_at },
    json: { public: false },
  });
}

export function deleteAdminNote({ id, updated_at }: NoteView) {
  return api.delete(`management/notes/${id}`, { searchParams: { updated_at } });
}
