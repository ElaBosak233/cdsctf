# Game event stream

A bot or dashboard can subscribe to one game with Server-Sent Events (SSE). Each connection receives its own copy of the matching events.

## Connect

On the game's admin page, open **Event stream** and select **Generate key**. Copy the read-only `cds_evt_…` key into `CDS_EVENT_TOKEN` before closing the dialog. The key appears only once. All clients for this game share it. Rotating or revoking it disconnects clients using the old key.

Replace the host and game ID below. Send the key only in the authorization header.

```sh
curl -N -H "Authorization: Bearer $CDS_EVENT_TOKEN" \
  -H 'Accept: text/event-stream' \
  'https://ctf.example.org/api/games/42/events?client=QQ%20Bot&types=notice.published,challenge.blood_changed'
```

Both query parameters are optional. `client` is a display name of 1–64 characters without control characters. Names may repeat. `types` accepts comma-separated event names. Omit it for all visible events. Empty or unknown names return HTTP 400.

## Read events

```text
id: g42.18372
event: challenge.blood_changed
data: {"version":1,"id":"evt_M2a7","game_id":42,"occurred_at":"2026-12-23T10:24:36Z","type":"challenge.blood_changed","data":{"challenge":{"id":103,"title":"Baby Web","category":1},"rank":1,"previous_team":null,"team":{"id":17,"name":"Orbit"}}}

```

| [Event type](../crates/event/src/types/mod.rs) | Meaning |
| --- | --- |
| `game.started`, `game.ended` | The scheduled start or end time arrived. |
| `game.paused`, `game.resumed` | An administrator paused or resumed the game. |
| `game.frozen` | The scheduled freeze time arrived. Scoreboard blackout is a separate setting. |
| `challenge.released`, `challenge.withdrawn` | A challenge became available or unavailable. |
| `challenge.updated` | An enabled challenge's details or game settings changed. |
| `submission.correct` | A team received a correct verdict. |
| `challenge.blood_changed` | A top-three solve position changed. A null `previous_team` means a new award. A null `team` means a removal. |
| `notice.published`, `notice.updated` | A notice was posted or edited. |
| `notice.deleted` | A notice was removed. The payload contains its ID. |

## Reconnect

The first connection receives new events only. Deduplicate by the JSON `id`. Persist the SSE `id` after processing each event and send it on reconnect with `-H 'Last-Event-ID: g42.18372'`. Keep a cursor per game and reader. Sequence gaps are normal because games share a stream.

HTTP 400 indicates a malformed, cross-game or future cursor. On 410, report the gap and omit the cursor to resume live delivery. Check the key on 401 and game availability on 403. Back off on 429 or 503.

## Deployment and limits

API and worker replicas must share PostgreSQL, Valkey 9+ with the same key prefix, and NATS JetStream. Sticky sessions are unnecessary. Disable proxy buffering. Heartbeat comments arrive every 15 seconds. Connection records expire after 45 seconds without renewal. Each game allows 32 concurrent connections.

JetStream retains published events for up to 24 hours or 256 MiB across all games, whichever limit comes first. Publication can fail after a database commit. Replay rechecks visibility and skips superseded notices. Pauses and scoreboard blackouts suppress solve and blood events.
