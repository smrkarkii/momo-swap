// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MomoFactory} from "../src/MomoFactory.sol";
import {MomoRouter} from "../src/MomoRouter.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";
import {MockWETH} from "./mocks/MockWETH.sol";

/// @notice Deploy the contracts required for a token-to-token MomoSwap test.
/// @dev Reads PRIVATE_KEY from the repository .env file.
contract DeployContracts is Script {
    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);

        vm.startBroadcast(deployerKey);

        MockWETH weth = new MockWETH();
        MockERC20 token0 = new MockERC20("Momo USDC", "mUSDC");
        MockERC20 token1 = new MockERC20("Momo USDT", "mUSDT");
        MomoFactory factory = new MomoFactory(deployer);
        MomoRouter router = new MomoRouter(address(factory), address(weth));
        address pair = factory.createPair(address(token0), address(token1));

        vm.stopBroadcast();

        console2.log("Chain ID:", block.chainid);
        console2.log("Deployer:", deployer);
        console2.log("WETH:", address(weth));
        console2.log("Token0 (mUSDC):", address(token0));
        console2.log("Token1 (mUSDT):", address(token1));
        console2.log("Factory:", address(factory));
        console2.log("Router:", address(router));
        console2.log("Pair:", pair);
    }
}
