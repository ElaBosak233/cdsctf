//! Public game events. These small snapshots deliberately exclude database
//! models, submitted flags, contact information and staff-only metadata.

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Event {
    pub version: u8,
    pub id: String,
    pub game_id: i64,
    #[serde(with = "time::serde::rfc3339")]
    pub occurred_at: OffsetDateTime,
    #[serde(flatten)]
    pub payload: EventPayload,
}

impl Event {
    pub fn new(game_id: i64, payload: EventPayload) -> Self {
        Self {
            version: 1,
            id: format!("evt_{}", nanoid::nanoid!()),
            game_id,
            occurred_at: OffsetDateTime::now_utc(),
            payload,
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Challenge {
    pub id: i64,
    pub title: String,
    pub category: i32,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Team {
    pub id: i64,
    pub name: String,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Notice {
    pub id: i64,
    pub challenge_id: Option<i64>,
    pub title: String,
    pub content: String,
    #[serde(with = "time::serde::rfc3339")]
    pub updated_at: OffsetDateTime,
}

// Keep the wire name, filter allowlist and SSE event field in lockstep.
macro_rules! event_payloads {
    ($($name:ident { $($fields:tt)* } => $kind:literal),+ $(,)?) => {
        #[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
        #[serde(tag = "type", content = "data")]
        pub enum EventPayload {
            $(#[serde(rename = $kind)] $name { $($fields)* },)+
        }

        impl EventPayload {
            pub const KINDS: &'static [&'static str] = &[$($kind),+];

            pub fn kind(&self) -> &'static str {
                match self {
                    $(Self::$name { .. } => $kind,)+
                }
            }
        }
    };
}

event_payloads! {
    GameStarted { title: String } => "game.started",
    GamePaused { title: String } => "game.paused",
    GameResumed { title: String } => "game.resumed",
    GameFrozen { title: String } => "game.frozen",
    GameEnded { title: String } => "game.ended",
    ChallengeReleased { challenge: Challenge } => "challenge.released",
    ChallengeWithdrawn { challenge: Challenge } => "challenge.withdrawn",
    ChallengeUpdated { challenge: Challenge } => "challenge.updated",
    SubmissionCorrect {
        submission_id: i64,
        #[serde(with = "time::serde::rfc3339")]
        submitted_at: OffsetDateTime,
        team: Team,
        challenge: Challenge,
    } => "submission.correct",
    BloodChanged {
        challenge: Challenge,
        rank: i64,
        previous_team: Option<Team>,
        team: Option<Team>,
    } => "challenge.blood_changed",
    NoticePublished { notice: Notice } => "notice.published",
    NoticeUpdated { notice: Notice } => "notice.updated",
    NoticeDeleted { notice_id: i64 } => "notice.deleted",
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_contract_keeps_cursor_separate_from_business_id() {
        let event = Event::new(42, EventPayload::NoticeDeleted { notice_id: 3 });
        let json = serde_json::to_value(&event).unwrap();
        assert_eq!(json["game_id"], 42);
        assert_eq!(json["version"], 1);
        assert_eq!(json["type"], "notice.deleted");
        assert_eq!(json["data"], serde_json::json!({"notice_id":3}));
        assert!(event.id.starts_with("evt_"));
        assert_eq!(serde_json::from_value::<Event>(json).unwrap(), event);
    }
}
