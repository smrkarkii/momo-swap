// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MomoFactory} from "../src/MomoFactory.sol";
import {MomoPair} from "../src/MomoPair.sol";
import {MomoRouter} from "../src/MomoRouter.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";
import {MockWETH} from "./mocks/MockWETH.sol";

/// @notice Deploy MomoSwap, seed a mUSDC/mUSDT pool, and execute one seed swap.
/// @dev Works against Anvil or a public testnet. PRIVATE_KEY is read from .env.
contract Deploy is Script {
    // Anvil account #1 — import this key in MetaMask for manual UI testing.
    address internal constant TEST_USER = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;

    uint256 internal constant LIQUIDITY_TOKEN0 = 100_000 ether;
    uint256 internal constant LIQUIDITY_TOKEN1 = 200_000 ether;
    uint256 internal constant TEST_USER_BALANCE = 10_000 ether;
    uint256 internal constant SEED_SWAP_INPUT = 100 ether;

    function run() external {
        uint256 deployerKey =
            vm.envOr("PRIVATE_KEY", uint256(0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80));
        address deployer = vm.addr(deployerKey);
        address testUser = block.chainid == 31337 ? TEST_USER : vm.envOr("TEST_USER", deployer);

        vm.startBroadcast(deployerKey);

        MockWETH weth = new MockWETH();
        MockERC20 token0 = new MockERC20("Momo USDC", "mUSDC");
        MockERC20 token1 = new MockERC20("Momo USDT", "mUSDT");
        MomoFactory factory = new MomoFactory(deployer);
        MomoRouter router = new MomoRouter(address(factory), address(weth));

        token0.mint(deployer, 1_000_000 ether);
        token1.mint(deployer, 1_000_000 ether);
        token0.mint(testUser, TEST_USER_BALANCE);
        token1.mint(testUser, TEST_USER_BALANCE);

        address pair = factory.createPair(address(token0), address(token1));

        token0.approve(address(router), type(uint256).max);
        token1.approve(address(router), type(uint256).max);

        router.addLiquidity(
            address(token0), address(token1), LIQUIDITY_TOKEN0, LIQUIDITY_TOKEN1, 0, 0, block.timestamp + 1 hours
        );

        uint256 seedSwapOutput =
            router.calculateOutput(SEED_SWAP_INPUT, MomoPair(pair), address(token0), address(token1));
        router.swapExactTokensForTokens(
            SEED_SWAP_INPUT,
            seedSwapOutput * 99 / 100,
            address(token0),
            address(token1),
            deployer,
            block.timestamp + 1 hours
        );

        vm.stopBroadcast();

        string memory deploymentJson = string.concat(
            "{\n",
            '  "chainId": ',
            vm.toString(block.chainid),
            ",\n",
            '  "factory": "',
            vm.toString(address(factory)),
            '",\n',
            '  "router": "',
            vm.toString(address(router)),
            '",\n',
            '  "pair": "',
            vm.toString(pair),
            '",\n'
        );
        deploymentJson = string.concat(
            deploymentJson,
            '  "weth": "',
            vm.toString(address(weth)),
            '",\n',
            '  "tokens": [\n',
            '    {"name": "Momo USDC", "address": "',
            vm.toString(address(token0)),
            '", "symbol": "mUSDC", "decimals": 18},\n',
            '    {"name": "Momo USDT", "address": "',
            vm.toString(address(token1)),
            '", "symbol": "mUSDT", "decimals": 18}\n',
            "  ],\n"
        );
        deploymentJson = string.concat(
            deploymentJson,
            '  "testUser": "',
            vm.toString(testUser),
            '",\n',
            '  "deployer": "',
            vm.toString(deployer),
            "\"\n",
            "}\n"
        );

        vm.writeFile(string.concat("deployments/", vm.toString(block.chainid), ".json"), deploymentJson);

        console2.log("=== MomoSwap deployment ===");
        console2.log("Chain ID:", block.chainid);
        console2.log("Factory:", address(factory));
        console2.log("Router:", address(router));
        console2.log("Pair:", pair);
        console2.log("WETH:", address(weth));
        console2.log("Token0 (mUSDC):", address(token0));
        console2.log("Token1 (mUSDT):", address(token1));
        console2.log("Test user:", testUser);
        console2.log("Seed swap input (mUSDC):", SEED_SWAP_INPUT);
        console2.log("Seed swap output (mUSDT):", seedSwapOutput);
        console2.log("Wrote deployments/%s.json", block.chainid);
    }
}
