// Shared souvenir artwork. The game binds the result to a 3D mesh.
// Oncyber recreates it in memory for an optional, local PNG download.
export function printTicket(
    canvas: HTMLCanvasElement,
    frame: ImageBitmap,
    score: number,
    cans: number
) {
    canvas.width = 1064;
    canvas.height = 1064;
    const ink = "#202640",
        red = "#b12d23";
    const c = canvas.getContext("2d", { alpha: false });
    if (!c) throw new Error("Canvas unavailable");
    c.fillStyle = "#fff3d6";
    c.fillRect(0, 0, 1064, 1064);
    c.drawImage(frame, 32, 32);
    c.fillStyle = red;
    c.fillRect(32, 854, 1000, 4);
    c.font = "bold 30px monospace";
    c.fillText("LUNA LUNA  /  HAMBURG 1987", 32, 909);
    c.fillText("SCORE", 923, 909);
    c.fillStyle = ink;
    c.font = "bold 64px Georgia, serif";
    c.fillText("Schießbude", 32, 980);
    c.font = "28px monospace";
    c.fillText(
        cans + (cans === 1 ? " CAN" : " CANS") + "   ·   ONCYBER MOMENTS",
        34,
        1024
    );
    c.fillStyle = red;
    c.textAlign = "right";
    c.font = "bold 104px monospace";
    c.fillText(String(score).padStart(4, "0"), 1032, 1016);
}
