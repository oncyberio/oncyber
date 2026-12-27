# Start

Press **O** or the controller’s **Start / Options** button to open the menu over the current experience. In a world or a game, the round button in the top left opens it too. Use **Escape** or **Back** to close the current panel and return to the menu. From the main list, a short press resumes. Hold to leave when the experience offers that action.

## What stays on screen

- Focusing a suggestion at the top highlights its thumbnail. The scene underneath stays put until the visitor selects a destination. The current place is excluded.
- The magnifier or **/** filters the thumbnails in place. **Enter** visits a result. **Escape** or **Back** clears the filter and restores the original row.
- Guests always see a glass Sign in button. Signed-in visitors see their profile picture. Checkout and payment status still use the account corner.
- **Controls** is a main action. It opens the game’s move guide when one is supplied, otherwise the controls for this place. A saved preference or an SDK request cannot pin it.
- The tools at the bottom include Avatar where available. A glass highlight follows focus. Chat and the microphone keep their own positions. Conversations and menu panels have solid backgrounds so text stays readable over moving scenes.
- Opening the menu during a multiplayer game only changes input for that visitor. The match keeps running.

## Integration

Register supported actions in `features/oncyber-menu/menuPlace.ts` under `frontend`. The host reads them in `StartScreen.tsx` and builds the main list and tools in `startActions.ts`. Use `onScreen.ts` for the parts a visitor can keep on screen between visits. Games can supply their own guide through a menu action with the id `controls`.

When adding a place, exercise the Menu button, keyboard and controller. Check the return to the experience after opening a panel and after cancelling a navigation. Test at a phone width with translated labels and a full list of actions. For a shared experience, check that the second visitor can continue playing.
