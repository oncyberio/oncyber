import { createGlobalStyle } from "styled-components";

/**
 * What stands over the world goes while the menu is up, which has its way
 * back where the menu's button was and draws the chat's piece itself, in
 * the same place. It stays laid out, so nothing jumps when the menu closes.
 * A framed world wears it too, for what it draws under the page's menu.
 */
export const OnlyTheMenu = createGlobalStyle`
    :is(.experience-corner, .experience-dock, [data-chat-piece], [data-on-screen], [data-people-on-screen], .lobby-chat, [data-game-overlay="movement"], [data-visitor-notice]):not([data-oncyber-menu] *) {
        visibility: hidden !important;
    }
`;
