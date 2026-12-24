import type { Timestamp } from "@/types";
import { api } from "@/utils/query";

export type EventConnection = {
  id: string;
  client: string | null;
  ip: string;
  connected_at: Timestamp;
  types: string[] | null;
};

export type GameEventStatus = {
  configured: boolean;
  available: boolean;
  connections: EventConnection[] | null;
};

export function getGameEventStatus(gameId: number) {
  return api
    .get(`management/games/${gameId}/events`, { cache: "no-store" })
    .json<GameEventStatus>();
}

export function issueGameEventToken(gameId: number) {
  return api
    .post(`management/games/${gameId}/events/token`, { cache: "no-store" })
    .json<{ token: string }>();
}

export function revokeGameEventToken(gameId: number) {
  return api
    .delete(`management/games/${gameId}/events/token`, { retry: 0 })
    .json<Record<string, never>>();
}
