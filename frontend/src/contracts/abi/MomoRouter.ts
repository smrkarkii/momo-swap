export const momoRouterAbi = [
  {
    type: 'function',
    name: 'FACTORY',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'WETH',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'addLiquidity',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token0', type: 'address' },
      { name: 'token1', type: 'address' },
      { name: 'amount0', type: 'uint256' },
      { name: 'amount1', type: 'uint256' },
      { name: 'minAmount0', type: 'uint256' },
      { name: 'minAmount1', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [
      { name: 'amountA', type: 'uint256' },
      { name: 'amountB', type: 'uint256' },
      { name: 'liquidity', type: 'uint256' },
    ],
  },
  {
    type: 'function', name: 'addLiquidityETH', stateMutability: 'payable',
    inputs: [
      { name: 'token', type: 'address' }, { name: 'amountTokenDesired', type: 'uint256' },
      { name: 'amountTokenMin', type: 'uint256' }, { name: 'amountETHMin', type: 'uint256' },
      { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ],
    outputs: [
      { name: 'amountToken', type: 'uint256' }, { name: 'amountETH', type: 'uint256' }, { name: 'liquidity', type: 'uint256' },
    ],
  },
  {
    type: 'function', name: 'removeLiquidity', stateMutability: 'nonpayable',
    inputs: [
      { name: 'token0', type: 'address' }, { name: 'token1', type: 'address' },
      { name: 'liquidity', type: 'uint256' }, { name: 'amountAMin', type: 'uint256' },
      { name: 'amountBMin', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amountA', type: 'uint256' }, { name: 'amountB', type: 'uint256' }],
  },
  {
    type: 'function', name: 'removeLiquidityETH', stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' }, { name: 'liquidity', type: 'uint256' },
      { name: 'amountTokenMin', type: 'uint256' }, { name: 'amountETHMin', type: 'uint256' },
      { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amountToken', type: 'uint256' }, { name: 'amountETH', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'exactInput', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'token0', type: 'address' },
      { name: 'token1', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'swapTokensForExactTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'exactOutput', type: 'uint256' },
      { name: 'amountInMax', type: 'uint256' },
      { name: 'token0', type: 'address' },
      { name: 'token1', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amountIn', type: 'uint256' }],
  },
  {
    type: 'function', name: 'swapExactEthForTokens', stateMutability: 'payable',
    inputs: [
      { name: 'amountOutMin', type: 'uint256' }, { name: 'tokenOut', type: 'address' },
      { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ], outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
  {
    type: 'function', name: 'swapEthForExactTokens', stateMutability: 'payable',
    inputs: [
      { name: 'exactOutput', type: 'uint256' }, { name: 'tokenOut', type: 'address' },
      { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ], outputs: [{ name: 'amountIn', type: 'uint256' }],
  },
  {
    type: 'function', name: 'swapExactTokensForEth', stateMutability: 'nonpayable',
    inputs: [
      { name: 'exactInput', type: 'uint256' }, { name: 'amountOutMin', type: 'uint256' },
      { name: 'tokenIn', type: 'address' }, { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ], outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
  {
    type: 'function', name: 'swapTokensForExactEth', stateMutability: 'nonpayable',
    inputs: [
      { name: 'exactOutput', type: 'uint256' }, { name: 'amountInMax', type: 'uint256' },
      { name: 'tokenIn', type: 'address' }, { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' },
    ], outputs: [{ name: 'amountIn', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'calculateOutput',
    stateMutability: 'view',
    inputs: [
      { name: 'input', type: 'uint256' },
      { name: 'pairContract', type: 'address' },
      { name: 'inputToken', type: 'address' },
      { name: 'outputToken', type: 'address' },
    ],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'calculateInput',
    stateMutability: 'view',
    inputs: [
      { name: 'output', type: 'uint256' },
      { name: 'pairContract', type: 'address' },
      { name: 'inputToken', type: 'address' },
      { name: 'outputToken', type: 'address' },
    ],
    outputs: [{ name: 'amountIn', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'quote',
    stateMutability: 'pure',
    inputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'reserveA', type: 'uint112' },
      { name: 'reserveB', type: 'uint112' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'error',
    name: 'MomoRouter__SlippageCheckFail',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MomoRouter__DeadlineCrossed',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MomoRouter__NoLiquidityPair',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MomoRouter_InsufficientLiquidity',
    inputs: [],
  },
  {
    type: 'error',
    name: 'MomoRouter_NoLiquidityOwned',
    inputs: [],
  },
  { type: 'error', name: 'MomoRouter__InvalidETHSender', inputs: [] },
  { type: 'error', name: 'MomoRouter__ETHTransferFailed', inputs: [] },
  { type: 'error', name: 'MomoRouter__InsufficientETH', inputs: [] },
] as const;
