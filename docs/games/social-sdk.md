# Social commerce and the local checkout simulator

Give a friend a lemonade, collect a poster or contribute to a shared goal.
The social preview uses test credits. A **collectible** here is a persistent
inventory entry. The separate [Sepolia postcard pilot](moments-sepolia.md)
has its own explicit minting flow.

## Try it in a minute

Run the simulator from the repository root with Node 22.18 or newer.

```sh
node games/cli/bin/oncyber.mjs dev --commerce --players 4
```

With a package built from this branch, use
`npx oncyber dev --commerce --players 4`. Open its loopback URL. Each
sandboxed frame uses the real SDK message bridge. The local host runs the same test-credit
ledger as the social preview, in memory, with no account services or wallets.
The command accepts one to eight players and defaults to two.

1. In Player 1, select Player 2 and click **Gift**. Confirm the 2¢ order.
   Player 2 receives a bottle. Press **Use** in Player 2 to consume one.
2. Buy a lemonade and enable a 10¢ total limit. Confirm the purchase.
   Buy again and check that 6¢ remains. Press **Revoke** to end it or
   **Advance 15 minutes** to simulate expiry.
3. **Open player** offers a separate transfer or tip. The player picks the amount
   in the host. Click **Receiving on** for the recipient to test refusal.
4. Try **Replay same order**, **Decline** or **Disconnect after payment**
   in the host's next-order menu. For a dropped reply, click **Reconnect**
   and refresh **Inventory** before deciding what to do. Restarting the
   command resets all balances and orders.

The sample room starts with 100¢ per test player and receiving enabled.
In a project with a commerce declaration, sample controls use its catalog.
To test your own game, run `npx oncyber build` then
`npx oncyber dev --commerce --players 2 --game`. Rebuild after edits.
The simulator serves only the static build and local tools on loopback.
It provides basic lifecycle, identity and nearby-player messages. It
doesn't simulate the rest of the live room, network physics or voice.
Receiving settings and player identities in this tool are test fixtures.
The [signed-in sandbox](commerce.md#try-social-commerce-on-a-configured-preview)
requires the recipient to opt in. Signed-in players can use the host’s
**People → Send or gift** menu. You only need SDK code for interactions
inside your game.

## Declare products in game.json

```json
{
    "commerce": {
        "products": {
            "lemonade": {
                "name": "Cold lemonade",
                "image": "images/lemonade.webp",
                "cents": 2,
                "giftable": true
            },
            "ticket": {
                "name": "Season pass",
                "image": "images/ticket.png",
                "cents": 25,
                "persistent": true
            },
            "poster": {
                "name": "Park poster",
                "image": "images/poster.jpg",
                "cents": 5,
                "collectible": true
            },
            "fireworks": {
                "name": "Fireworks",
                "image": "images/fireworks.webp",
                "cents": 5,
                "goalCents": 20
            }
        }
    }
}
```

Every product, including a shared goal, needs its own `image` field. Use a
PNG, JPEG or WebP path relative to the built `index.html`. For example,
put a file in `public/images/lemonade.webp` if your build copies it to
`dist/images/lemonade.webp`. Declare `images/lemonade.webp` and credit
the asset with the rest of the game. The check and publisher require a
nonempty file with that exact spelling and case. Remote URLs, absolute
paths and the generated `thumbnail.jpg` are invalid. Previously published
games keep working. Add images before publishing an update.

Use 1–32 products with integer prices from 1 to 100 cents. A single shared
goal may take fixed contributions, with a target divisible by its price
and at most 1,000,000 cents. Item flags don't apply to a shared goal.
Default items stack and can be consumed one at a time. Persistent items
and collectibles are owned once per game. Use `giftable` to let a visitor
buy a new copy for someone else. The host also lets a player give away one
owned giftable item, except collectibles. Keep product IDs and item types
stable across releases so players can keep using inventory.

The host resolves the publisher. Omit `recipient` for social commerce.
The [legacy Tempo pilot](commerce.md) has separate wallet and payout rules.

## Connect once and let the host confirm

```ts
import { connectCommerce } from "@oncyber/game-runtime/commerce";
import game from "./game.json";

const store = connectCommerce(game.commerce);

// When a player comes within reach of the counter
store.prepare("lemonade");

// In the existing interaction handler, from a real player gesture
async function buyDrink() {
    if (!store.available || store.pending) return;
    const result = await store.buy("lemonade", { onPaying: raiseBottle });
    if (result.bought) await refreshBag();
    else lowerBottle();
}

async function refreshBag() {
    const result = await store.inventory();
    if (result.ok) renderBottles(result.items.lemonade ?? 0);
}

// When leaving the game
// store.dispose();
```

Call one action at a time from a focused game. Use a fresh player gesture
for all actions except inventory. Space inventory reads at least 1.2 seconds
apart on the signed-in sandbox. Display `store.price("lemonade")` alongside
the interaction. A game cannot ask for a payment method, wallet address,
transfer amount, transaction, signature or grant. Only the host can offer
those choices. The frame receives a reference to its own order.

| Method                       | Effect                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `store.prepare(id)`          | Say that a player is within reach of an item. Opens nothing and spends nothing.           |
| `store.buy(id, options?)`    | Confirm a purchase or use an existing limit. Returns `{ bought, order }` on success.      |
| `store.gift(id, peer.id)`    | Buy a new item for a nearby player. Always asks for confirmation.                         |
| `store.consume(id)`          | Confirm using one consumable from your inventory.                                         |
| `store.collect(id)`          | Confirm a collectible for your inventory.                                                 |
| `store.contribute(id)`       | Confirm one fixed contribution to the game's shared goal.                                 |
| `store.openProfile(peer.id)` | Open the host's player controls. A successful response doesn't prove money changed hands. |
| `store.inventory()`          | Read your quantities by product ID in `result.items`.                                     |

### Make a purchase feel instant

A player with a limit pays without a sheet, and the receipt follows in
about a second. Fill that second with something they can see.

-   Call `store.prepare(id)` when they come within reach. The page wakes the
    wallet and the network, at most once a minute.
-   Pass `onPaying` to `buy`. It runs as soon as the page knows that the limit
    covers the order. Start the part of serving that you can take back, such
    as a bottle coming up from the counter.
-   Give the item only on `bought: true`. On any other result, take back what
    `onPaying` started.

`onPaying` never runs when a sheet opens, or on a page that doesn't know it.
Don't use it to unlock an item: the payment can still fail.

Use a current nearby `GamePeer.id` from the page's `peers` event. A party's
stable roster ID is different. Refresh the target after a reconnect.
The host verifies the recipient separately. Never resolve a recipient by
name, supply a wallet address or use a transfer as a signal to unlock
an item.

Social actions return `{ ok: true }` with `order` for confirmed mutations,
or `{ ok: false, reason }`. Reasons include `busy`, `cancelled`,
`unavailable` and `failed`. A lost response can follow a completed payment.
Read inventory again and never automatically resubmit an uncertain order.
Apply effects once by order ID and restore persistent items from inventory.

The SDK sends a `social-request` to the parent and listens for its
`social-result` on a private MessageChannel. The host can acknowledge
a pending request before final confirmation. Disposing asks the host to
cancel an unsubmitted order. A submitted order can still settle.
`prepare` posts `commerce-prepare` with the product ID and gets no answer.
