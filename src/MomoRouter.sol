//SPDX-LICENSE-IDENTIFIER: MIT

pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./MomoFactory.sol";
import "./MomoPair.sol";

interface IWETH {
    function deposit() external payable;
    function withdraw(uint256 amount) external;
}

contract MomoRouter {
    using SafeERC20 for IERC20;
    address public immutable FACTORY;
    address public immutable WETH;

    uint256 private constant FEE_DENOMINATOR = 1000;
    uint256 private constant SWAP_FEE = 3; // 0.3%
    uint256 private constant PROTOCOL_FEE_FACTOR = 5; // 1/6 of swap fees

    constructor(address _factory, address _weth) {
        FACTORY = _factory;
        WETH = _weth;
    }

    error MomoRouter__SlippageCheckFail();
    error MomoRouter__DeadlineCrossed();
    error MomoRouter__NoLiquidityPair();
    error MomoRouter_NoLiquidityOwned();
    error MomoRouter_InsufficientLiquidity();
    error MomoRouter__InvalidETHSender();
    error MomoRouter__ETHTransferFailed();
    error MomoRouter__InsufficientETH();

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

    /// @notice Adds liquidity for an ERC-20/WETH pool using native ETH.
    /// @dev ETH is wrapped only inside the router; users never need to hold or approve WETH.
    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity) {
        if (deadline < block.timestamp) revert MomoRouter__DeadlineCrossed();

        (amountToken, amountETH) = _calculateLiquidityETH(
            token, amountTokenDesired, amountTokenMin, amountETHMin, msg.value
        );
        address pairAddress = MomoFactory(FACTORY).getPair(token, WETH);

        IERC20(token).safeTransferFrom(msg.sender, pairAddress, amountToken);
        IWETH(WETH).deposit{value: amountETH}();
        IERC20(WETH).safeTransfer(pairAddress, amountETH);
        liquidity = MomoPair(pairAddress).mint(to);

        if (msg.value > amountETH) {
            (bool success,) = payable(msg.sender).call{value: msg.value - amountETH}("");
            if (!success) revert MomoRouter__ETHTransferFailed();
        }
    }

    function _calculateLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        uint256 amountETHDesired
    ) private returns (uint256 amountToken, uint256 amountETH) {
        MomoFactory factory = MomoFactory(FACTORY);
        address pairAddress = factory.getPair(token, WETH);
        if (pairAddress == address(0)) {
            pairAddress = factory.createPair(token, WETH);
        }

        (uint112 reserve0, uint112 reserve1,) = MomoPair(pairAddress).getReserves();
        uint112 reserveToken = token < WETH ? reserve0 : reserve1;
        uint112 reserveETH = token < WETH ? reserve1 : reserve0;

        if (reserveToken == 0 || reserveETH == 0) {
            amountToken = amountTokenDesired;
            amountETH = amountETHDesired;
        } else {
            uint256 optimalETH = quote(amountTokenDesired, reserveToken, reserveETH);
            if (optimalETH <= amountETHDesired) {
                amountToken = amountTokenDesired;
                amountETH = optimalETH;
            } else {
                amountToken = quote(amountETHDesired, reserveETH, reserveToken);
                amountETH = amountETHDesired;
            }
        }

        if (amountToken < amountTokenMin || amountETH < amountETHMin) {
            revert MomoRouter__SlippageCheckFail();
        }
    }

    /// @notice Removes ERC-20/WETH liquidity and returns native ETH to the recipient.
    function removeLiquidityETH(
        address token,
        uint256 liquidity,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external returns (uint256 amountToken, uint256 amountETH) {
        if (deadline < block.timestamp) revert MomoRouter__DeadlineCrossed();

        MomoPair pair = MomoPair(MomoFactory(FACTORY).getPair(token, WETH));
        if (address(pair) == address(0)) revert MomoRouter__NoLiquidityPair();
        if (pair.balanceOf(msg.sender) < liquidity) revert MomoRouter_InsufficientLiquidity();

        pair.transferFrom(msg.sender, address(pair), liquidity);
        (uint256 amount0, uint256 amount1) = pair.burn(address(this));
        if (token < WETH) {
            amountToken = amount0;
            amountETH = amount1;
        } else {
            amountToken = amount1;
            amountETH = amount0;
        }
        if (amountToken < amountTokenMin || amountETH < amountETHMin) {
            revert MomoRouter__SlippageCheckFail();
        }

        IERC20(token).safeTransfer(to, amountToken);
        IWETH(WETH).withdraw(amountETH);
        (bool success,) = payable(to).call{value: amountETH}("");
        if (!success) revert MomoRouter__ETHTransferFailed();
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
            pairContract.swap(0, amountOut, "", to);
        } else {
            pairContract.swap(amountOut, 0, "", to);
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
            pairContract.swap(0, exactOutput, "", to);
        } else {
            pairContract.swap(exactOutput, 0, "", to);
        }
    }

    function swapExactEthForTokens(uint256 amountOutMin, address tokenOut, address to, uint256 deadline)
        external
        payable
        returns (uint256 amountOut)
    {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(WETH, tokenOut);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);
        amountOut = calculateOutput(msg.value, pairContract, WETH, tokenOut);

        if (amountOut < amountOutMin) {
            revert MomoRouter__SlippageCheckFail();
        }
        IWETH(WETH).deposit{value: msg.value}();
        IERC20(WETH).safeTransfer(address(pairContract), msg.value);

        if (WETH < tokenOut) {
            pairContract.swap(0, amountOut, "", to);
        } else {
            pairContract.swap(amountOut, 0, "", to);
        }
    }

    function swapEthForExactTokens(uint256 exactOutput, address tokenOut, address to, uint256 deadline)
        external
        payable
        returns (uint256 amountIn)
    {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(WETH, tokenOut);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);
        amountIn = calculateInput(exactOutput, pairContract, WETH, tokenOut);

        if (amountIn > msg.value) {
            revert MomoRouter__InsufficientETH();
        }

        IWETH(WETH).deposit{value: amountIn}();
        IERC20(WETH).safeTransfer(address(pairContract), amountIn);

        if (WETH < tokenOut) {
            pairContract.swap(0, exactOutput, "", to);
        } else {
            pairContract.swap(exactOutput, 0, "", to);
        }

        //refund excess ETH
        if (msg.value > amountIn) {
            (bool success,) = payable(msg.sender).call{value: msg.value - amountIn}("");
            if (!success) {
                revert MomoRouter__ETHTransferFailed();
            }
        }
    }

    function swapExactTokensForEth(
        uint256 exactInput,
        uint256 amountOutMin,
        address tokenIn,
        address to,
        uint256 deadline
    ) external returns (uint256 amountOut) {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(tokenIn, WETH);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);

        amountOut = calculateOutput(exactInput, pairContract, tokenIn, WETH);

        if (amountOut < amountOutMin) {
            revert MomoRouter__SlippageCheckFail();
        }

        IERC20(tokenIn).safeTransferFrom(msg.sender, address(pairContract), exactInput);
        if (tokenIn < WETH) {
            pairContract.swap(0, amountOut, "", address(this));
        } else {
            pairContract.swap(amountOut, 0, "", address(this));
        }

        IWETH(WETH).withdraw(amountOut);
        (bool success,) = payable(to).call{value: amountOut}("");

        if (!success) {
            revert MomoRouter__ETHTransferFailed();
        }
    }

    function swapTokensForExactEth(
        uint256 exactOutput,
        uint256 amountInMax,
        address tokenIn,
        address to,
        uint256 deadline
    ) external returns (uint256 amountIn) {
        if (block.timestamp > deadline) {
            revert MomoRouter__DeadlineCrossed();
        }
        MomoFactory factory = MomoFactory(FACTORY);
        address pairContractAddress = factory.getPair(tokenIn, WETH);

        if (pairContractAddress == address(0)) {
            revert MomoRouter__NoLiquidityPair();
        }
        MomoPair pairContract = MomoPair(pairContractAddress);

        amountIn = calculateInput(exactOutput, pairContract, tokenIn, WETH);

        if (amountIn > amountInMax) {
            revert MomoRouter__SlippageCheckFail();
        }

        IERC20(tokenIn).safeTransferFrom(msg.sender, address(pairContract), amountIn);
        if (tokenIn < WETH) {
            pairContract.swap(0, exactOutput, "", address(this));
        } else {
            pairContract.swap(exactOutput, 0, "", address(this));
        }
        IWETH(WETH).withdraw(exactOutput);
        (bool success,) = payable(to).call{value: exactOutput}("");

        if (!success) {
            revert MomoRouter__ETHTransferFailed();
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
        amountOut = (input * (FEE_DENOMINATOR - SWAP_FEE) * reserveOut)
            / ((reserveIn * FEE_DENOMINATOR) + (input * (FEE_DENOMINATOR - SWAP_FEE)));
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
        uint256 numerator = uint256(reserveIn) * output * FEE_DENOMINATOR;
        uint256 denominator = (uint256(reserveOut) - output) * (FEE_DENOMINATOR - SWAP_FEE);

        amountIn = numerator / denominator;

        // Round up
        if (numerator % denominator != 0) {
            amountIn += 1;
        }
    }

    receive() external payable {
        if (msg.sender != WETH) {
            revert MomoRouter__InvalidETHSender();
        }
    }
}
