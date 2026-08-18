#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env. Copy .env.example to .env and fill in the deployment values." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

: "${SEPOLIA_RPC_URL:?SEPOLIA_RPC_URL is missing from .env}"
: "${PRIVATE_KEY:?PRIVATE_KEY is missing from .env}"

export RPC_URL="$SEPOLIA_RPC_URL"
export BLOCK_EXPLORER_URL="${BLOCK_EXPLORER_URL:-https://sepolia.etherscan.io}"

echo "Building contracts..."
forge build

echo "Deploying MomoSwap to Sepolia and seeding the test pool..."
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$SEPOLIA_RPC_URL" \
  --chain-id 11155111 \
  --broadcast \
  -vv

DEPLOYMENT_FILE="deployments/11155111.json"
if [[ ! -f "$DEPLOYMENT_FILE" ]]; then
  echo "Expected deployment file was not created: $DEPLOYMENT_FILE" >&2
  exit 1
fi

echo "Syncing frontend/.env with the deployed addresses..."
node scripts/sync-frontend-env.mjs "$DEPLOYMENT_FILE"

echo ""
echo "Sepolia deployment complete. Start the frontend with:"
echo "  cd frontend && npm run dev"
echo "Connect the TEST_USER wallet (or deployer if TEST_USER was omitted)."
