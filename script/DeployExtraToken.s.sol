// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";

/// @notice Deploy one standalone test token. This script never creates a pair
///         and never interacts with the factory or router.
contract DeployExtraToken is Script {
    uint256 internal constant DEFAULT_SUPPLY = 1_000_000 ether;
    uint256 internal constant DEFAULT_TEST_USER_AMOUNT = 10_000 ether;

    function run() external returns (MockERC20 token) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        address testUser = vm.envOr("TEST_USER", deployer);
        string memory name = vm.envString("Momo KARKI");
        string memory symbol = vm.envString("EXTRA_TOKEN_SYMBOL");
        uint256 supply = vm.envOr("EXTRA_TOKEN_SUPPLY", DEFAULT_SUPPLY);
        uint256 testUserAmount = vm.envOr("EXTRA_TOKEN_TEST_USER_AMOUNT", DEFAULT_TEST_USER_AMOUNT);

        vm.startBroadcast(deployerKey);
        token = new MockERC20(name, symbol);
        token.mint(deployer, supply);
        if (testUser != deployer && testUserAmount != 0) {
            token.mint(testUser, testUserAmount);
        }
        vm.stopBroadcast();

        console2.log("Extra token:", address(token));
        console2.log("Name:", name);
        console2.log("Symbol:", symbol);
        console2.log("No pair was created.");
    }
}
