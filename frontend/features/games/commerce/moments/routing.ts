/** Host-only projection of an authenticated Oncyber account and a verified
 * Privy user. No browser-provided wallet list is proof of ownership. */
type Parent = { account: string; address: string; primary: boolean };
export interface VerifiedVisitor {
    account: string;
    privySubject: string;
    embedded: {
        subject: string;
        address: string;
        chainType: string;
        provider: string;
    }[];
    // null means verification could not be completed. [] is a verified absence.
    verifiedEthereumParents: Parent[] | null;
}

function address(input: string) {
    if (!/^0x[0-9a-f]{40}$/i.test(input) || /^0x0{40}$/i.test(input))
        throw new Error("Invalid Ethereum address");
    return input.toLowerCase();
}

// Shared pure routing for the real Sepolia pilot and offline examples.
export function routeMoment(visitor: VerifiedVisitor) {
    const {
        account,
        privySubject: subject,
        embedded,
        verifiedEthereumParents: parents,
    } = visitor;
    if (!account || !subject || !parents)
        throw new Error("Verification unavailable");
    const wallets = embedded.filter(
        (w) => w.provider === "privy" && w.chainType === "ethereum"
    );
    if (wallets.length !== 1 || wallets[0].subject !== subject)
        throw new Error("Verify the embedded wallet");
    const mintTo = address(wallets[0].address);
    if (parents.some((p) => p.account !== account))
        throw new Error("Account mismatch");
    const primary =
        parents.length > 1 ? parents.filter((p) => p.primary) : parents;
    if (parents.length && primary.length !== 1)
        throw new Error("Choose a primary wallet");
    const recipient = primary.length ? address(primary[0].address) : mintTo;
    return {
        account,
        subject,
        chainId: 11155111 as const,
        mintTo,
        recipient,
        forward: recipient !== mintTo,
    };
}

// Fictional, local-only fixtures. Do not turn this into a wallet selector
// by reading account names, injected providers or data in a game message.
export function exampleVisitor(linked: boolean): VerifiedVisitor {
    const account = "example-oncyber";
    const privySubject = "example-privy";
    return {
        account,
        privySubject,
        embedded: [
            {
                provider: "privy",
                subject: privySubject,
                chainType: "ethereum",
                address: "0x" + "a1".repeat(20),
            },
        ],
        verifiedEthereumParents: linked
            ? [
                  {
                      account,
                      primary: true,
                      address: "0x" + "b2".repeat(20),
                  },
              ]
            : [],
    };
}
