/**
 * The mannequin command's views. Each is a fixed camera, so a picture
 * drawn before a change and one drawn after it are framed alike.
 */
export interface View {
    /** Width and height of the picture. */
    size: [number, number];
    from: [number, number, number];
    at: [number, number, number];
    fov: number;
    /** Stood in a pose, its arms down and its head turned. */
    pose?: boolean;
    /** That many of the character, each a visitor of its own. */
    crowd?: number;
    /** How far apart they stand, across and front to back. */
    spacing?: [number, number];
}

export const VIEWS: Record<string, View> = {
    // Head and shoulders from the front, as the reference is drawn.
    bust: { size: [900, 900], from: [0, 1.5, 1.9], at: [0, 1.47, 0], fov: 18 },
    face: {
        size: [900, 900],
        from: [0, 1.59, 1.1],
        at: [0, 1.585, 0],
        fov: 15,
    },
    "three-quarter": {
        size: [900, 900],
        from: [1.3, 1.55, 1.35],
        at: [0, 1.5, 0],
        fov: 17,
    },
    side: { size: [900, 900], from: [1.9, 1.5, 0], at: [0, 1.48, 0], fov: 18 },
    back: {
        size: [900, 900],
        from: [0, 1.52, -1.9],
        at: [0, 1.48, 0],
        fov: 18,
    },
    body: { size: [800, 1000], from: [0, 1.0, 4.6], at: [0, 0.86, 0], fov: 26 },
    pose: {
        size: [800, 1000],
        from: [1.6, 1.15, 4.0],
        at: [0, 0.88, 0],
        fov: 27,
        pose: true,
    },
    crowd: {
        size: [1200, 800],
        from: [0, 2.4, 5.2],
        at: [0, 0.9, -1.8],
        fov: 40,
        crowd: 25,
        spacing: [1.4, 1.2],
    },
    // Visitors' heads close up, for their palettes.
    visitors: {
        size: [1400, 600],
        from: [0, 1.55, 3.2],
        at: [0, 1.5, 0],
        fov: 14,
        crowd: 6,
        spacing: [0.42, 0],
    },
};
