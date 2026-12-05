# @cleave-protocol/n8n-nodes-cleave

This is an n8n community node. It lets you use [Cleave Protocol](https://cleave.fi) in your n8n workflows.

Cleave Protocol quotes token swaps that can be split across several DEX pools, on Ethereum, Arbitrum, Base, BNB Chain, Polygon and Optimism, and cross-chain swaps between any two of them. The quoted output includes swap and route fees; the wallet pays network gas separately. Cleave returns unsigned transactions; the user signs every transaction from their own wallet, and Cleave never signs for a user.

This node only reads quotes, statuses, tokens and prices. It never signs or sends a transaction.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/n8n-community-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `@cleave-protocol/n8n-nodes-cleave`.

## Operations

| Operation              | What it returns                                                                                                                                                                                                                                                                                                                                         | API                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Get Quote              | A quote for a token swap on one chain: expected amount, USD estimates, notices, the token approvals to send first and, with a recipient, slippage and a deadline, a ready transaction to sign                                                                                                                                                           | `GET /v1/quote`                            |
| Get Cross-Chain Quote  | A quote for a transfer or swap from one chain to another: amount on arrival, minimum and estimated time. With a sender and a recipient (plus slippage and a deadline when the route swaps on the source chain), also the approvals to send first and a ready transaction. Simplified output uses the first route that needs no claim on the destination | `GET /v1/quote` with `toChainId`           |
| Get Cross-Chain Status | The state of a sent cross-chain transfer: pending, in flight, ready to claim, delivered, refunded or failed, and what arrived                                                                                                                                                                                                                           | `GET /v1/bridge/status/{chainId}/{txHash}` |
| Search Tokens          | Tokens on a chain that match a symbol, name or address, one item per token                                                                                                                                                                                                                                                                              | `GET /v1/tokens/search`                    |
| Get Prices             | USD prices of up to 4 tokens on one chain, one item per token                                                                                                                                                                                                                                                                                           | `GET /v1/prices`                           |
| Get Supported Chains   | The chains Cleave quotes on, one item per chain                                                                                                                                                                                                                                                                                                         | `GET /v1/meta`                             |

Get Quote, Get Cross-Chain Quote, Get Cross-Chain Status and Get Supported Chains have a **Simplify** option, on by default. It returns at most 10 fields; Get Cross-Chain Quote returns 12, because a route also needs both chain ids, its expiry and the amount's decimals and kind next to the transaction. Simplified quotes keep the quote time (`quotedAt` and `ttlSec`, or the route's `expiresAt`), so a later wallet step can check that the quote is still fresh. Turn Simplify off to get the full API answer; Get Supported Chains then returns one full chain record per item.

Amounts are in the token's smallest unit. For example, `100000000` is 100 USDC on Base, which has 6 decimals. USDC has 18 decimals on BNB Chain. For the native coin (ETH, BNB or POL), use the address `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE`.

## Credentials

No credentials are needed. With **Authentication** set to **None**, the node calls Cleave's public API, which needs no key. Its rate limits count per IP address and differ by operation:

| Operations                                      | Limit                                |
| ----------------------------------------------- | ------------------------------------ |
| Get Quote and Get Cross-Chain Quote             | 40 per 10 seconds and 120 per minute |
| Search Tokens                                   | 60 per 10 seconds                    |
| Get Supported Chains and Get Cross-Chain Status | 40 per 10 seconds                    |
| Get Prices                                      | 30 per 10 seconds                    |

The full table is under [Rate limits](https://cleave.fi/docs/api#rate-limits) in the API documentation.

If you have a Cleave partner key:

1. In n8n, create a **Cleave Protocol Partner API** credential and paste the key (`cq_live_...`).
2. In the node, set **Authentication** to **Partner API Key** and select the credential.

Requests then go to the partner API (`/partner/v1/`) and count against the key's own limit. Get Cross-Chain Status always uses the public API and never sends the key. To ask for a key, see the [API documentation](https://cleave.fi/docs/api).

## Compatibility

Built with `@n8n/node-cli` 1.4.3 and tested with n8n 2.50.7. The node has no runtime dependencies.

## Usage

Example: quote 100 USDC to ETH on Base.

1. Add the **Cleave Protocol** node and choose **Get Quote**.
2. Set **Chain** to Base.
3. Set **Token to Sell** to `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` (USDC on Base).
4. Set **Token to Buy** to `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE` (ETH).
5. Set **Amount (Base Units)** to `100000000`.

The output has `amountOut` (in wei), `amountOutUsd`, `minOut`, `quotedAt`, `ttlSec`, `approvals` and any `notices`. To get a ready transaction, add **Recipient**, **Slippage** and **Deadline** under **Additional Fields**. Use the `approvals` and `tx` from the same output: they come from one execution. In the user's wallet, check the token's current allowance for each `spender` first, send only the approvals still needed, in order (an ERC-20 `approve` of `amount` to `spender` on `token`, or the entry's own `tx` when it has one), and wait for each to succeed. Then send `tx` with its own `to`, `data` and `value`, including any native value. A quote is valid for a few seconds, so quote again just before signing.

For Get Cross-Chain Quote, a ready transaction needs **Sender** and **Recipient**. A route that swaps on the source chain also needs **Slippage** and **Deadline**, and a token-to-token quote needs **Slippage** of at least 1. **Deadline** is a future Unix time in seconds. The simplified `approvals` and `tx` belong to the same route; send them as described above. When every route on a lane needs a claim on the destination chain, the simplified output has `tx: null` and a `claim_routes_only` notice; turn off **Simplify** to get the routes.

To find a token's address, use **Search Tokens** first. It returns one item per match (searching `usdc` on Base returns both USDC and USDbC), so pick the one verified contract you want on the intended chain before passing its `address` to Get Quote.

The example workflow in [`examples/quote-workflow.json`](examples/quote-workflow.json) runs Get Supported Chains, Search Tokens, Get Prices, Get Quote (100 USDC to ETH on Base) and Get Cross-Chain Quote (100 USDC from Base to Arbitrum). Import it from the n8n editor menu with **Import from File**.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Cleave Protocol API documentation](https://cleave.fi/docs/api)
- [Terms of Use](https://cleave.fi/terms) and [Privacy Policy](https://cleave.fi/privacy)

## Version history

- 0.1.0: First release. Get Quote, Get Cross-Chain Quote, Get Cross-Chain Status, Search Tokens, Get Prices and Get Supported Chains, with an optional partner key.
