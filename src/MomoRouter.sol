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

    error MomoRouter__SlippageCheckFail();
    error MomoRouter__DeadlineCrossed();
    error MomoRouter__NoLiquidityPair();
    error MomoRouter_NoLiquidityOwned();
    error MomoRouter_InsufficientLiquidity();

    //events

    function addLiquidity(
        address token0,
        address token1,
        uint256 amount0,
        uint256 amount1,
        uint256 minAmount0, //minimum
        uint256 minAmount1,
        uint256 deadline
    ) external returns (uint256 amountA, uint256 amountB, uint256 liquidity) {
        address tokenA;
        address tokenB;
        address pairContractAddress;
        (amountA, amountB, tokenA, tokenB, pairContractAddress) =
            _addLiquidity(token0, token1, amount0, amount1, minAmount0, minAmount1, deadline);
        MomoPair pairContract = MomoPair(pairContractAddress);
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
    ) external returns (uint256, uint256) {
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
            revert MomoRouter__SlippageCheckFail();
        }
        return (amount0, amount1);
    }

    function swapExactTokensForTokens(
        uint256 exactInput,
        uint256 amountOutMin,
        address token0,
        address token1,
        address to,
        uint256 deadline
    ) external returns (uint256 amountOut) {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(token0, token1);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);

        amountOut = calculateOutput(exactInput, pairContract, token0, token1);

        if (amountOut < amountOutMin) {
            revert MomoRouter__SlippageCheckFail();
        }

        IERC20(token0).safeTransferFrom(msg.sender, address(pairContract), exactInput);
        if (token0 < token1) {
            pairContract.swap(0, amountOut, to);
        } else {
            pairContract.swap(amountOut, 0, to);
        }
    }

    function swapTokensForExactTokens(
        uint256 exactOutput,
        uint256 amountInMax,
        address token0,
        address token1,
        address to,
        uint256 deadline
    ) external returns (uint256 amountIn) {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(token0, token1);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);

        amountIn = calculateInput(exactOutput, pairContract, token0, token1);

        if (amountIn > amountInMax) {
            revert MomoRouter__SlippageCheckFail();
        }

        IERC20(token0).safeTransferFrom(msg.sender, address(pairContract), amountIn);
        if (token0 < token1) {
            pairContract.swap(0, exactOutput, to);
        } else {
            pairContract.swap(exactOutput, 0, to);
        }
    }

    function quote(uint256 amount, uint112 reserveA, uint112 reserveB) public pure returns (uint256) {
        return amount * uint256(reserveB) / uint256(reserveA);
    }

    function _addLiquidity(
        address token0,
        address token1,
        uint256 amount0,
        uint256 amount1,
        uint256 minAmount0, //minimum
        uint256 minAmount1,
        uint256 deadline
    ) internal returns (uint256 amountA, uint256 amountB, address tokenA, address tokenB, address pairContractAddress) {
        //add slippage protection
        (minAmount0, minAmount1) = token0 < token1 ? (minAmount0, minAmount1) : (minAmount1, minAmount0);

        (amountA, amountB) = token0 < token1 ? (amount0, amount1) : (amount1, amount0);
        (tokenA, tokenB) = token0 < token1 ? (token0, token1) : (token1, token0);
        pairContractAddress = MomoFactory(FACTORY).getPair(tokenA, tokenB);

        if (pairContractAddress == address(0)) {
            pairContractAddress = MomoFactory(FACTORY).createPair(tokenA, tokenB);
        }

        MomoPair pairContract = MomoPair(pairContractAddress);

        //check the ratios of the tokens
        (uint112 reserve0, uint112 reserve1,) = pairContract.getReserves();

        if (reserve0 != 0 && reserve1 != 0) {
            uint256 optimalAmountB = quote(amountA, reserve0, reserve1);

            if (optimalAmountB <= amountB) {
                amountB = optimalAmountB;
            } else {
                uint256 optimalAmountA = quote(amountB, reserve1, reserve0);
                amountA = optimalAmountA;
            }
        }

        if (minAmount0 > amountA || minAmount1 > amountB) {
            revert MomoRouter__SlippageCheckFail();
        }

        if (deadline < block.timestamp) {
            revert MomoRouter__DeadlineCrossed();
        }
        if (token0 > token1) {
            (amountA, amountB) = (amountB, amountA);
            (tokenA, tokenB) = (tokenB, tokenA);
        }
    }

    function calculateOutput(uint256 input, MomoPair pairContract, address inputToken, address outputToken)
        public
        view
        returns (uint256 amountOut)
    {
        (uint112 reserveIn, uint112 reserveOut,) = pairContract.getReserves();

        if (inputToken > outputToken) {
            (reserveIn, reserveOut) = (reserveOut, reserveIn);
        }
        amountOut = (input * 997 * reserveOut) / ((reserveIn * 1000) + (input * 997));
    }

    function calculateInput(uint256 output, MomoPair pairContract, address inputToken, address outputToken)
        public
        view
        returns (uint256 amountIn)
    {
        (uint112 reserveIn, uint112 reserveOut,) = pairContract.getReserves();

        if (inputToken > outputToken) {
            (reserveIn, reserveOut) = (reserveOut, reserveIn);
        }
        uint256 numerator = uint256(reserveIn) * output * 1000;
        uint256 denominator = (uint256(reserveOut) - output) * 997;

        amountIn = numerator / denominator;

        // Round up
        if (numerator % denominator != 0) {
            amountIn += 1;
        }
    }
}
