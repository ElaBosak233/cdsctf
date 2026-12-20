import type { NoteView } from "@/models/note";
import { api, toSearchParams } from "@/utils/query";

export type GetNotesRequest = {
  challenge_id?: number;
  size?: number;
  page?: number;
  sorts?: string;
};

export async function getMyNotes(request: GetNotesRequest) {
  return api
    .get(`users/me/notes`, {
      searchParams: toSearchParams(request),
      cache: "no-store",
    })
    .json<{ notes: NoteView[]; total: number }>();
}

export type SaveNoteRequest = {
  content: string;
  challenge_id: number;
  public: boolean;
  expected_id?: NoteView["id"];
  expected_updated_at?: NoteView["updated_at"];
};

export async function saveMyNote(request: SaveNoteRequest) {
  return api
    .post(`users/me/notes`, { json: request })
    .json<{ note: NoteView }>();
}
