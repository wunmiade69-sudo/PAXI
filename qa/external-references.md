# External references used during finalization

## BNB Smart Chain / BscScan transaction verification

The verifier uses BscScan's proxy/RPC-compatible methods for `eth_getTransactionByHash`, `eth_getTransactionReceipt`, and `eth_blockNumber`, and validates BEP-20 `Transfer` logs for the canonical USDT contract.

References:

1. [BscScan API reference](https://bscscan.com/api) — documents BscScan API modules, including the proxy/RPC-compatible interface.
2. [Etherscan `eth_getTransactionByHash` endpoint](https://docs.etherscan.io/api-reference/endpoint/ethgettransactionbyhash) — current reference for the Etherscan/BscScan-compatible transaction lookup shape.
3. [BscScan token transfer pages](https://bscscan.com/tokentxns) — confirms the BEP-20 token-transfer surface used for transaction semantics.

## Telegram native launch data

1. [Telegram Mini Apps documentation](https://core.telegram.org/bots/webapps) — documents the native Mini App bridge and its signed initialization data. PAXI forwards raw launch data to the server for validation and never treats the browser copy as trusted authentication.

The same official Mini Apps documentation states that a bot’s chat menu button can be configured through BotFather with `/setmenubutton` or via **Bot Settings → Menu Button**. PAXI requires this bot-side configuration to open inside Telegram rather than as a standard Chrome URL.
