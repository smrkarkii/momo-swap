// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";

/// @notice Deploys the additional frontend test tokens without deploying or
///         calling any MomoSwap AMM contract and without creating any pair.
contract DeployExtraTokens is Script {
    uint256 internal constant DEPLOYER_SUPPLY = 1_000_000 ether;
    uint256 internal constant TEST_USER_AMOUNT = 10_000 ether;

    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);
        address testUser = vm.envOr("TEST_USER", deployer);

        vm.startBroadcast(deployerKey);
        MockERC20 dai = new MockERC20("Momo DAI", "mDAI");
        MockERC20 karki = new MockERC20("Momo Karki", "mKARKI");
        MockERC20 gov = new MockERC20("Momo Gov", "mGOV");

        _mintForTesting(dai, deployer, testUser);
        _mintForTesting(karki, deployer, testUser);
        _mintForTesting(gov, deployer, testUser);
        vm.stopBroadcast();

        console2.log("Momo DAI (mDAI):", address(dai));
        console2.log("Momo Karki (mKARKI):", address(karki));
        console2.log("Momo Gov (mGOV):", address(gov));
        console2.log("No factory pair was created.");
    }

    function _mintForTesting(MockERC20 token, address deployer, address testUser) private {
        token.mint(deployer, DEPLOYER_SUPPLY);
        if (testUser != deployer) token.mint(testUser, TEST_USER_AMOUNT);
    }
}
