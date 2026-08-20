// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// forge script script/DeployRouter.s.sol:DeployRouter  --rpc-url "$SEPOLIA_RPC_URL" --chain-id 11155111 --broadcast -vv

import {Script, console2} from "forge-std/Script.sol";
import {MomoRouter} from "../src/MomoRouter.sol";

/// @notice Deploys a Router upgrade against the Factory and WETH used by an existing Router.
contract DeployRouter is Script {
    function run() external returns (MomoRouter router) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        MomoRouter previousRouter = MomoRouter(payable(0x6b211C888cc7e7a39aD38E96368e9163BecAEa14));
        address factory = previousRouter.FACTORY();
        address weth = previousRouter.WETH();

        vm.startBroadcast(deployerKey);
        router = new MomoRouter(factory, weth);
        vm.stopBroadcast();

        console2.log("Factory:", factory);
        console2.log("WETH:", weth);
        console2.log("New Router:", address(router));
    }
}
