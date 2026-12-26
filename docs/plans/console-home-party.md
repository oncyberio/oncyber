# Party on the console home

Where the work stands, so that it can be built on. Nothing on this branch
changes what a visitor sees yet, apart from the shared sidebar's keyboard
handling. It type-checks. `useParty.ts` has no tests and nothing imports it.

## What this branch adds

| File                                                     | What it is                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/ui/components/Sidebar/index.tsx`               | The shared sidebar opens on either side (`side`), without a shade when the page beside it matters (`shade={false}`), with a `note` in the title row and `data-*` marks for the page's input code. It focuses `[data-preferred]` first. Left and right arrows move through its controls. |
| `frontend/styles/brand/sidebar.ts`                       | `sidebarRows`: the introduction, labelled sections and rows that the sign-in sidebar uses, for any sidebar's content.                                                                                                                                                                   |
| `frontend/features/landing-carousel/console/useParty.ts` | `useParty(social)`: the party Home shows and what a visitor can do with it. `usePartyRoster(...)`: the friends beside the visitor's avatar. Taken out of `Social.tsx`, which still has its own copy.                                                                                    |
| `frontend/features/landing-carousel/components/Icon.tsx` | Icons `chat`, `invite`, `link` and `share`.                                                                                                                                                                                                                                             |

`PartyTools` is exported by both `useParty.ts` and `Social.tsx`. Rename one
when they meet.

## What the lobby server allows

`multiplayer/src/world/groups.ts`:

-   `create {name, memberIds}` makes a party and invites in one step.
-   Only the party's owner can `invite` by name. Everyone in it can pass on
    the link (`/?lobby=1&group=<joinCode>`).
-   8 people in a party, 4 parties per visitor, 8 pending invitations.
-   An invitation lapses after 120 seconds, an offered trip after 30.
-   The page gives up on an answer after 8 seconds. The answer to `create`
    arrives before the snapshot with the new party, so `joinCode` has to be
    waited for in a later snapshot.
-   Party previews and trips to games (`groupPreviewSupported`,
    `gameTravelSupported`) need the lobby server that is on this branch. The
    page goes without them on an older server.

## The design so far

The Party page is one left `Sidebar`, `shade={false}`, so that friends stay
in view beside it.

1.  **Introduction.** Portraits of who is in, then a dashed plus. The party's
    name and its state.
2.  **One white button**, `data-preferred`: "Invite with a link". It starts
    the party and copies the link in one press, then reads "Copy invite
    link", then "Link copied". A share button beside it where the browser
    has `navigator.share`. Below: "Anyone with this link can join."
3.  **Title row:** "2 of 8".
4.  **Sections:** In the party (You, Host, where each one is). On this screen
    (local players, "Add a second player", "Controls"). In the lobby, by
    name, with a search field above six people, a chat button for a direct
    message, and "Invite", which turns into "Invited".
5.  **Leave party** last and quiet.
6.  **States to draw:** connecting, offline with Retry, no one in the lobby,
    a full party, a guest of someone else's party (link only), a server
    without parties ("Copy lobby link").

Invitations and offered trips are cards: "{name} invited you to {party}."
with "Join party" and "Not now". One style in three places: on top of the
sidebar, inside the chat as `notices`, and above Home's footer when both are
closed.

## Things that are easy to miss

-   Copying after a request loses the press that Safari asks for. Hand
    `ClipboardItem` a promise first, then try `writeText`, then show the link
    in a field.
-   Closing the sidebar has to cancel a copy that is still waiting.
-   A control that disappears while it has focus (Invite, Join) must pass its
    focus on, to `[data-preferred]`.
-   `useController.ts` sends pads to the first
    `dialog[open], [role="dialog"][aria-modal="true"]` it finds. Two open
    dialogs need an order.
-   `PartyButton` in `Chrome.tsx` carries both `data-console-party` and
    `data-console-chat`. The round chat button takes the second one over.
-   `Social.tsx` portals the last message into `.message-dock`, above the
    footer.
-   Tests that describe the old modal: `Social.test.tsx`,
    `SocialSession.test.tsx`, `Chrome.test.tsx`.
-   The lines in `docs/brand/README.md` about the Party and chat sidebar.
