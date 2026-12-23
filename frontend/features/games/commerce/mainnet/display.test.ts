import { balanceText, feeText } from "./display";
import { amount } from "./terms";

test("summary balances use two decimal places, even across a carry or beyond Number precision", () => {
    expect(balanceText(1n)).toBe("0.00");
    expect(balanceText(4923621n)).toBe("4.92");
    expect(balanceText(999995000n)).toBe("1,000.00");
    expect(balanceText(9007199254740993123456n)).toBe(
        "9,007,199,254,740,993.12"
    );
    expect(amount(4923621n)).toBe("4.923621 OUSD");
});

test("the fee can show a tenth of a cent without implying a charge when unavailable", () => {
    expect(feeText(1000n)).toBe("−0.1¢");
    expect(feeText(410n)).toBe("<0.1¢");
    expect(feeText(0n)).toBeUndefined();
    expect(feeText()).toBeUndefined();
});
