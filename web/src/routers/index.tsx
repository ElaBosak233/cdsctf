import { createBrowserRouter, redirect } from "react-router";
import { ErrorBoundary } from "@/components/utils/error-boundary";
import { HydrateFallback } from "@/components/utils/hydrate-fallback";
import type { AccessPolicy } from "@/components/utils/route-access-boundary";
import {
  BASIC_PERMISSION,
  MANAGEMENT_BULLETIN_PERMISSION,
  MANAGEMENT_CHALLENGE_PERMISSION,
  MANAGEMENT_CLUSTER_PERMISSION,
  MANAGEMENT_CONFIG_PERMISSION,
  MANAGEMENT_GAME_PERMISSION,
  MANAGEMENT_NOTE_PERMISSION,
  MANAGEMENT_PERMISSIONS,
  MANAGEMENT_USER_PERMISSION,
} from "@/models/user";

const router = createBrowserRouter([
  {
    hydrateFallbackElement: <HydrateFallback />,
    errorElement: <ErrorBoundary />,
    path: "/",
    lazy: async () => ({
      Component: (await import("@/pages/layout")).default,
    }),
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import("@/pages")).default,
        }),
      },
      {
        path: "users",
        children: [
          {
            path: ":user_id",
            lazy: async () => ({
              Component: (await import("@/pages/users/user_id/layout")).default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/users/user_id")).default,
                }),
              },
            ],
          },
        ],
      },
      {
        path: "playground",
        handle: {
          access: { permissions: [BASIC_PERMISSION] } satisfies AccessPolicy,
        },
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("@/pages/playground")).default,
            }),
          },
          {
            path: ":challenge_id",
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/playground/challenge_id"))
                    .default,
                }),
              },
            ],
          },
        ],
      },
      {
        path: "games",
        lazy: async () => ({
          Component: (await import("@/pages/games/layout")).default,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("@/pages/games")).default,
            }),
          },
          {
            path: ":game_id",
            lazy: async () => ({
              Component: (await import("@/pages/games/game_id/layout")).default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/games/game_id")).default,
                }),
              },
              {
                path: "team",
                handle: {
                  access: {
                    permissions: [BASIC_PERMISSION],
                  } satisfies AccessPolicy,
                },
                lazy: async () => ({
                  Component: (await import("@/pages/games/game_id/team/layout"))
                    .default,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("@/pages/games/game_id/team"))
                        .default,
                    }),
                  },
                  {
                    path: "members",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/games/game_id/team/members")
                      ).default,
                    }),
                  },
                  {
                    path: "writeup",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/games/game_id/team/writeup")
                      ).default,
                    }),
                  },
                ],
              },
              {
                path: "challenges",
                handle: {
                  access: {
                    permissions: [BASIC_PERMISSION],
                  } satisfies AccessPolicy,
                },
                lazy: async () => ({
                  Component: (await import("@/pages/games/game_id/challenges"))
                    .default,
                }),
              },
              {
                path: "scoreboard",
                lazy: async () => ({
                  Component: (await import("@/pages/games/game_id/scoreboard"))
                    .default,
                }),
              },
            ],
          },
        ],
      },
      {
        path: "bulletins",
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("@/pages/bulletins")).default,
            }),
          },
          {
            path: ":bulletin_id",
            lazy: async () => ({
              Component: (await import("@/pages/bulletins/bulletin_id"))
                .default,
            }),
          },
        ],
      },
      {
        path: "account",
        children: [
          {
            path: "login",
            lazy: async () => ({
              Component: (await import("@/pages/account/login")).default,
            }),
          },
          {
            path: "register",
            lazy: async () => ({
              Component: (await import("@/pages/account/register")).default,
            }),
          },
          {
            path: "forget",
            lazy: async () => ({
              Component: (await import("@/pages/account/forget")).default,
            }),
          },
          {
            path: "idps/:idp_id",
            lazy: async () => ({
              Component: (await import("@/pages/account/idps")).default,
            }),
          },
          {
            path: "idps/:idp_id/register",
            lazy: async () => ({
              Component: (await import("@/pages/account/idps/register"))
                .default,
            }),
          },
          {
            path: "settings",
            handle: {
              access: { authenticated: true } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/account/settings/layout"))
                .default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/account/settings")).default,
                }),
              },
              {
                path: "password",
                lazy: async () => ({
                  Component: (await import("@/pages/account/settings/password"))
                    .default,
                }),
              },
              {
                path: "emails",
                lazy: async () => ({
                  Component: (await import("@/pages/account/settings/emails"))
                    .default,
                }),
              },
              {
                path: "idps",
                lazy: async () => ({
                  Component: (await import("@/pages/account/settings/idps"))
                    .default,
                }),
              },
              {
                path: "personal-access-tokens",
                lazy: async () => ({
                  Component: (
                    await import(
                      "@/pages/account/settings/personal-access-tokens"
                    )
                  ).default,
                }),
              },
              {
                path: "delete",
                lazy: async () => ({
                  Component: (await import("@/pages/account/settings/delete"))
                    .default,
                }),
              },
            ],
          },
        ],
      },
      {
        path: "admin",
        handle: {
          access: {
            authenticated: true,
            anyPermissions: [...MANAGEMENT_PERMISSIONS],
          } satisfies AccessPolicy,
        },
        lazy: async () => ({
          Component: (await import("@/pages/admin/layout")).default,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("@/pages/admin")).default,
            }),
          },
          {
            path: "platform",
            handle: {
              access: {
                permissions: [MANAGEMENT_CONFIG_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/platform")).default,
            }),
          },
          {
            path: "bulletins",
            handle: {
              access: {
                permissions: [MANAGEMENT_BULLETIN_PERMISSION],
              } satisfies AccessPolicy,
            },
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/admin/bulletins")).default,
                }),
              },
              {
                path: "new",
                loader: () => redirect("/admin/bulletins?create=1"),
              },
              {
                path: ":bulletin_id",
                lazy: async () => ({
                  Component: (
                    await import("@/pages/admin/bulletins/bulletin_id")
                  ).default,
                }),
              },
            ],
          },
          {
            path: "notes",
            handle: {
              access: {
                permissions: [MANAGEMENT_NOTE_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/notes")).default,
            }),
          },
          {
            path: "mailbox",
            handle: {
              access: {
                permissions: [MANAGEMENT_CONFIG_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/mailbox")).default,
            }),
          },
          {
            path: "captcha",
            handle: {
              access: {
                permissions: [MANAGEMENT_CONFIG_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/captcha")).default,
            }),
          },
          {
            path: "idps/:idp_id?",
            loader: ({ params }) =>
              redirect(
                params.idp_id
                  ? `/admin/auth/${encodeURIComponent(params.idp_id)}`
                  : "/admin/auth"
              ),
          },
          {
            path: "auth",
            handle: {
              access: {
                permissions: [MANAGEMENT_CONFIG_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/auth")).default,
            }),
            children: [
              {
                path: ":idp_id",
                lazy: async () => ({
                  Component: (await import("@/pages/admin/auth/idp_id"))
                    .default,
                }),
              },
            ],
          },
          {
            path: "challenges",
            handle: {
              access: {
                permissions: [MANAGEMENT_CHALLENGE_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/challenges/layout"))
                .default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/admin/challenges")).default,
                }),
              },
              {
                path: ":challenge_id",
                lazy: async () => ({
                  Component: (
                    await import("@/pages/admin/challenges/challenge_id/layout")
                  ).default,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/challenges/challenge_id")
                      ).default,
                    }),
                  },
                  {
                    path: "checker",
                    lazy: async () => ({
                      Component: (
                        await import(
                          "@/pages/admin/challenges/challenge_id/checker"
                        )
                      ).default,
                    }),
                  },
                  {
                    path: "attachments",
                    lazy: async () => ({
                      Component: (
                        await import(
                          "@/pages/admin/challenges/challenge_id/attachments"
                        )
                      ).default,
                    }),
                  },
                  {
                    path: "instance",
                    lazy: async () => ({
                      Component: (
                        await import(
                          "@/pages/admin/challenges/challenge_id/instance"
                        )
                      ).default,
                    }),
                  },
                  {
                    path: "writeup",
                    lazy: async () => ({
                      Component: (
                        await import(
                          "@/pages/admin/challenges/challenge_id/writeup"
                        )
                      ).default,
                    }),
                  },
                ],
              },
            ],
          },
          {
            path: "instances",
            Component: HydrateFallback,
            loader: ({ request }) =>
              redirect(
                `/admin/cluster/instances${new URL(request.url).search}`
              ),
          },
          {
            path: "cluster",
            handle: {
              access: {
                permissions: [MANAGEMENT_CLUSTER_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/cluster/layout")).default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/admin/cluster")).default,
                }),
              },
              {
                path: "access",
                lazy: async () => ({
                  Component: (await import("@/pages/admin/cluster/access"))
                    .default,
                }),
              },
              {
                path: "network",
                lazy: async () => ({
                  Component: (await import("@/pages/admin/cluster/network"))
                    .default,
                }),
              },
              {
                path: "instances",
                lazy: async () => ({
                  Component: (await import("@/pages/admin/instances")).default,
                }),
              },
            ],
          },
          {
            path: "games",
            handle: {
              access: {
                permissions: [MANAGEMENT_GAME_PERMISSION],
              } satisfies AccessPolicy,
            },
            lazy: async () => ({
              Component: (await import("@/pages/admin/games/layout")).default,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/admin/games")).default,
                }),
              },
              {
                path: ":game_id",
                lazy: async () => ({
                  Component: (
                    await import("@/pages/admin/games/game_id/layout")
                  ).default,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("@/pages/admin/games/game_id"))
                        .default,
                    }),
                  },
                  {
                    path: "challenges",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/games/game_id/challenges")
                      ).default,
                    }),
                  },
                  {
                    path: "teams",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/games/game_id/teams")
                      ).default,
                    }),
                  },
                  {
                    path: "notices",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/games/game_id/notices")
                      ).default,
                    }),
                  },
                  {
                    path: "events",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/games/game_id/events")
                      ).default,
                    }),
                  },
                  {
                    path: "submissions",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/games/game_id/submissions")
                      ).default,
                    }),
                  },
                ],
              },
            ],
          },
          {
            path: "users",
            handle: {
              access: {
                permissions: [MANAGEMENT_USER_PERMISSION],
              } satisfies AccessPolicy,
            },
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import("@/pages/admin/users")).default,
                }),
              },
              {
                path: ":user_id",
                lazy: async () => ({
                  Component: (
                    await import("@/pages/admin/users/user_id/layout")
                  ).default,
                }),
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      Component: (await import("@/pages/admin/users/user_id"))
                        .default,
                    }),
                  },
                  {
                    path: "emails",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/users/user_id/emails")
                      ).default,
                    }),
                  },
                  {
                    path: "password",
                    lazy: async () => ({
                      Component: (
                        await import("@/pages/admin/users/user_id/password")
                      ).default,
                    }),
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        path: "about",
        lazy: async () => ({
          Component: (await import("@/pages/about")).default,
        }),
      },
      {
        path: "*",
        lazy: async () => ({
          Component: (await import("@/pages/sigtrap/e404")).default,
        }),
      },
    ],
  },
]);

export default router;
