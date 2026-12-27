# Optional game purchases

The public gallery host runs Luna Luna and published games without checkout.
No payment keys or signing services are required. The portable SDK retains
`purchase` and `purchase-result` for compatible hosts. A game must remain
playable when those messages have no handler.

Use the [local test-credit simulator](social-sdk.md) to test an integration.
The simulator stores no funds and cannot authorize real payments.
