#!/usr/bin/env bash
# Deploy MomoSwap to a local Anvil chain and sync frontend/.env
#
# Prerequisites (run in WSL from repo root):
#   1. anvil --host 0.0.0.0   (separate terminal; 0.0.0.0 lets Windows/MetaMask reach it)
#   2. ./scripts/deploy-local.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
PRIVATE_KEY="${PRIVATE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}"
CHAIN_ID="${CHAIN_ID:-31337}"

echo "Deploying to $RPC_URL (chain $CHAIN_ID)..."

PRIVATE_KEY="$PRIVATE_KEY" forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$RPC_URL" \
  --broadcast \
  -vvv

DEPLOYMENT_FILE="deployments/${CHAIN_ID}.json"
if [[ ! -f "$DEPLOYMENT_FILE" ]]; then
  echo "Expected deployment file not found: $DEPLOYMENT_FILE" >&2
  exit 1
fi

RPC_URL="$RPC_URL" node "$ROOT/scripts/sync-frontend-env.mjs" "$DEPLOYMENT_FILE"

echo ""
echo "Done. Start the frontend from Windows or WSL:"
echo "  cd frontend && npm run dev"
echo ""
echo "MetaMask: add network RPC $RPC_URL, chain ID $CHAIN_ID"
echo "Import Anvil account #1 for test tokens:"
echo "  0x59c6995e998f97a5a0044966f094538e9dc86e535c8a8b4593e46532293d9915"
