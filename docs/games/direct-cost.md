# Match traffic per room-hour

Target guest controls to the host when only the host consumes them.
At eight players this cuts room deliveries by 76% and room egress by 68%
in this sample, even with [direct channels](direct.md) disabled.
Direct channels shift traffic to players. At eight players the host
uploads seven copies of each snapshot, about 98 MB per hour here.

## Reproduce

From a checkout with the multiplayer dependencies installed, run

```sh
cd multiplayer
node -r ts-node/register scripts/direct-cost.ts
```

The script joins in-memory clients to the real party channel, checks
every recipient, and counts serialized room message bytes and encoded
peer bytes. It samples one state packet per player at sequence 1500,
then projects an hour at 25 host snapshots/s and 28 inputs/s per guest.
These synthetic snapshots contain six integers per seated player.
The results describe that workload. They do not measure network throughput,
gameplay traces, CPU capacity or an invoice.

```text
members players pairs fanout/s targeted/s roomMB targetedMB residualMB peerMB hostMB
2 2 1 53 53 11.93 11.93 0.00 9.30 4.86
4 4 6 327 159 79.83 41.73 0.00 37.07 23.76
8 8 28 1547 371 391.81 125.09 0.00 129.33 98.28
16 8 28 3315 571 839.59 217.25 172.80 31.05 10.44
32 8 28 6851 971 1735.16 401.57 357.12 31.05 10.44
```

All sizes are decimal MB per room-hour. Read across three scenarios.

-   **Room broadcast.** Everyone broadcasts. With P players and M members,
    the room delivers `(25 + 28 × (P − 1)) × (M − 1)` messages/s
    (`fanout/s`) with egress `roomMB`.
-   **Room with targeting.** Host snapshots still reach everyone. Each
    guest input goes only to the host. The room delivers
    `25 × (M − 1) + 28 × (P − 1)` messages/s (`targeted/s`) with egress
    `targetedMB`. Both routes still scan the room for recipients.
-   **Healthy peer links with targeting.** The mesh maintains
    `P × (P − 1) / 2` pairs. The room keeps `residualMB` of state
    egress. Players send `peerMB` over data channels in aggregate.
    `hostMB` shows host upload on the selected route, already included
    in peer traffic for rooms without spectators. Players beyond the
    eighth seat watch, so all broadcasts in the last two rows stay on
    the room and the host uploads just one copy to it.

## Estimate the bill

Count only traffic crossing each paid boundary. For state egress at
decimal GB rates, multiply room MB by the room rate and TURN MB by the
TURN rate, add the results and divide by 1,000. Use the actual mix of
room fallback and peer routes, weighted by bytes. For direct ICE the
TURN contribution is zero. For a single billed TURN egress hop on every
peer delivery, use `peerMB`. At eight players that is 129.33 MB versus
125.09 MB for targeted room delivery. Two billed relay hops can double
the TURN component. Confirm ingress, egress and hop accounting against
the provider's meters before forecasting savings.

The figures omit connection setup, signaling, probes, retransmissions,
acknowledgments, encryption and transport headers. Small frequent packets
can make these costs significant. A missing link can return a whole
broadcast to the room. Room hosting, roster updates, avatar poses, voice,
events and server physics need separate budgets.
