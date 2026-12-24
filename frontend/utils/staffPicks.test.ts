import { db } from "@utils/firebaseAdmin";
import { readStaffPickIds, setStaffPick } from "./staffPicks";

jest.mock("@utils/firebaseAdmin", () => ({
    db: { collection: jest.fn(), runTransaction: jest.fn() },
}));
jest.mock("@utils/middlewares/authMiddleware", () => ({}));
jest.mock("@api/accounts/authenticate/utils/link", () => ({}));

it("shares simultaneous public reads, retries failures and preserves newer writes", async () => {
    const get = jest.fn();
    (db.collection as jest.Mock).mockReturnValue({ doc: () => ({ get }) });
    get.mockRejectedValueOnce(new Error("temporary"));
    await expect(readStaffPickIds()).rejects.toThrow("temporary");
    let finish: () => void;
    get.mockReturnValueOnce(
        new Promise((resolve) => {
            finish = () => resolve({ data: () => ({ ids: ["old"] }) });
        })
    );
    const first = readStaffPickIds();
    const second = readStaffPickIds();
    expect(get).toHaveBeenCalledTimes(2);
    (db.runTransaction as jest.Mock).mockResolvedValue(["new"]);
    await setStaffPick("new", true, "curator");
    finish();
    await expect(Promise.all([first, second])).resolves.toEqual([
        ["old"],
        ["old"],
    ]);
    await expect(readStaffPickIds()).resolves.toEqual(["new"]);
    get.mockResolvedValue({ data: () => ({ ids: ["updated"] }) });
    await expect(readStaffPickIds(true)).resolves.toEqual(["updated"]);
    expect(get).toHaveBeenCalledTimes(3);
});
