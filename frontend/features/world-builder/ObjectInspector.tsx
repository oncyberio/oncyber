import Icon from "@features/landing-carousel/components/Icon";
import { ActionButton } from "@styles/brand";
import { paint, type Item } from "./plan";
import { names } from "./commands";
import { Glyph } from "./Glyph";
export default function Inspector({
    item,
    edit,
    ride,
    disabled,
    close,
}: {
    item: Item;
    edit: (edits: unknown[], note: string) => Promise<boolean>;
    ride: () => void;
    disabled: boolean;
    close: () => void;
}) {
    const label = names[item.kind];
    const change = (patch: Partial<Item>, note: string) =>
        void edit(
            [{ op: "change", id: item.id, ...patch }],
            note + " " + label.toLowerCase()
        );
    return (
        <div
            className="inspector surface"
            role="group"
            aria-label="Edit object"
        >
            <div className="row">
                <strong>
                    {label} {item.id.split("-").pop()}
                </strong>
                <button className="tool" onClick={close} aria-label="Deselect">
                    <Icon name="close" size={14} />
                </button>
            </div>
            <fieldset disabled={disabled}>
                <div className="row palette">
                    {paint.map((color) => (
                        <button
                            key={color}
                            style={{ backgroundColor: color }}
                            onClick={() => change({ color }, "Repainted")}
                            aria-label={"Paint " + color}
                            aria-pressed={color === item.color}
                        />
                    ))}
                </div>
                <div className="row">
                    {(
                        [
                            ["back", -1, 0],
                            ["up", 0, -1],
                            ["down", 0, 1],
                            ["forward", 1, 0],
                        ] as const
                    ).map(([name, x, z]) => (
                        <button
                            className="tool"
                            key={name}
                            title={"Move " + name}
                            aria-label={"Move " + name}
                            onClick={() =>
                                change(
                                    { x: item.x + x, z: item.z + z },
                                    "Moved"
                                )
                            }
                        >
                            <Icon name={name} />
                        </button>
                    ))}
                    <button
                        className="tool"
                        aria-label="Rotate"
                        title="Rotate 30°"
                        onClick={() =>
                            change({ turn: (item.turn + 30) % 360 }, "Rotated")
                        }
                    >
                        <Glyph name="rotate" />
                    </button>
                </div>
                <div className="row">
                    <button
                        className="tool"
                        onClick={() =>
                            void edit(
                                [{ op: "remove", id: item.id }],
                                "Removed " + label.toLowerCase()
                            ).then((ok) => {
                                if (ok) close();
                            })
                        }
                    >
                        Remove
                    </button>
                    {["wheel", "carousel"].includes(item.kind) && (
                        <ActionButton $variant="white" onClick={ride}>
                            Ride
                        </ActionButton>
                    )}
                </div>
            </fieldset>
        </div>
    );
}
