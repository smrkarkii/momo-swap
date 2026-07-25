// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./MomoPair.sol";

/// @title MomoFactory
/// @notice Factory contract responsible for deploying and registering MomoSwap liquidity pairs.
/// @dev Each unique token pair can have only one Pair contract. Pairs are deployed
///      deterministically using CREATE2, allowing their addresses to be predicted
///      off-chain before deployment. The factory also stores protocol fee
///      configuration (`feeTo` and `feeToSetter`).

contract MomoFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;

    address public feeTo;
    address public feeToSetter;

    //events
    event PairCreated(
        address indexed token0,
        address indexed token1,
        address pair
    );
    event FeeToUpdated(address indexed newFeeTo);
    event FeeToSetterUpdated(address indexed newFeeToSetter);

    // errors
    error MomoFactory__IdenticalTokens();
    error MomoFactory__ZeroAddress();
    error MomoFactory__PairAlreadyExists();
    error MomoFactory__NotFeeToSetter();
    error MomoFactory__PairCreationFailed();

    /// @notice Initializes the factory contract.
    /// @param _feeToSetter Address authorized to configure the protocol fee recipient.
    constructor(address _feeToSetter) {
        feeToSetter = _feeToSetter;
    }
    /// @notice Creates a new liquidity pair for two ERC20 tokens.
    /// @dev Deploys the pair contract using CREATE2, ensuring a deterministic address.
    ///      The token addresses are sorted to guarantee that only one pair can exist
    ///      for a given token combination.
    /// @param token0 Address of the first token.
    /// @param token1 Address of the second token.
    /// @return pair Address of the newly created pair contract.
    function createPair(
        address token0,
        address token1
    ) external returns (address pair) {
        if (token0 == token1) {
            revert MomoFactory__IdenticalTokens();
        }

        if (token0 == address(0) || token1 == address(0)) {
            revert MomoFactory__ZeroAddress();
        }

        (address tokenA, address tokenB) = token0 < token1
            ? (token0, token1)
            : (token1, token0);

        if (getPair[tokenA][tokenB] != address(0)) {
            revert MomoFactory__PairAlreadyExists();
        }

        bytes memory bytecode = type(MomoPair).creationCode;
        //Deterministic salt
        bytes32 salt = keccak256(abi.encodePacked(tokenA, tokenB));
        address pair;
        assembly {
            pair := create2(0, add(bytecode, 32), mload(bytecode), salt)
        }

        if (pair == address(0)) {
            revert MomoFactory__PairCreationFailed();
        }
        MomoPair(pair).initialize(tokenA, tokenB);

        allPairs.push(pair);
        getPair[tokenA][tokenB] = pair;
        getPair[tokenB][tokenA] = pair;
        emit PairCreated(tokenA, tokenB, pair);
    }

    /// @notice Returns the total number of liquidity pairs created.
    /// @return Number of deployed pair contracts.

    function allPairsLength() external view returns (uint256) {
        return allPairs.length;
    }

    /// @notice Updates the address authorized to manage protocol fee settings.
    /// @dev Can only be called by the current feeToSetter.
    /// @param _feeToSetter Address of the new fee administrator.
    function setFeeSetter(address _feeToSetter) external {
        if (msg.sender != feeToSetter) {
            revert MomoFactory__NotFeeToSetter();
        }
        feeToSetter = _feeToSetter;

        emit FeeToSetterUpdated(_feeToSetter);
    }

    /// @notice Sets the protocol fee recipient.
    /// @dev Protocol fees are disabled when the fee recipient is the zero address.
    ///      Can only be called by the feeToSetter.
    /// @param _feeTo Address that will receive protocol fees.
    function setFeeTo(address _feeTo) external {
        if (msg.sender != feeToSetter) {
            revert MomoFactory__NotFeeToSetter();
        }
        feeTo = _feeTo;

        emit FeeToUpdated(_feeTo);
    }
}
