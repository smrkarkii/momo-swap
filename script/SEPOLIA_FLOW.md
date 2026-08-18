# Sepolia script flow

Copy the repository `.env.example` to `.env`, fill in `SEPOLIA_RPC_URL` and
`PRIVATE_KEY`, then run the scripts in this order. Foundry loads the root `.env`
for `vm.env*` calls.

```bash
set -a; source .env; set +a

forge script script/DeployContracts.s.sol:DeployContracts \
  --rpc-url "$SEPOLIA_RPC_URL" --chain-id 11155111 --broadcast -vv
```

Copy the printed factory, router, and token addresses into `.env`, then run:

```bash
forge script script/CreatePoolAndAddLiquidity.s.sol:CreatePoolAndAddLiquidity \
  --rpc-url "$SEPOLIA_RPC_URL" --chain-id 11155111 --broadcast -vv
```

Set `SWAP_INPUT_TOKEN` and `SWAP_OUTPUT_TOKEN` in `.env`, then run the router
swap:

```bash
forge script script/SwapFromRouter.s.sol:SwapFromRouter \
  --rpc-url "$SEPOLIA_RPC_URL" --chain-id 11155111 --broadcast -vv
```

The deployer needs Sepolia ETH for deployment and setup. The wallet used by the
frontend needs Sepolia ETH for approval and swap gas, and must be `TEST_USER`
or the deployer if `TEST_USER` is omitted.
