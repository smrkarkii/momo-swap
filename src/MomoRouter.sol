//SPDX-LICENSE-IDENTIFIER: MIT

pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./MomoFactory.sol";
import "./MomoPair.sol";

contract MomoRouter {
    using SafeERC20 for IERC20;

    address public immutable FACTORY;

    constructor(address _factory) {
        FACTORY = _factory;
    }

    error MomoRouter__MinimumAmountMatchFail();
    error MomoRouter__DeadlineCrossed();
    error MomoRouter__NoLiquidityPair();
    error MomoRouter_NoLiquidityOwned();
    error MomoRouter_InsufficientLiquidity();

    function addLiquidity(
        address token0,
        address token1,
        uint256 amount0,
        uint256 amount1,
        uint256 minAmount0,
        uint256 minAmount1,
        uint256 deadline
    ) external returns (uint256 amountA, uint256 amountB, uint256 liquidity) {
        //add slippage protection
        (uint256 minAmountA, uint256 minAmountB) = token0 < token1 ? (minAmount0, minAmount1) : (minAmount1, minAmount0);
        (amountA, amountB) = token0 < token1 ? (amount0, amount1) : (amount1, amount0);
        (address tokenA, address tokenB) = token0 < token1 ? (token0, token1) : (token1, token0);
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(tokenA, tokenB);
        if (pairContractAddress == address(0)) {
            // create the pair if not exists
            pairContractAddress = factory.createPair(tokenA, tokenB);
        }

        MomoPair pairContract = MomoPair(pairContractAddress);

        //check the ratios of the tokens
        (uint112 reserve0, uint112 reserve1,) = pairContract.getReserves();

        if (reserve0 != 0 && reserve1 != 0) {
            uint256 optimalAmountB = (amountA * uint256(reserve1)) / uint256(reserve0);

            if (optimalAmountB <= amountB) {
                amountB = optimalAmountB;
            } else {
                uint256 optimalAmountA = amountB * uint256(reserve0) / uint256(reserve1);

                amountA = optimalAmountA;
            }
        }

        if (minAmountA > amountA || minAmountB > amountB) {
            revert MomoRouter__MinimumAmountMatchFail();
        }

        if (deadline < block.timestamp) {
            revert MomoRouter__DeadlineCrossed();
        }
        IERC20(tokenA).safeTransferFrom(msg.sender, address(pairContract), amountA);
        IERC20(tokenB).safeTransferFrom(msg.sender, address(pairContract), amountB);

        liquidity = pairContract.mint(msg.sender);
    }

    function removeLiquidity(
        address token0,
        address token1,
        uint256 liquidity,
        uint256 amountAMin,
        uint256 amountBMin,
        uint256 deadline
    ) external {
        if (deadline < block.timestamp) {
            revert MomoRouter__DeadlineCrossed();
        }

        if (token0 > token1) {
            (token0, token1) = (token1, token0);
            (amountAMin, amountBMin) = (amountBMin, amountAMin);
        }

        MomoPair pair = MomoPair(MomoFactory(FACTORY).getPair(token0, token1));

        if (address(pair) == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }

        if (pair.balanceOf(msg.sender) < liquidity) {
            revert MomoRouter_InsufficientLiquidity();
        }

        pair.transferFrom(msg.sender, address(pair), liquidity);

        (uint256 amount0, uint256 amount1) = pair.burn(msg.sender);

        if (amount0 < amountAMin || amount1 < amountBMin) {
            revert MomoRouter__MinimumAmountMatchFail();
        }
    }
}
