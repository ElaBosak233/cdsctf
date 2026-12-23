import type { NoteView } from "@/models/note";
import { api, toSearchParams } from "@/utils/query";

export type GetNotesRequest = {
  id?: number;
  user_id?: number;
  challenge_id?: number;
  size?: number;
  page?: number;
  sorts?: string;
};

export async function listNotes(request: GetNotesRequest) {
  return api
    .get(`notes`, {
      searchParams: toSearchParams(request),
      cache: "no-store",
    })
    .json<{ notes: NoteView[]; total: number }>();
}
