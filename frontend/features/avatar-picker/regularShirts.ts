// Each Regular is a single unlit, skinned mesh. The ranges are the shirt
// and collar vertices in the bundled VRMs. Gain accounts for the baked dye.
export const shirtMasks: Record<string, [number, number, number]> = {
    "regulars-orange": [1053, 1522, 1.22],
    "regulars-orbit": [1082, 1537, 10.7],
    "regulars-haze": [1084, 1627, 1.8],
    "regulars-ember": [1083, 1550, 1.22],
    "regulars-tide": [1048, 1517, 1.22],
    "regulars-lemon": [1052, 1595, 3.6],
    "regulars-luna": [928, 1383, 8.1],
    "regulars-lime": [1053, 1522, 9.2],
};

// These colours are paints for the shirt mesh. The picker previews each paint.
export const shirts = [
    { name: "Original", paint: "" },
    { name: "Graphite", paint: "#343540" }, // tokens-ok: 3D shirt material
    { name: "Cobalt", paint: "#436dff" }, // tokens-ok: 3D shirt material
    { name: "Rose", paint: "#ffa6ca" }, // tokens-ok: 3D shirt material
    { name: "Mint", paint: "#95ead0" }, // tokens-ok: 3D shirt material
    { name: "Tangerine", paint: "#ff7032" }, // tokens-ok: 3D shirt material
    { name: "Ivory", paint: "#f9f8ee" }, // tokens-ok: 3D shirt material
];
