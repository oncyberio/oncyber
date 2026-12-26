// Official Ethereum contracts published at https://www.birds.app/.
// Both are ERC-1967 proxies. A new implementation requires review before
// we use its pricing, event format or rules for choosing the observer.
export const OBSERVATIONS =
    "0xCF24e99e8706fF84F90e92e73aD644a1e17bEB45" as const;
export const BIRDS = "0x75de5Bc35248026faBcb2382Cf322Bc79dFD1A8C";
export const deployments = [
    {
        proxy: OBSERVATIONS,
        implementation: "0xd790524b095835ff806e844b9f454440ae551ba9",
        hash: "0x25ccd1bbc3af2decfc6eb1d69c2b990b6542d09c6c3288bf39b32dbb2aad46d1",
    },
    {
        proxy: BIRDS,
        implementation: "0x7e6af0854f86a4607c687b55375eee5f6a516bbb",
        hash: "0x7c2812e4a032d3ac27cbc5e5924d879b508c7178e12238bbbd9eb61480f1d334",
    },
];
