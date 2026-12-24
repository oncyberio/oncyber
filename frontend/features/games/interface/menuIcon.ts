const ICONS: readonly (readonly [RegExp, string])[] = [
    [/\bmap\b/i, "map"],
    [/\b(camera|view|first person|third person)\b/i, "video"],
    [/\b(photo|picture|screenshot)\b/i, "camera"],
    [/\b(danc\w*|emotes?)\b/i, "smile"],
    [/\b(music|songs?)\b/i, "music"],
    [/\b(sounds?|volume|mute)\b/i, "volume-2"],
    [/\b(save|download|export)\b/i, "download"],
    [/\bhide\b/i, "eye-off"],
    [/\bshow\b/i, "eye"],
    [/\b(restart|retry|again|reset)\b/i, "rotate-ccw"],
    [/\b(scores?|leaderboard|records?|ranking)\b/i, "award"],
    [/\b(help|how to|controls|rules)\b/i, "help-circle"],
    [/\b(history|recent)\b/i, "clock"],
];

/** A picture for a game's own action in More, from what it is called. */
export const menuIcon = (label: string) =>
    ICONS.find(([words]) => words.test(label))?.[1] ?? "play";
