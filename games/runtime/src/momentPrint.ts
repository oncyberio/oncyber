// The host can copy a finished print or frame a legacy 1000 × 800 photo.
export function printTicket(
    canvas: HTMLCanvasElement,
    frame: ImageBitmap,
    score: number,
    cans: number,
    caption?: { date: Date; title: string; result?: string }
) {
    canvas.width = canvas.height = 1064;
    const c = canvas.getContext("2d", { alpha: false });
    if (!c) throw new Error("Canvas unavailable");
    c.fillStyle = "#fcfbf5";
    c.fillRect(0, 0, 1064, 1064);
    if (frame.width === 1064 && frame.height === 1064) {
        c.drawImage(frame, 0, 0);
        return;
    }
    c.drawImage(frame, 32, 32);

    // A pen inscription in the margin, like the score sheet at the booth.
    // Draw the strokes so the game and host don't need a handwriting font.
    c.save();
    c.translate(55, 920);
    c.rotate(-0.061);
    c.transform(0.76, 0, -0.12, 0.86, 0, 0);
    c.lineJoin = c.lineCap = "round";
    c.strokeStyle = "#20324a";
    c.lineWidth = 7;
    for (let i = 0; i < 2; i++) {
        c.beginPath();
        c.moveTo(1, 47);
        c.bezierCurveTo(56, 26, 59, -34, 31, 4);
        c.bezierCurveTo(15, 24, 27, 63, 3, 80);
        c.bezierCurveTo(21, 69, 44, 94, 68, 72);
        c.moveTo(71, 39);
        c.bezierCurveTo(49, 99, 87, 90, 99, 37);
        c.bezierCurveTo(96, 53, 86, 101, 116, 61);
        c.moveTo(121, 39);
        c.lineTo(115, 80);
        c.bezierCurveTo(126, 32, 154, 16, 148, 59);
        c.bezierCurveTo(144, 86, 151, 83, 167, 65);
        c.moveTo(201, 45);
        c.bezierCurveTo(186, 17, 147, 86, 174, 80);
        c.bezierCurveTo(184, 78, 198, 53, 202, 38);
        c.bezierCurveTo(196, 67, 195, 89, 218, 64);
        c.stroke();
        c.translate(247, 5);
        c.rotate(0.029);
    }
    // ’87
    c.beginPath();
    c.moveTo(3, 1);
    c.lineTo(-1, 17);
    c.moveTo(40, 34);
    c.bezierCurveTo(-1, 18, 38, -20, 51, 3);
    c.bezierCurveTo(65, 30, -7, 52, 22, 75);
    c.bezierCurveTo(38, 87, 79, 58, 40, 34);
    c.moveTo(74, 7);
    c.lineTo(120, 0);
    c.bezierCurveTo(109, 17, 90, 49, 85, 77);
    c.stroke();
    c.restore();

    c.textAlign = "right";
    c.fillStyle = "#50514e";
    c.font = '29px "Courier New", monospace';
    const date = (caption?.date ?? new Date()).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
    c.fillText(date, 1010, caption ? 899 : 937);
    c.fillStyle = "#272929";
    if (caption) {
        c.font = '34px "Courier New", monospace';
        c.fillText(caption.title, 1010, 950, 440);
    }
    const points =
        score.toLocaleString("en-US") + (score === 1 ? " pt" : " pts");
    const hits = cans + (cans === 1 ? " can" : " cans");
    c.font = 'bold 36px "Courier New", monospace';
    c.fillText(
        caption?.result ?? points + " · " + hits,
        1010,
        caption ? 1001 : 988,
        440
    );
}
