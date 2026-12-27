# Games: controls players expect, by kind of game

What each button usually does in each kind of game, so a new layout feels
known. `npx oncyber controller` picks from this sheet
([controllers.md](controllers.md)); the game's developer has the last word.
The data is `games/runtime/src/controlTemplates.ts`, and a test keeps this
page the same as it. The second button is the one to use when the first is
taken.

## The same in every game

A player tries these before reading anything. They are rules, not
suggestions, and no game has to build them: the page and the SDK do.

| Button                    | What it does                                  | Check                                  |
| ------------------------- | --------------------------------------------- | -------------------------------------- |
| Start / Options           | Opens the host menu where supported           | `CONTROLLER_START`, `CONTROLLER_PAUSE` |
| A / Cross                 | Confirms in a menu                            |                                        |
| B / Circle                | Goes back in a menu                           |                                        |
| B / Circle, held a second | Leaves a ride or a game, never on a tap       | `CONTROLLER_LEAVE`                     |
| D-pad down                | Moves focus to host controls where supported  |                                        |
| Right stick up            | Looks up, unless the player chose Invert look | `CONTROLLER_LOOK`                      |
| View / Create             | A map or a list, when there is one            |                                        |

**What Start does depends on who is playing.** Alone, or with everyone on
one computer, the game stops until the menu closes. When anyone plays from
another computer it goes on: the menu opens over it, this player's controls
let go, and nobody else waits. A place many visitors share, like a park,
never stops either. `pauseMode(roster, players)` from
`@oncyber/game-runtime/roster` says which it is, as `mode` for
`sessionPausing` ([loading-and-pausing.md](loading-and-pausing.md)). Never
draw a "Paused" screen of your own over a match others are in, and put the
game's own actions (restart, change team) in the menu's More with
`connectGameMenu`. On hosts that offer a system menu, O can open it
([keys-focus.md](keys-focus.md#optional-host-menu)).

## In every kind

-   Left stick (and the d-pad when it is free) moves. Right stick looks.
-   Where the player holds something that points (a hand, a cursor, a baton),
    the left stick moves it and A picks. Next and previous (a song, a page, a
    weapon) go on the bumpers, never on the stick.
-   The buttons above keep their meaning.
-   Don't ask for a long hold or two buttons at once where one press works,
    and keep the most used actions on the face buttons and triggers.
-   Show the button's name for the controller in the player's hands.
-   Actions used together sit under different fingers: aim and fire on the
    two triggers, run and jump on a trigger and a face button.

## Walking and exploring

`--kind explore`

| What it does            | Button                       | Rumble |
| ----------------------- | ---------------------------- | ------ |
| Jump                    | A / Cross                    | `jump` |
| Interact, pick up, talk | X / Square                   |        |
| Run                     | RT / R2, or Press left stick |        |
| Go back, let go         | B / Circle                   |        |
| Leave a ride or a game  | B / Circle, held one second  |        |
| Emote or special        | Y / Triangle                 |        |
| Map or list             | View / Create                |        |

## Platformer

`--kind platformer`

| What it does                       | Button              | Rumble  |
| ---------------------------------- | ------------------- | ------- |
| Jump                               | A / Cross           | `jump`  |
| Run or attack (held while jumping) | X / Square          | `hit`   |
| Dash                               | RT / R2, or RB / R1 | `hit`   |
| Crouch, slam                       | B / Circle          | `heavy` |
| Interact                           | Y / Triangle        |         |

## Shooter

`--kind shooter`

| What it does     | Button            | Rumble  |
| ---------------- | ----------------- | ------- |
| Fire             | RT / R2           | `hit`   |
| Aim              | LT / L2           |         |
| Jump             | A / Cross         | `jump`  |
| Reload, interact | X / Square        |         |
| Crouch, slide    | B / Circle        |         |
| Switch weapon    | Y / Triangle      |         |
| Throw, grenade   | RB / R1           | `heavy` |
| Ability          | LB / L1           |         |
| Sprint           | Press left stick  |         |
| Melee            | Press right stick | `hit`   |
| Map or list      | View / Create     |         |

## Third-person action

`--kind action`

| What it does | Button                   | Rumble  |
| ------------ | ------------------------ | ------- |
| Light attack | X / Square, or RB / R1   | `hit`   |
| Heavy attack | Y / Triangle, or RT / R2 | `heavy` |
| Jump         | A / Cross                | `jump`  |
| Dodge, roll  | B / Circle               |         |
| Block, guard | LB / L1, or LT / L2      | `hit`   |
| Aim, focus   | LT / L2                  |         |
| Lock on      | Press right stick        |         |
| Interact     | X / Square               |         |
| Sprint       | Press left stick         |         |
| Map or list  | View / Create            |         |

## Racing and driving

`--kind racing`

| What it does             | Button                 | Rumble  |
| ------------------------ | ---------------------- | ------- |
| Accelerate               | RT / R2                |         |
| Brake, reverse           | LT / L2                |         |
| Handbrake, drift         | A / Cross, or RB / R1  | `hit`   |
| Boost, item              | X / Square, or LB / L1 | `heavy` |
| Horn                     | Y / Triangle           | `tap`   |
| Back on the track        | B / Circle             |         |
| Look back, change camera | Press right stick      |         |

## Flying

`--kind flight`

| What it does  | Button              | Rumble |
| ------------- | ------------------- | ------ |
| Speed up      | RT / R2             |        |
| Slow down     | LT / L2             |        |
| Climb         | A / Cross           |        |
| Dive          | B / Circle          |        |
| Roll          | RB / R1, or LB / L1 |        |
| Action, throw | X / Square          | `hit`  |

## Football (soccer)

`--kind football`

| What it does                   | Button       | Rumble |
| ------------------------------ | ------------ | ------ |
| Pass; switch player in defence | A / Cross    | `tap`  |
| Shoot (hold for power)         | B / Circle   | `hit`  |
| Lob or cross; slide tackle     | X / Square   | `hit`  |
| Through ball                   | Y / Triangle |        |
| Sprint                         | RT / R2      |        |
| Close control, shield          | LT / L2      |        |
| Finesse, second player         | RB / R1      |        |
| Switch player                  | LB / L1      |        |
| Skill moves                    | Right stick  |        |

## Tennis, volleyball, basketball

`--kind court`

| What it does      | Button                      | Rumble  |
| ----------------- | --------------------------- | ------- |
| Main shot, pass   | A / Cross                   | `hit`   |
| Power shot, shoot | X / Square, or B / Circle   | `heavy` |
| Slice, lob        | Y / Triangle, or B / Circle |         |
| Jump, block       | Y / Triangle, or A / Cross  | `jump`  |
| Sprint            | RT / R2                     |         |
| Change player     | LB / L1                     |         |

## Fighting

`--kind fighting`

| What it does | Button              | Rumble  |
| ------------ | ------------------- | ------- |
| Light punch  | X / Square          | `hit`   |
| Heavy punch  | Y / Triangle        | `heavy` |
| Light kick   | A / Cross           | `hit`   |
| Heavy kick   | B / Circle          | `heavy` |
| Block        | LB / L1, or LT / L2 | `hit`   |
| Throw        | RB / R1             | `heavy` |
| Special      | RT / R2             | `heavy` |

## Puzzle, board and cards

`--kind puzzle`

| What it does         | Button                 | Rumble   |
| -------------------- | ---------------------- | -------- |
| Pick, place, confirm | A / Cross              | `select` |
| Put back, cancel     | B / Circle             | `back`   |
| Rotate right         | RB / R1, or A / Cross  | `tap`    |
| Rotate left          | LB / L1, or X / Square | `tap`    |
| Hint, hold piece     | Y / Triangle           |          |

## Strategy and building

`--kind strategy`

| What it does       | Button       | Rumble   |
| ------------------ | ------------ | -------- |
| Select, place      | A / Cross    | `select` |
| Cancel             | B / Circle   | `back`   |
| Order, attack-move | X / Square   |          |
| Open build menu    | Y / Triangle |          |
| Zoom in            | RT / R2      |          |
| Zoom out           | LT / L2      |          |
| Next unit          | RB / R1      |          |
| Previous unit      | LB / L1      |          |

## Rhythm and music

`--kind rhythm`

| What it does | Button                   | Rumble |
| ------------ | ------------------------ | ------ |
| Lane 1       | D-pad left, or LB / L1   | `tap`  |
| Lane 2       | D-pad down, or LT / L2   | `tap`  |
| Lane 3       | Y / Triangle, or RT / R2 | `tap`  |
| Lane 4       | B / Circle, or RB / R1   | `tap`  |
| Hit the beat | A / Cross                | `hit`  |

## Notes on a few

-   **Football.** Sprint on R2 and close control on L2 leave the right thumb
    free for passes and shots, and the right stick for skill moves. Play
    `hit` when the boot meets the ball, not on the button press.
-   **Football by touch.** Two sets of buttons in the same places: Pass,
    Shoot, Through, Lob and a trick with the ball; Tackle, Press, Slide,
    Switch and Jump without it
    ([how](devices.md#buttons-that-change-with-the-game)). In defence the
    player changes by itself, which with a controller or keys it never does.
-   **Racing.** Both pedals are analog: read `right-trigger` as 0 to 1.
-   **Rhythm.** Offer both the d-pad with face buttons and the four shoulder
    buttons, since players differ.
-   **Mixed games.** A park with a boat and a shooting gallery uses the
    walking sheet on foot and the matching sheet inside each ride.

## Where it comes from

Common layouts gathered from published guidance, then settled by hand:

-   [Action layouts by genre](https://partner.steamgames.com/doc/features/steam_controller/iga_examples)
-   [Stock control settings](https://tvtropes.org/pmwiki/pmwiki.php/Main/StockControlSettings)
-   [Accessible input](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/107)
