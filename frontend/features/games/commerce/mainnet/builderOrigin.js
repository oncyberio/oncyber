// Only the exact public client origin is safe to publish at build time.
// The API handles the merchant, the switch for new orders and receipt checks.
function builderOrigin(value) {
    try {
        const url = new URL(value);
        if (url.protocol === "https:" && value === url.origin)
            return url.origin;
    } catch {
        // Missing or invalid settings leave ordinary builds without checkout.
    }
    return "";
}
module.exports = { builderOrigin };
