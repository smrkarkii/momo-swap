//SPDX-LICENSE-IDENTIFIER: MIT

pragma solidity 0.8.24;

interface IFlashSwapReceiver {
    function flashSwapCall(address sender, address token0, address token1, uint256 amount0, uint256 amount1, bytes calldata data) external;
}