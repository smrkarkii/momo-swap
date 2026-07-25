// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./MomoPair.sol";

contract MomoFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;

    address public feeTo;
    address public feeToSetter;

    //events
    event PairCreated(address indexed token0, address indexed token1, address pair);
    event FeeToUpdated(address indexed newFeeTo);

    event FeeToSetterUpdated(address indexed newFeeToSetter);

    // errors
    error MomoFactory__IdenticalTokens();
    error MomoFactory__ZeroAddress();
    error MomoFactory__PairAlreadyExists();
    error MomoFactory__NotFeeToSetter();
    error MomoFactory__PairCreationFailed();

    constructor(address _feeToSetter) {
        feeToSetter = _feeToSetter;
    }

    function createPair(address token0, address token1) external returns (address pair) {
        if (token0 == token1) {
            revert MomoFactory__IdenticalTokens();
        }

        if (token0 == address(0) || token1 == address(0)) {
            revert MomoFactory__ZeroAddress();
        }

        (address tokenA, address tokenB) = token0 < token1 ? (token0, token1) : (token1, token0);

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

    function allPairsLength() external view returns (uint256) {
        return allPairs.length;
    }

    function setFeeSetter(address _feeToSetter) external {
        if (msg.sender != feeToSetter) {
            revert MomoFactory__NotFeeToSetter();
        }
        feeToSetter = _feeToSetter;

        emit FeeToSetterUpdated(_feeToSetter);
    }

    function setFeeTo(address _feeTo) external {
        if (msg.sender != feeToSetter) {
            revert MomoFactory__NotFeeToSetter();
        }
        feeTo = _feeTo;

        emit FeeToUpdated(_feeTo);
    }
}
