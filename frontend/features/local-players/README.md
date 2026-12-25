# Local players

The same `LocalPlayersProvider` surrounds Console Home and the 3D lobby in
`features/landing-carousel/index.tsx`. On Home, open **Party and chat**
in the bottom left and choose **Play locally**. In the lobby, open
**People → Add local player**. On Home a second controller can also
press A. With just one controller, choose
**Use keyboard + controller** to let Player 1 keep the keyboard.

## Playing with friends

**Invite online** creates a private party and copies its link. A friend
opens the link and chooses **Join party**. Either player can also add
controllers. **People** shows online members and extra seats on this
screen separately. Leaving an online party leaves local seats in place.
Only online members can receive messages or invitations.

On Games and Galleries, the last selected party stands beside your avatar.
Only accepted members and seats added on this device appear. Closing chat
or reading a direct message keeps the group in place. Local seats use the
same characters as the setup sheet, including while reconnecting a controller.
Home matches online models against the built-in catalog and uses a Regular
for unrecognized models. Reduced motion and data saver use stills.

On a supported shared-world server, a host with a single active party
can browse public games and galleries on Home while friends see the
selection in the lobby. Only the public catalog ID travels over the
connection. Pressing **Invite party** makes a separate offer. A friend
still on Home can choose **Review in lobby**. Each friend chooses
**Join trip** or **Stay here** in the lobby. Browsing, opening the invite
and reviewing a trip never accept it.

The server in `multiplayer` advertises `groupPreviewSupported` and
`gameTravelSupported` separately. A frontend-only rollout keeps
existing chat and group invitations on older servers. To test changes
to those capabilities, run `npm --prefix multiplayer run test:lobby-world`
and test against a matching v2 lobby with two independent browser sessions.

## Connecting the multiplayer implementation

Pass the provider a `session` matching `LocalSession` in `LocalPlayers.tsx`.
Without that prop the page keeps guest labels in React state for preview
only. They disappear when the page unmounts. Game entry, device routing in
matches and seat reservations belong to the multiplayer implementation.

-   `players` contains the other players on this device in display order.
    The host is always P1. Supply the browser gamepad index (it may be sparse),
    a display name and optionally a Regular character ID. Keep disconnected
    players in this list to show the reconnect prompt.
-   `guest(index)` and `remove(index)` update that list. Reject on failure.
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
