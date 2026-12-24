import { dualsenseReport, triggerBytes } from "./dualsense";

test("trigger bytes stay in their 11 and switch off cleanly", () => {
    expect([...triggerBytes({ kind: "off" })].slice(0, 2)).toEqual([5, 0]);
    expect(triggerBytes({ kind: "resist", strength: 0 })[0]).toBe(5);
    const click = triggerBytes({ kind: "click", from: 1, to: 1, strength: 1 });
    expect(click).toHaveLength(11);
    expect(click[0]).toBe(0x25);
    // Two zones, start before end.
    const zones = click[1] | (click[2] << 8);
    expect(zones.toString(2).replace(/0/g, "")).toBe("11");
    const shake = triggerBytes({ kind: "shake", from: 0, strength: 1, hz: 40 });
    expect(shake[1] | (shake[2] << 8)).toBe(0x3ff);
    expect(shake[9]).toBe(40);
});

test("a cable report flags only what was asked", () => {
    const { id, data } = dualsenseReport({ light: "#010203" }, false);
    expect(id).toBe(2);
    expect(data).toHaveLength(47);
    expect(data[0]).toBe(0);
    expect([...data.slice(44)]).toEqual([1, 2, 3]);
    expect(dualsenseReport({ left: { kind: "off" } }, false).data[0]).toBe(8);
});

test("a Bluetooth report ends in the checksum of what precedes it", () => {
    const { id, data } = dualsenseReport({ right: { kind: "off" } }, true);
    expect(id).toBe(0x31);
    expect(data).toHaveLength(77);
    // A CRC-32 over data with its own checksum leaves a fixed remainder.
    let crc = 0xffffffff;
    for (const byte of [0xa2, 0x31, ...data]) {
        crc ^= byte;
        for (let i = 0; i < 8; i++)
            crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    expect(crc >>> 0).toBe(0xdebb20e3);
});
