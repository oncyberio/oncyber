/** @jest-environment jsdom */
import { copyLink } from "./copyLink";

const globals = globalThis as any;
const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
const provide = (value: unknown) =>
    Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value,
    });
afterEach(() => {
    delete globals.ClipboardItem;
    if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
});

test("asks for the clipboard during the press, before the link exists", async () => {
    const written: string[] = [];
    globals.ClipboardItem = class {
        constructor(readonly parts: Record<string, Promise<Blob>>) {}
    };
    const write = jest.fn(async ([item]) => {
        const blob = await item.parts["text/plain"];
        written.push(blob.type);
    });
    const writeText = jest.fn();
    provide({ write, writeText });
    let make: (link: string) => void;
    const copied = copyLink(new Promise<string>((resolve) => (make = resolve)));
    expect(write).toHaveBeenCalledTimes(1);
    expect(written).toEqual([]);
    make("https://example.org/?party=abc123");
    await copied;
    expect(written).toEqual(["text/plain"]);
    expect(writeText).not.toHaveBeenCalled();
});

test("falls back to plain text, then says that it couldn't", async () => {
    globals.ClipboardItem = class {};
    const writeText = jest.fn(async () => {});
    provide({
        write: async () => {
            throw new Error("No promises here");
        },
        writeText,
    });
    await copyLink("link");
    expect(writeText).toHaveBeenCalledWith("link");
    writeText.mockRejectedValueOnce(new Error("Blocked"));
    await expect(copyLink("link")).rejects.toThrow("Blocked");
    provide(undefined);
    await expect(copyLink("link")).rejects.toThrow();
});

test("a link that can't be made is copied nowhere", async () => {
    const writeText = jest.fn();
    provide({ writeText });
    await expect(
        copyLink(Promise.reject(new Error("The party is full.")))
    ).rejects.toThrow("The party is full.");
    expect(writeText).not.toHaveBeenCalled();
});
