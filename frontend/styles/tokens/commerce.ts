import { baseTokens as base } from "./base";

/** The checkout sidebar, collectible preview and printed moment controls. */
export const commerceTokens = {
    paidHold: base.motion.enter * 3,
    receiptMs: 4500,
    checkoutWidth: 340,
    panelShadow: "rgb(0 0 0 / 20%)",
    paperHighlight: "#f8f3cf",
    paper: "#e9e4ba",
    paperEdge: "#b5af82",
    printShadow: "#2a241b40",
    primaryHover: "#ddd",
} as const;
