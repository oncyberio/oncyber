/** @jest-environment node */
import { utils } from "ethers";
import { confirmsPayment } from "./tempo";

const token = "0x20c0000000000000000000000000000000000001";
const owner = utils.getAddress("0x" + "a".repeat(40));
const recipient = utils.getAddress("0x" + "b".repeat(40));
const events = new utils.Interface([
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
    "event Approval(address indexed from,address indexed to,uint256 amount)",
]);

function log(event = "Transfer", amount = 20000) {
    return {
        address: token,
        ...events.encodeEventLog(events.getEvent(event), [
            owner,
            recipient,
            amount,
        ]),
    };
}

test("only the exact AlphaUSD transfer confirms a two-cent drink", () => {
    const paid = log();
    const unrelated = [
        log("Approval"),
        log("Transfer", 19999),
        log("Transfer", 20001),
        { ...paid, address: recipient },
    ];
    expect(confirmsPayment([], owner, recipient, 2)).toBe(false);
    expect(confirmsPayment(unrelated, owner, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], recipient, recipient, 2)).toBe(false);
    expect(confirmsPayment([paid], owner, owner, 2)).toBe(false);
    expect(confirmsPayment([...unrelated, paid], owner, recipient, 2)).toBe(
        true
    );
});
