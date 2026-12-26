# Fonts

Oncyber's brand typefaces are commercial and licensed to Oncyber, so they are
not in this repository:

| Family           | Foundry         | Used for               |
| ---------------- | --------------- | ---------------------- |
| Aeonik           | CoType Foundry  | Interface and headings |
| PP Editorial New | Pangram Pangram | Editorial headings     |
| PP Neue Bit      | Pangram Pangram | Pixel accents          |

The open families in `frontend/public/fonts/` ship with their licenses:

-   Space Grotesk (`SpaceGrotesk/OFL.txt`), Space Mono (`SpaceMono/OFL.txt`)
    and IBM Plex Sans (`body/OFL.txt`): SIL Open Font License 1.1.

Keep each family's own notice beside its files when adding or moving fonts.

## How it works

The CSS and font tokens point the licensed families at
`/fonts/licensed/<file>`, and every font stack falls back to an open family
(Space Grotesk for Aeonik, a monospace for PP Neue Bit, a serif for PP
Editorial New). `frontend/public/fonts/licensed/` is gitignored.

Before `pnpm dev` and `pnpm build`, `frontend/scripts/fetch-licensed-fonts.mjs`
runs:

-   With `LICENSED_FONTS_URL` set, it downloads that `.tar.gz` and unpacks
    it into `public/fonts/licensed/`.
-   On the Oncyber `dev` and `console-home` previews, the build can also find the
    archive in a connected private Blob store. Other builds without a URL use local
    files if present and otherwise render with open fonts.

`next.config.js` sees whether the files are present and sets
`NEXT_PUBLIC_LICENSED_FONTS`. Only a build that has them preloads them and
declares their font faces (`frontend/styles/licensed-fonts.css`, and the
faces in `frontend/styles/brand` and the studio's foundation). A build
without them declares none, so no visitor's browser asks for a font file
that is not there.

## Oncyber's own deployments

Keep the font files in a private location (a private bucket, or a release
asset on a private repository) as one `.tar.gz` with the files at its root:

```
Aeonik-Air.otf  Aeonik-AirItalic.otf  Aeonik-Black.otf  Aeonik-BlackItalic.otf
Aeonik-Bold.otf  Aeonik-BoldItalic.otf  Aeonik-Light.otf
Aeonik-LightItalic.otf  Aeonik-Medium.otf  Aeonik-MediumItalic.otf
Aeonik-Regular.otf  Aeonik-RegularItalic.otf  Aeonik-Thin.otf
Aeonik-ThinItalic.otf  PPEditorialNew-Bold.ttf  PPEditorialNew-Heavy.ttf
PPEditorialNew-Regular.ttf  PPNeueBit-Bold.ttf  PPNeueBit-Regular.ttf
```

### Private Vercel Blob

1. Connect the private store to the Oncyber project for each intended
   environment. Vercel supplies `BLOB_STORE_ID` and a short-lived
   `VERCEL_OIDC_TOKEN` at build time.
2. The `oncyberio/oncyber` **dev** and **console-home** previews use one approved
   archive. Enable the store connection for both branches and upload the archive
   once as `oncyber-fonts.tar.gz` at the private store root, without a random suffix.
   Leave both `LICENSED_FONTS_*` variables unset. The build verifies the SHA-256
   checksum against `devArchiveHash` in the script before extraction. If the
   archive changes, review it and update the checksum. Missing or mismatched
   automatic downloads leave the fallback fonts available.
3. For another path or environment, set `LICENSED_FONTS_URL` to the direct HTTPS
   URL of the blob. Explicit downloads fail the build on errors.
4. Redeploy and check the build log for `Licensed fonts: 19 files ready.`

The build sends the OIDC token only to the exact private hostname of the
connected store and refuses redirects. A 401 or 403 warrants checking the
store connection, URL and OIDC settings for that deployment environment.

For other hosts or local builds, an explicit `LICENSED_FONTS_TOKEN` takes
precedence as the bearer token. Keep credentials server-side. The archive
stays private, while browsers download the individual web fonts from the
deployed site. Check your web font licenses before deploying.

If you fork Oncyber and want the same look, buy your own license from the
foundries or swap in an open family.
