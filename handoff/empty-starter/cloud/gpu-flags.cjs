// Container-only: adds Chromium flags to whatever launches a browser here.
//   GPU_MODE=vulkan  software WebGPU that keeps its device
//   GPU_MODE=webgl   no WebGPU at all, so three falls back to WebGL 2
const cp = require("child_process");
const real = cp.spawn;
const MODES = {
    vulkan: {
        args: [
            "--enable-unsafe-webgpu",
            "--use-vulkan=swiftshader",
            "--use-gl=angle",
            "--use-angle=vulkan",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
        ],
        features: ["Vulkan", "VulkanFromANGLE", "DefaultANGLEVulkan"],
        drop: /^--(use-gl|use-angle|use-vulkan)=/,
    },
    webgl: {
        args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
        ],
        features: [],
        drop: /^--(use-gl|use-angle|use-vulkan|enable-unsafe-webgpu)/,
        disable: ["WebGPU", "WebGPUService"],
    },
};
cp.spawn = function (command, args, options) {
    const mode = MODES[process.env.GPU_MODE];
    if (
        mode &&
        Array.isArray(args) &&
        /chrom|headless/i.test(String(command))
    ) {
        args = args.filter((a) => !mode.drop.test(a));
        const at = args.findIndex((a) => a.startsWith("--enable-features="));
        if (mode.features.length) {
            const list = mode.features.join(",");
            if (at >= 0) args[at] += "," + list;
            else args.push(`--enable-features=${list}`);
        }
        if (mode.disable) {
            const off = args.findIndex((a) =>
                a.startsWith("--disable-features=")
            );
            if (off >= 0) args[off] += "," + mode.disable.join(",");
            else args.push(`--disable-features=${mode.disable.join(",")}`);
            args.push("--disable-blink-features=WebGPU");
        }
        // Flags go before the page address, if there is one.
        args = [...mode.args, ...args];
        if (process.env.GPU_DEBUG) console.error(command, args.join(" "));
    }
    return real.call(this, command, args, options);
};
