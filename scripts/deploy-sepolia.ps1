$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$dotenvPath = Join-Path $repoRoot '.env'

if (-not (Test-Path -LiteralPath $dotenvPath)) {
  throw "Missing $dotenvPath. Copy .env.example to .env and fill in the deployment values."
}

function Get-DotEnvValue {
  param([string]$Name)

  foreach ($line in Get-Content -LiteralPath $dotenvPath) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) {
      continue
    }

    $parts = $trimmed -split '=', 2
    if ($parts.Count -ne 2 -or $parts[0].Trim() -ne $Name) {
      continue
    }

    $value = $parts[1].Trim()
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
      $value = $value.Substring(1, $value.Length - 2)
    }
    return $value
  }

  return $null
}

$rpcUrl = Get-DotEnvValue 'SEPOLIA_RPC_URL'
$privateKey = Get-DotEnvValue 'PRIVATE_KEY'
$testUser = Get-DotEnvValue 'TEST_USER'
$blockExplorerUrl = Get-DotEnvValue 'BLOCK_EXPLORER_URL'

if ([string]::IsNullOrWhiteSpace($rpcUrl)) {
  throw 'SEPOLIA_RPC_URL is missing from .env.'
}
if ([string]::IsNullOrWhiteSpace($privateKey) -or $privateKey -like '*YOUR_*') {
  throw 'PRIVATE_KEY is missing or still a placeholder in .env.'
}

$env:PRIVATE_KEY = $privateKey
$env:RPC_URL = $rpcUrl
$env:SEPOLIA_RPC_URL = $rpcUrl
if (-not [string]::IsNullOrWhiteSpace($testUser)) {
  $env:TEST_USER = $testUser
}
if ([string]::IsNullOrWhiteSpace($blockExplorerUrl)) {
  $env:BLOCK_EXPLORER_URL = 'https://sepolia.etherscan.io'
} else {
  $env:BLOCK_EXPLORER_URL = $blockExplorerUrl
}

Push-Location $repoRoot
try {
  Write-Host 'Building contracts...'
  & forge build
  if ($LASTEXITCODE -ne 0) {
    throw 'forge build failed.'
  }

  Write-Host 'Deploying MomoSwap to Sepolia and seeding the test pool...'
  & forge script script/Deploy.s.sol:Deploy `
    --rpc-url $rpcUrl `
    --chain-id 11155111 `
    --broadcast `
    -vv
  if ($LASTEXITCODE -ne 0) {
    throw 'Sepolia deployment failed.'
  }

  $deploymentPath = Join-Path $repoRoot 'deployments/11155111.json'
  if (-not (Test-Path -LiteralPath $deploymentPath)) {
    throw "Expected deployment file was not created: $deploymentPath"
  }

  Write-Host 'Syncing frontend/.env with the deployed addresses...'
  & node scripts/sync-frontend-env.mjs $deploymentPath
  if ($LASTEXITCODE -ne 0) {
    throw 'Frontend environment sync failed.'
  }

  Write-Host ''
  Write-Host 'Sepolia deployment complete.'
  Write-Host 'Start the frontend with: cd frontend; npm run dev'
  Write-Host 'Connect the TEST_USER wallet (or deployer if TEST_USER was omitted).'
} finally {
  Pop-Location
}
