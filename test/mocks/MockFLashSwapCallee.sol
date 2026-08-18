//SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MomoPair} from "../../src/MomoPair.sol";

interface IMomoCallback {
    function momoCall(address sender, uint256 amount0, uint256 amount1, bytes calldata data) external;
}

contract FlashSwapCallee is IMomoCallback {
    using SafeERC20 for IERC20;
    MomoPair public pair;
    IERC20 public token0;
    IERC20 public token1;

    constructor(address _pair, address _token0, address _token1) {
        pair = MomoPair(_pair);
        token0 = IERC20(_token0);
        token1 = IERC20(_token1);
    }

    function momoCall(address, uint256 amount0, uint256 amount1, bytes calldata) external {
       if (amount0 > 0) {
        token0.safeTransfer(
            address(pair),
            token0.balanceOf(address(this))
        );
    }

    if (amount1 > 0) {
        token1.safeTransfer(
            address(pair),
            token1.balanceOf(address(this))
        );
    }
    }
}
