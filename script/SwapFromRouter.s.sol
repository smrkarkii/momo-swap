// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MomoFactory} from "../src/MomoFactory.sol";
import {MomoPair} from "../src/MomoPair.sol";
import {MomoRouter} from "../src/MomoRouter.sol";
import {MockERC20} from "../test/unit-tests/mockerc20/MockErc20.sol";

/// @notice Execute an exact-input token swap through MomoRouter.
/// @dev The broadcaster must own the input tokens and have Sepolia ETH for gas.
contract SwapFromRouter is Script {
    uint256 internal constant DEFAULT_SWAP_AMOUNT_IN = 100 ether;
    uint256 internal constant DEFAULT_SLIPPAGE_BPS = 50;

    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address sender = vm.addr(deployerKey);

        MomoFactory factory = MomoFactory(vm.envAddress("FACTORY_ADDRESS"));
        MomoRouter router = MomoRouter(payable(vm.envAddress("ROUTER_ADDRESS")));
        address inputToken = vm.envAddress("SWAP_INPUT_TOKEN");
        address outputToken = vm.envAddress("SWAP_OUTPUT_TOKEN");
        uint256 amountIn = vm.envOr("SWAP_AMOUNT_IN", DEFAULT_SWAP_AMOUNT_IN);
        uint256 slippageBps = vm.envOr("SWAP_SLIPPAGE_BPS", DEFAULT_SLIPPAGE_BPS);

        require(inputToken != outputToken, "Swap tokens must differ");
        require(slippageBps < 10_000, "Invalid slippage");

        address pair = factory.getPair(inputToken, outputToken);
        require(pair != address(0), "Pair does not exist");

        uint256 quotedOutput = router.calculateOutput(amountIn, MomoPair(pair), inputToken, outputToken);
        uint256 minimumOutput = quotedOutput * (10_000 - slippageBps) / 10_000;
        uint256 actualOutput = _executeSwap(deployerKey, router, inputToken, outputToken, amountIn, minimumOutput);

        console2.log("Sender:", sender);
        console2.log("Input token:", inputToken);
        console2.log("Output token:", outputToken);
        console2.log("Input amount:", amountIn);
        console2.log("Quoted output:", quotedOutput);
        console2.log("Actual output:", actualOutput);
    }

    function _executeSwap(
        uint256 deployerKey,
        MomoRouter router,
        address inputToken,
        address outputToken,
        uint256 amountIn,
        uint256 minimumOutput
    ) private returns (uint256 actualOutput) {
        vm.startBroadcast(deployerKey);
        MockERC20(inputToken).approve(address(router), type(uint256).max);
        actualOutput = router.swapExactTokensForTokens(
            amountIn, minimumOutput, inputToken, outputToken, vm.addr(deployerKey), block.timestamp + 20 minutes
        );
        vm.stopBroadcast();
    }
}
