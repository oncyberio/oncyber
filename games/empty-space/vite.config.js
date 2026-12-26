import { oncyberGame } from "../cli/vite.mjs";

// The settings every Oncyber game gets (games/cli/vite.mjs), building into
// the frontend's static folder for game builds, where the check looks.
export default oncyberGame({
    // The build is outside this folder, so its models are left as they are.
    models: false,
    build: { outDir: "../../frontend/public/game-builds/empty-space" },
});
