import { matchLanguage, pickLanguage, translate } from "./language";
import en from "./en/index.json";
import es from "./es/index.json";
import esApp from "./es/app.json";

test("browser tags map to their base language", () => {
    expect(matchLanguage("es-MX")).toBe("es");
    expect(matchLanguage("es_419")).toBe("es");
    expect(matchLanguage("zh-Hant-TW")).toBe("zh");
    expect(matchLanguage("pt-BR")).toBeNull();
    expect(matchLanguage(undefined)).toBeNull();
});

test("?lang wins, then the saved choice, then the browser, then English", () => {
    const browser = ["pt-BR", "es-AR", "en-US"];
    expect(pickLanguage({ query: "ja", stored: "en", browser })).toBe("ja");
    expect(pickLanguage({ query: "xx", stored: "en", browser })).toBe("en");
    expect(pickLanguage({ stored: "ko", browser })).toBe("ko");
    expect(pickLanguage({ stored: "bogus", browser })).toBe("es");
    expect(pickLanguage({ browser: ["fr-FR"] })).toBe("en");
    expect(pickLanguage({})).toBe("en");
});

test("translation falls back to English, then to the key, and fills values", () => {
    expect(translate("es", "SETTINGS")).toBe("Ajustes");
    expect(translate("ja", "My spaces")).toBe("My spaces");
    expect(translate("es", "My spaces")).toBe("Mis espacios");
    expect(translate("es", "Use {name} template", { name: "Loft" })).toBe(
        "Usar la plantilla Loft"
    );
    expect(translate("en", "{count} visits", { count: 3 })).toBe("3 visits");
    expect(translate("es", undefined)).toBeUndefined();
    expect(translate("es", "constructor")).toBe("constructor");
});

test("Spanish covers every older key and keeps every placeholder", () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(esApp)) {
        const wanted = (key.match(/\{\w+\}/g) || []).sort();
        expect([key, (text.match(/\{\w+\}/g) || []).sort()]).toEqual([
            key,
            wanted,
        ]);
    }
});

test.each([
    ["en", "Pay 2¢", "Return to payment"],
    ["es", "Pagar 2¢", "Volver al pago"],
    ["ja", "2¢を支払う", "支払いに戻る"],
    ["ko", "2¢ 결제하기", "결제 화면으로 돌아가기"],
    ["zh", "支付 2¢", "返回支付页面"],
] as const)(
    "priced payment and return actions in %s",
    (language, pay, back) => {
        expect(translate(language, "PAY_PRICE", { price: "2¢" })).toBe(pay);
        expect(translate(language, "RETURN_TO_PAYMENT")).toBe(back);
    }
);
