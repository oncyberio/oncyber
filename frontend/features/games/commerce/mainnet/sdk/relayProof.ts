import {
    _TypedDataEncoder,
    arrayify,
    Interface,
    verifyMessage,
} from "ethers/lib/utils";

// EVM-only v1 order format, checked against getOrderId() in
// @relay-protocol/settlement-sdk 0.0.165. Each address in a bytes field is
// exactly 20 bytes. This avoids shipping the SDK's unrelated chain clients.
// https://docs.relay.link/references/api/api_core_concepts/input-validation
const fields = (list: string) =>
    list.split(" ").map((pair) => {
        const [name, type] = pair.split(":");
        return { name, type };
    });
const orderTypes = {
    Order: fields(
        "version:string solverChainId:string solver:address salt:uint256 " +
            "inputs:Input[] output:Output fees:Fee[]"
    ),
    Input: fields("payment:InputPayment refunds:InputRefund[]"),
    InputPayment: fields(
        "chainId:string currency:bytes amount:uint256 weight:uint256"
    ),
    InputRefund: fields(
        "chainId:string recipient:bytes currency:bytes minimumAmount:uint256 " +
            "deadline:uint32 extraData:bytes"
    ),
    Output: fields(
        "chainId:string payments:OutputPayment[] deadline:uint32 " +
            "calls:bytes[] extraData:bytes"
    ),
    OutputPayment: fields(
        "recipient:bytes currency:bytes minimumAmount:uint256 expectedAmount:uint256"
    ),
    Fee: fields(
        "recipientChainId:string recipient:bytes currencyChainId:string " +
            "currency:bytes amount:uint256"
    ),
};

export function signedOrder(
    order: Record<string, unknown>,
    orderId: string,
    signature: string,
    solver: string
) {
    const id = _TypedDataEncoder.hashStruct("Order", orderTypes, order);
    return (
        id === orderId &&
        verifyMessage(arrayify(id), signature).toLowerCase() === solver
    );
}

const abi = new Interface([
    "function approve(address spender,uint256 amount)",
    "function depositErc20(address depositor,address token,uint256 amount,bytes32 id)",
]);

// Compare full encodings, including their length. No quote-supplied
// transaction or gas settings are passed to the wallet.
export function relayCalldata(
    owner: string,
    token: string,
    units: bigint,
    depository: string,
    orderId: string
) {
    return [
        abi.encodeFunctionData("approve", [depository, units]),
        abi.encodeFunctionData("depositErc20", [owner, token, units, orderId]),
    ];
}
