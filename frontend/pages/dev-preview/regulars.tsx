// TEMP, this preview branch only. NEVER MERGE (like the TEMP hunk in
// features/games/lunaParkServer.ts). Pages under pages/dev are not found
// outside development, as they should be; this address serves the
// Regulars test page on this branch's preview build as well, so it can be
// tried from a link before any pull request exists.
export { default } from "../dev/regulars";

export function getServerSideProps() {
    return process.env.NODE_ENV === "development" ||
        process.env.VERCEL_ENV === "preview"
        ? { props: {} }
        : { notFound: true };
}
