# Tune input delivery for a two-player game

Use the local `netbench` command to compare input schedules against the
default [rollback](rollback.md) implementation. Local sampling and prediction
still run every fixed step. A schedule changes how many past buttons travel
with each sample and how often an unchanged input is submitted. The match
channel still sets the send rate. The transport can be direct or relayed.

```sh
npx oncyber netbench football
npx oncyber netbench basketball --hz 120 --json
npx oncyber netbench ./experiment.mjs --sessions 256 --generations 4 --holdout 64 --seed 173 --json
```

The built-ins are two short synthetic sports games. For a real game, export
a trusted local Node module like the example below. It runs with your normal
user permissions. Never run an unreviewed game or a module fetched from
another creator. The command does not run during upload or publication.
Keep stdout clear for the report when using `--json`.

```js
export default {
    name: "sprint",
    rules: {
        hz: 60,
        maxInput: 1,
        initial: [0, 0],
        step: ([a, b], [x, y]) => [a + x, b + y],
        isState: (s) =>
            Array.isArray(s) &&
            s.length === 2 &&
            s.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 2000),
    },
    inputs(seed) {
        return Array.from({ length: 180 }, (_, t) => [
            Number((t + seed) % 31 < 17),
            Number((t + seed) % 43 < 29),
        ]);
    },
};
```

Provide deterministic, side-effect-free rules with a compact JSON position.
Use the same input packing, tick rate and physics as your match. Return
one pair of nonnegative integers per tick, beginning with tick one, for
one to 30 seconds. Vary starts, sharp changes, contested touches, sustained
movement and quiet periods with the seed. Do not read the wall clock.
A tape is created once per seed and shared across schedules.

## How to read a run

-   Seven candidates per generation include the baseline in generation one.
    Later candidates combine and mutate the top three earlier schedules.
    The JSON records each parent, winner, rejected trial summary and seed.
-   Each training trial replays two directions through the SDK's paced match
    channel. It measures which button changes arrived before rollback closed.
    There are no full game instances per candidate in this phase. Several
    algorithms using the same tape count as several trials and one seed.
-   Tests use 60 render updates per second, 60 or 120 Hz rules, reliable
    checkpoints, reordered packets, jitter and 0–8% random loss or bursts
    of 4–7 render frames. Delay is sampled in integer frames. Validation adds
    a 1-frame versus 5-frame asymmetric path. The final neutral second
    flushes delivery. Short tapes are padded to the next half second.
-   Only the winner and the default face separate validation seeds. Each
    validation match runs two real rollback instances. Sent checkpoint states,
    applied checkpoints and the final states are checked against synchronous
    rules. The model's packet count and payload must match the two SDKs.
-   Timing percentiles measure remote input delivery in simulation ticks.
    Missing changes are reported separately. Input bytes count serialized
    ASCII state packets while controls are active. These exclude checkpoints,
    binary encoding, SCTP, DTLS and IP overhead. No server bill or WAN latency
    can be inferred from these bytes alone.

The default is 64 training tapes, three generations and 12 held-out tapes.
Use at least 16 training and ten validation seeds for a recommendation.
The command bounds tape storage and accepts up to eight generations.
Use more seeds for a release decision. Version your experiment with its
report and confirm a selection on fresh seeds and target devices.

A rejected candidate leaves `recommendation` null. A recommendation requires
exact replay, no lost changes or wrong held inputs, no increase in p95 or
p99 input delay or repairs, fewer input bytes and no extra packets. A broken
reference check fails the command. A safe rejection is a valid experiment.
An individual run can miss rare failures. Review the full report.

## Apply a verified schedule

Pass a non-null recommendation as the optional `schedule` field in your
`createRollback` or `createTableRollback` options. Omit it to restore the
default. A schedule is a small data object with the same `hz` as the rules.
`heartbeat` bounds the gap between unchanged submissions, `burst` sets
the urgent period after a change and `tail` retains redundant samples.
These lengths use simulation ticks. Schedules do not adjust a player's
authority or authorize rewards.

By default the command preserves the existing 200 ms receiver limit.
Use `--full-window` only for matches where every peer can be configured
with `fullWindow: true` in the selected schedule. That mode tracks actual
button changes over 250 ms and trims redundant leading holds. A tap
lasting one tick gets another send opportunity before it ages out. Older
receivers reject longer batches. No protocol negotiation is automatic.
Keep mixed-version matches on the default width.

## Freeze the winner for a release test

Keep the search report and re-evaluate that exact schedule with no further
selection. A separate seed range keeps this check outside both search and
validation. It runs real two-peer rollback for both arms on each tape.
The example requires a local SDK build that includes `netbench`.

```sh
npx oncyber netbench basketball --sessions 4096 --generations 4 --holdout 512 --seed 42424242 --full-window --json > search.json
npx oncyber netbench basketball --verify search.json --holdout 2000 --seed 88888889 --json > verification.json
```

Only pass a report with a recommendation from the same game, rate and
implementation. The verifier reads the policy from the report. It cannot
authenticate who produced it or detect changed game logic. Keep the source
revision alongside the JSON. In verification mode a failed gate returns a
nonzero exit code, including a baseline that could not reproduce the offline
reference. Inspect `control.failures` and `finalist.failures` for the first
failing seeds. A count of mismatches can include repeated observations of
the same incorrect position. Use a different seed for a new release check.

Opting into full-window delivery preserves the standard packet deadline.
The receiver also allows up to 50 ms of transit for redundant samples
that fill holes in a timely packet. This never replaces an accepted input
or reopens a checkpoint, even if its event is still in flight. It does
allow a peer to fill older unconfirmed gaps. Use independent verification
where a result has value.

## Learn from a missed press

Save a verification report even if the command exits with a failed check.
A subsequent search can include those failures. Pass a single verification
report or a JSON array of prior verification reports for this game and rate.

```sh
npx oncyber netbench basketball --regressions verification.json --full-window --seed 61000013 --sessions 4096 --generations 4 --holdout 512 --json > retrained.json
npx oncyber netbench basketball --verify retrained.json --seed 190000113 --holdout 2000 --json > independent.json
```

The search deduplicates seeds where either arm failed, adds their original
delay profiles to every candidate's training and runs the finalist through
the two-peer SDK on each failure. The verifier rejects overlap with any
of the source runs, including their passing seeds. Each iteration takes up
to 16 source reports and 256 distinct failures. Keep earlier reports if
you need their examples in later iterations. A file with no failures needs
no retraining and is rejected. The optimizer never writes a game config.
