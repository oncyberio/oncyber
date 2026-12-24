# Local players

The same `LocalPlayersProvider` surrounds Console Home and the 3D lobby in
`features/landing-carousel/index.tsx`. Open **Party → Add player**, the
controller button, or **People → Add player** inside the lobby. On Home a
second controller can also press A. With just one controller, choose
**Use keyboard + controller** to let Player 1 keep the keyboard.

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
