import { useEffect, useState } from "react";
import Icon from "@features/landing-carousel/components/Icon";
import { isProductImage } from "../../../../../games/runtime/src/storefront";
import { LOCAL_RELEASES_PATH } from "../../publish/gameRelease";
import { PARK_ID, parkProducts, type Products } from "./catalog";
import type { Site } from "./client";

// A normal img follows redirects. Fetch published art without credentials
// and display only the local raster blob for this particular product.
function Portrait({ path, local }: { path: string; local: boolean }) {
    const [src, setSrc] = useState(local ? path : undefined);
    useEffect(() => {
        if (local) return;
        const controller = new AbortController();
        let url: string;
        async function load() {
            const response = await fetch(path, {
                mode: "same-origin",
                credentials: "omit",
                redirect: "error",
                referrerPolicy: "no-referrer",
                signal: controller.signal,
            });
            if (!response.ok || response.redirected) return;
            const blob = await response.blob();
            if (
                controller.signal.aborted ||
                !blob.size ||
                !/^image\/(png|jpeg|webp)$/.test(blob.type)
            )
                return;
            url = URL.createObjectURL(blob);
            setSrc(url);
        }
        void load().catch(() => {
            // A missing portrait must never hide the item, price or controls.
        });
        return () => {
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    }, [path, local]);
    return (
        <span className="preview" aria-hidden="true">
            {src ? (
                <img
                    src={src}
                    alt=""
                    draggable={false}
                    onError={() => setSrc(undefined)}
                />
            ) : (
                <Icon name="gallery" size={20} />
            )}
        </span>
    );
}

export function ProductPortrait({
    site: { game, release, branch },
    frameSrc,
    products,
    id,
}: {
    site: Site;
    frameSrc: string;
    products: Products;
    id: string;
}) {
    const root = `${LOCAL_RELEASES_PATH}/${game}/${release}/`;
    const image = Object.hasOwn(products, id) && products[id].image;
    if (
        branch ||
        !/^[a-z0-9][a-z0-9-]{0,62}$/.test(game) ||
        !/^[a-f0-9]{16}$/.test(release) ||
        frameSrc !== root + "index.html" ||
        !isProductImage(image)
    )
        return null;
    // No release can opt into host media, even by copying the park manifest.
    const local = products === parkProducts;
    if (local && game !== PARK_ID) return null;
    const path = (local ? "/" : root) + image;
    return <Portrait key={path} path={path} local={local} />;
}
