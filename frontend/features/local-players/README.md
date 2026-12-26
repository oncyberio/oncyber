# Local players

The same `LocalPlayersProvider` surrounds Console Home and the 3D lobby in
`features/landing-carousel/index.tsx`. On Home, open **Party** in the
bottom left and choose **Play locally**. In the lobby, open
**People → Add local player**. On Home a second controller can also
press any button. With just one controller, choose
**Use keyboard + controller** to let Player 1 keep the keyboard.

## The sidebar

`PlayerSetup` is the shared sidebar (`ui/components/Sidebar`) at the left,
one page at a time:

-   **Local players**: who plays on this screen, the seat that is free, and
    without a second controller the guide that connects one.
-   **Player 2**, for a controller on its way in: try on an avatar with left
    and right, then **Play as guest** or **Sign in with phone**. An avatar
    somebody here wears is never offered. On Home this page opens on its
    own, and closes once they are in: they appear beside you on the stage.
-   **Someone who joined**, and how to remove them.

Any controller can move around, go back and say that everyone is in. Only
the host's, or the one that is joining, presses the rest.

Open it with `useLocalPlayers().open()`, or `open(index)` for one controller's
own page. One sidebar is up at a time: the provider's `onOpen` closes the
panel it was opened from and returns the way back to it, which is what
**Back** does. Beside the stage nothing is dimmed (`shade`).

## Playing with friends

**Invite with a link**, on the Party page, starts a party and copies its
link. A friend opens it and is in. Either player can also add controllers.
The Party page shows friends in the party and extra seats on this screen
separately. Leaving a party leaves local seats in place. Only online
members can receive messages or invitations.

On Games and Galleries, everyone in the party and every seat added on this
device stands beside your avatar, and counts as a person when games are
ordered and offered. Local seats use the same characters as the sidebar,
including while reconnecting a controller. Home matches online
models against the built-in catalog and uses a Regular for unrecognized
models. How the party stands, joins and starts a game:
[docs/console-home.md](../../../docs/console-home.md).

A party goes to a gallery by a trip through the lobby, and so to a game on
a lobby server that can't keep a party across pages. A host with a single
active party can browse public games and galleries on Home while friends see
the selection in the lobby. Only the public catalog ID travels over the
connection. **Invite party** makes a separate offer. A friend still on Home
can choose **Review in lobby**. Each friend chooses **Join trip** or
**Stay here** in the lobby. Browsing, opening the invite and reviewing a
trip never accept it.

The server in `multiplayer` advertises `groupPreviewSupported` and
`gameTravelSupported` separately. A frontend-only rollout keeps
existing chat and group invitations on older servers. To test changes
to those capabilities, run `npm --prefix multiplayer run test:lobby-world`
and test against a matching v2 lobby with two independent browser sessions.

## Local game input

Home, the lobby and supported games share `features/controller/localPlayers.ts`.
Confirming a guest reserves their controller and avatar for this tab. Up to
three guests can join P1. A disconnected pad has 20 seconds to reconnect.
Games set their own player limits. Use the SDK's player input to read each pad.

For custom account pairing, pass a `session` matching `LocalSession` in
`LocalPlayers.tsx`. The default session supports guests only.

-   `players` contains the other players on this device in display order.
    The host is always P1. Supply the browser gamepad index (it may be sparse),
    a display name and optionally a Regular character ID. Keep disconnected
    players in this list to show the reconnect prompt.
-   `guest(index, characterId)` and `remove(index)` update that list. Reject on failure.
    The UI never derives account access or guest credentials from these rows.
-   Supply `pair(index, show, signal)` to enable **Sign in with phone**.
    Call `show({url, expiresAt})` once with a short-lived, same-origin HTTPS
    pairing link and an expiry in milliseconds since the Unix epoch.
    The UI encodes it on-device. Keep the promise pending until the player
    explicitly approves, then publish the player in `players` and resolve.
    Reject on failure or decline. Cancel the pending request on abort.
-   Render `PhoneApproval` on the pairing route with the server-provided
    host and player number. A successful sign-in opens the review state.
    Only the separate **Join party** action approves the request.
    Keep session tokens, wallet permissions and approval authority on the
    appropriate signed-in devices. The QR is a pairing challenge only.

For two-player football, test with the two local players assigned to opposing
sides. Count both in the match, but keep one chat and voice connection per
device. Do not use chat membership to infer who controls each player.
