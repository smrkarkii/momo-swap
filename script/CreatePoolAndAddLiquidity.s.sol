// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MomoFactory} from "../src/MomoFactory.sol";
import {MomoRouter} from "../src/MomoRouter.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";

/// @notice Create a mUSDC/mUSDT pair, mint test balances, and add initial liquidity.
/// @dev Copy the addresses printed by DeployContracts into .env before running.
contract CreatePoolAndAddLiquidity is Script {
    uint256 internal constant DEFAULT_LIQUIDITY_TOKEN0 = 100_000 ether;
    uint256 internal constant DEFAULT_LIQUIDITY_TOKEN1 = 200_000 ether;
    uint256 internal constant DEFAULT_TEST_USER_BALANCE = 10_000 ether;

    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        address testUser = vm.envOr("TEST_USER", deployer);

        MomoFactory factory = MomoFactory(vm.envAddress("FACTORY_ADDRESS"));
        MomoRouter router = MomoRouter(payable(vm.envAddress("ROUTER_ADDRESS")));
        MockERC20 token0 = MockERC20(vm.envAddress("TOKEN0_ADDRESS"));
        MockERC20 token1 = MockERC20(vm.envAddress("TOKEN1_ADDRESS"));

        uint256 liquidityToken0 = vm.envOr(
            "LIQUIDITY_TOKEN0",
            DEFAULT_LIQUIDITY_TOKEN0
        );
        uint256 liquidityToken1 = vm.envOr(
            "LIQUIDITY_TOKEN1",
            DEFAULT_LIQUIDITY_TOKEN1
        );
        uint256 testUserBalance = vm.envOr(
            "TEST_USER_BALANCE",
            DEFAULT_TEST_USER_BALANCE
        );

        vm.startBroadcast(deployerKey);

        token0.mint(deployer, liquidityToken0 + testUserBalance);
        token1.mint(deployer, liquidityToken1 + testUserBalance);
        if (testUser != deployer) {
            token0.mint(testUser, testUserBalance);
            token1.mint(testUser, testUserBalance);
        }

        address pair = factory.getPair(address(token0), address(token1));
        if (pair == address(0)) {
            pair = factory.createPair(address(token0), address(token1));
        }

        token0.approve(address(router), type(uint256).max);
        token1.approve(address(router), type(uint256).max);
        router.addLiquidity(
            address(token0),
            address(token1),
            liquidityToken0,
            liquidityToken1,
            0,
            0,
            block.timestamp + 1 hours
        );

        vm.stopBroadcast();

        console2.log("Pair:", pair);
        console2.log("Liquidity provider:", deployer);
        console2.log("Test user:", testUser);
        console2.log("Liquidity mUSDC:", liquidityToken0);
        console2.log("Liquidity mUSDT:", liquidityToken1);
    }
}
