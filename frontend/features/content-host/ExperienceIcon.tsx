import React from "react";
import ExperienceControlIcon, {
    experienceControlIconAsset,
} from "@ui/components/ExperienceControlIcon";

/** One of the site's icons, by name, for a button over a world. */
export default function ExperienceIcon({
    name,
    size,
}: {
    name: string;
    size?: number;
}) {
    if (experienceControlIconAsset(name))
        return (
            <ExperienceControlIcon
                name={name}
                size={size}
                className="experience-icon"
            />
        );
    return (
        <img
            className="experience-icon"
            src={`/icons/${name}.svg`}
            alt=""
            aria-hidden="true"
            width={size ?? 18}
            height={size ?? 18}
            draggable={false}
        />
    );
}
