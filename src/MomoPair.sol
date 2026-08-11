//SPDX-LICENSE-IDENTIFIER: MIT

pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./MomoFactory.sol";

interface IMomoCallback {
    function momoCall(address sender, uint256 amount0, uint256 amount1, bytes calldata data) external;
}
contract MomoPair is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public token0;
    IERC20 public token1;

    address public immutable FACTORY;
    uint256 public constant MINIMUM_LIQUIDITY = 1000;
    uint256 private constant FEE_DENOMINATOR = 1000;
    uint256 private constant SWAP_FEE = 3; // 0.3%
    uint256 private constant PROTOCOL_FEE_FACTOR = 5; // 1/6 of swap fees
    uint256 public kLast;

    uint112 private reserve0;
    uint112 private reserve1;
    uint32 private blocktimestampLast;

    uint256 public accumulatedPrice0;
    uint256 public accumulatedPrice1;

    address private constant BURN_ADDRESS = 0x000000000000000000000000000000000000dEaD;

    // events
    event Mint(address indexed to, uint256 amount0, uint256 amount1, uint256 liquidity);
    event Burn(address indexed to, uint256 burnedLP, uint256 amount0, uint256 amount1);
    event Swap(
        address indexed sender,
        uint256 amount0In,
        uint256 amount1In,
        uint256 amount0Out,
        uint256 amount1Out,
        address indexed to
    );
    event Sync(uint112 reserve0, uint112 reserve1);

    error MomoPair__InsufficientLiquidityMinted();
    error MomoPair__Forbidden();
    error MomoPair__AlreadyInitialized();
    error MomoPair__Overflow();
    error MomoPair__InsufficientLiquidityTokens();
    error MomoPair__InvariantFail();
    error MomoPair__ZeroSwapAmount();
    error MomoPair__InsufficientLiquidity();

    constructor() ERC20("MomoLP", "MMLP") {
        FACTORY = msg.sender;
    }

    /// @notice Initializes the pair with the two ERC20 tokens.
    /// @dev Can only be called once by the factory after deployment.
    /// @param _token0 Address of the first token.
    /// @param _token1 Address of the second token.
    function initialize(address _token0, address _token1) external {
        if (msg.sender != FACTORY) {
            revert MomoPair__Forbidden();
        }

        if (address(token0) != address(0)) {
            revert MomoPair__AlreadyInitialized();
        }

        token0 = IERC20(_token0);
        token1 = IERC20(_token1);
    }

    /// @notice Mints LP tokens to a liquidity provider.
    ///@dev Mints LP tokens proportional to the liquidity added to the pool.
    /// @param to The address of the liquidity provider to mint the liquidity tokens
    /// @return lpAmount liquidity Amount of LP tokens minted.

    function mint(address to) external nonReentrant returns (uint256 lpAmount) {
        uint256 balance0 = token0.balanceOf(address(this));
        uint256 balance1 = token1.balanceOf(address(this));

        uint256 amount0 = balance0 - reserve0;
        uint256 amount1 = balance1 - reserve1;

        //adding liquidity doesn't accumulate fee but we are checking if fees have accumulated since the last time i accounted
        bool feeOn = _mintFee();
        //lpSupply can change after mintFee is called because the fee can mint liquidity to the feeTo address
        uint256 lpSupply = totalSupply();

        // if this is the first mint
        if (lpSupply == 0) {
            lpAmount = Math.sqrt(amount0 * amount1) - MINIMUM_LIQUIDITY;
            _mint(BURN_ADDRESS, MINIMUM_LIQUIDITY);
        } else {
            lpAmount = Math.min(((amount0 * lpSupply) / reserve0), ((amount1 * lpSupply) / reserve1));
        }
        if (lpAmount == 0) revert MomoPair__InsufficientLiquidityMinted();

        _mint(to, lpAmount);

        _update();

        if (feeOn) {
            kLast = uint256(reserve0) * uint256(reserve1);
        }

        emit Mint(to, amount0, amount1, lpAmount);
    }

    /// @notice Burns LP tokens and returns the underlying assets.
    /// @dev Redeems the proportional share of token0 and token1 held by the pool.
    /// @param to Address receiving the redeemed tokens.
    function burn(address to) external nonReentrant returns (uint256, uint256) {
        // read the lp tokens held by the user
        uint256 lpAmount = balanceOf(address(this));
        if (lpAmount == 0) {
            revert MomoPair__InsufficientLiquidityTokens();
        }
        uint256 balance0 = token0.balanceOf(address(this));
        uint256 balance1 = token1.balanceOf(address(this));
        bool feeOn = _mintFee();
        uint256 totalLiquidityTokens = totalSupply();

        // send the tokens to the liquidators

        uint256 token0Redeem = (lpAmount * balance0) / totalLiquidityTokens;
        uint256 token1Redeem = (lpAmount * balance1) / totalLiquidityTokens;

        if (token0Redeem == 0 || token1Redeem == 0) {
            revert MomoPair__InsufficientLiquidityTokens();
        }

        _burn(address(this), lpAmount);
        token0.safeTransfer(to, token0Redeem);
        token1.safeTransfer(to, token1Redeem);
        _update();

        if (feeOn) {
            kLast = uint256(reserve0) * uint256(reserve1);
        }
        emit Burn(to, lpAmount, token0Redeem, token1Redeem);
        return (token0Redeem, token1Redeem);
    }

    /// @notice Swaps one token for the other.
    /// @dev Transfers the requested output tokens and verifies the constant product invariant.
    /// @param amount0Out Amount of token0 to send.
    /// @param amount1Out Amount of token1 to send.
    /// @param to Recipient of the output tokens.
    /// Invariant check: (balance0 * balance1) >= (reserve0 * reserve1)
    function swap(uint256 amount0Out, uint256 amount1Out, bytes calldata data, address to) external nonReentrant {
        // ---------- Checks ----------
        if (amount0Out == 0 && amount1Out == 0) {
            revert MomoPair__ZeroSwapAmount();
        }
        if (amount0Out >= reserve0 || amount1Out >= reserve1) {
            revert MomoPair__InsufficientLiquidity();
        }
        // send output
        if (amount0Out > 0) {
            token0.safeTransfer(to, amount0Out);
        }

        if (amount1Out > 0) {
            token1.safeTransfer(to, amount1Out);
        }

        if(data.length > 0) {
            IMomoCallback(to).momoCall(msg.sender, amount0Out, amount1Out, data);
        }

        uint256 balance0 = token0.balanceOf(address(this));
        uint256 balance1 = token1.balanceOf(address(this));

        uint amount0In = balance0 > reserve0 - amount0Out ? balance0 - (reserve0 - amount0Out) : 0;
        uint amount1In = balance1 > reserve1 - amount1Out ? balance1 - (reserve1 - amount1Out) : 0;

        if (amount0In == 0 && amount1In == 0) {
            revert MomoPair__ZeroSwapAmount();
        }
        uint256 balance0Adjusted = balance0 * FEE_DENOMINATOR - SWAP_FEE * amount0In;
        uint256 balance1Adjusted = balance1 * FEE_DENOMINATOR - SWAP_FEE * amount1In;

        

        if (
            balance1Adjusted * balance0Adjusted
                < uint256(reserve0) * uint256(reserve1) * FEE_DENOMINATOR * FEE_DENOMINATOR
        ) {
            revert MomoPair__InvariantFail();
        }

        _update();
        emit Swap(msg.sender, amount0In, amount1In, amount0Out, amount1Out, to);
    }

    /// @notice Updates the stored token reserves.
    /// @dev Reads the current token balances and stores them as the latest reserves.
    function _update() internal {
        uint256 balance0 = token0.balanceOf(address(this));
        uint256 balance1 = token1.balanceOf(address(this));

        // Uniswap uses UQ112x112 fixed-point encoding.
        // accumulatedPrice0 += (block.timestamp - blocktimestampLast) * (reserve1 / reserve0);
        // accumulatedPrice1 += (block.timestamp - blocktimestampLast) * (reserve0 / reserve1);
        uint32 blockTimeStamp = uint32(block.timestamp);
        uint32 timeElapsed = blockTimeStamp - blocktimestampLast;
        if (balance0 > type(uint112).max || balance1 > type(uint112).max) {
            revert MomoPair__Overflow();
        }

        if (timeElapsed > 0 && reserve0 != 0 && reserve1 != 0) {
            accumulatedPrice0 += ((uint256(reserve1) << 112) / uint256(reserve0)) * timeElapsed;

            accumulatedPrice1 += ((uint256(reserve0) << 112) / uint256(reserve1)) * timeElapsed;
        }

        reserve0 = uint112(balance0);
        reserve1 = uint112(balance1);
        blocktimestampLast = blockTimeStamp;

        emit Sync(reserve0, reserve1);
    }

    function _mintFee() internal returns (bool feeOn) {
        address feeTo = MomoFactory(FACTORY).feeTo();
        feeOn = feeTo != address(0);

        uint256 _kLast = kLast;

        if (feeOn) {
            if (_kLast != 0) {
                uint256 rootK = Math.sqrt(uint256(reserve0) * uint256(reserve1));
                uint256 rootKLast = Math.sqrt(_kLast);

                if (rootK > rootKLast) {
                    uint256 numerator = totalSupply() * (rootK - rootKLast);
                    uint256 denominator = rootK * PROTOCOL_FEE_FACTOR + rootKLast;

                    uint256 liquidity = numerator / denominator;

                    if (liquidity > 0) {
                        _mint(feeTo, liquidity);
                    }
                }
            }
        } else if (_kLast != 0) {
            // feeOn is false and kLast is not zero, reset kLast to zero becuase the fee is off
            kLast = 0;
        }

        return feeOn;
    }

    /// @notice Updates the stored reserves to match the current token balances.
    /// @dev Useful if tokens were transferred directly into the pair.
    function sync() external {
        _update();
    }

    /// @notice Transfers excess tokens to the recipient.
    /// @dev Match balances to reserves
    /// @param to Address receiving the excess tokens.
    function skim(address to) external {
        uint256 balance0 = token0.balanceOf(address(this));
        uint256 balance1 = token1.balanceOf(address(this));

        if (balance0 > reserve0) {
            token0.safeTransfer(to, balance0 - reserve0);
        }
        if (balance1 > reserve1) {
            token1.safeTransfer(to, balance1 - reserve1);
        }
    }

    function getReserves() external view returns (uint112, uint112, uint32) {
        return (reserve0, reserve1, blocktimestampLast);
    }
}

