# Code a game

What happens when a visitor picks "Code a game" in Create on Home. Nothing
of this is built yet; today the step opens the brief panel
(`console/Create.tsx`, step `game`).

## What it should feel like

The lights go down quickly and the big 3D screen is no longer seen. A flat
screen lights up at the left. The visitor's avatar walks out of the 3D space
to behind that screen, which magnifies it a little. The camera zooms out. A
chat at the right asks what they want, one question at a time, and then lets
them go on with a prompt in their own setup or keep chatting to make it
here. The avatar is part of it all the way, and it is smooth.

## Plan

One clock drives the whole move. The states and times live in one pure,
tested file, with a row in `docs/state-machines.md`: `off`, `dark`,
`walking`, `settled`, `asking`, `done`.

1.  **0 to 300 ms:** the screen fades to black, a soft light stays on the
    avatar.
2.  A flat, rounded glass screen lights up at the left, on a layer above the
    avatar.
3.  **About 1.5 s:** the avatar turns sideways and walks to behind the glass.
    The part behind it is drawn about 1.2 times larger, on a 2D canvas that
    copies the avatar's canvas right after each render (in `draw()`: the
    drawing buffer is not kept).
4.  The camera zooms out: a transform on a wrapper around both.
5.  The chat asks for the type of game, where it happens, who plays, the
    controls and a name that can be skipped. Buttons and free text, in the
    lobby chat's look (`features/lobby/LobbyChat.tsx`, `notices`).
6.  Each answer changes the world on the glass, with the avatar standing in
    it. `buildScene` in `features/world-builder/scene.ts` builds small worlds
    from a plan. Others in the picture are Regulars, never stand-ins.
7.  The end has two ways on: "On my computer" (copy the prompt, `brief()` in
    `Create.tsx`) and "Keep going here" (the same chat, `quickEdits` in
    `features/world-builder/commands.ts` on the same world).

It also needs: reduced motion straight to the end state, a way back at any
moment, keyboard, controller, phones (glass above, chat below), Spanish and
tests.

## Good to know

-   `Home.tsx` keeps `Screen` and `AvatarStage` mounted only while
    `browsing || choosing || jump`. `choosing` leaves out the step `game`
    without `NEXT_PUBLIC_GAME_MAKER_HREF`, so both disappear there today.
-   `AvatarRenderer.ts` has a small WebGL canvas of its own. In
    `AvatarStyles.ts` the Figure's `transform` is free, `translate` is not.
-   Visitors with their own avatar use `ProfilePreview.ts`, which has the
    lobby's clips: `model.update(dt, "WALK")`.
-   The Regulars need a walk made like `console/idle.json`, from `WALK` in
    `games/kits/avatar/motion/locomotion.json`. Rename the bones to VRM names
    (`Spine1` is chest, `Spine2` upperChest, `UpLeg` UpperLeg, `Leg`
    LowerLeg, `ToeBase` Toes, `Arm` UpperArm, `ForeArm` LowerArm, `Pinky`
    Little, finger 1, 2, 3 Proximal, Intermediate, Distal) and turn each
    quaternion `[x, y, z, w]` into `[-x, y, -z, w]`. On `IDLE` this gives
    `idle.json` exactly. Divide the hips' position by their height at rest,
    and keep the rise and fall that `idle.ts` leaves out.
-   The console's cloud editor makes rule-based edits to a sample world. It
    has no AI, and it can't be reached without `NEXT_PUBLIC_GAME_MAKER_HREF`.
