// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MomoRouter} from "../../src/MomoRouter.sol";
import {MomoFactory} from "../../src/MomoFactory.sol";
import {MomoPair} from "../../src/MomoPair.sol";
import {MockERC20} from "./mockerc20/MockErc20.sol";
import {MockWETH} from "../../script/mocks/MockWETH.sol";

contract MomoRouterEthLiquidityTest is Test {
    MomoRouter private router;
    MomoFactory private factory;
    MockERC20 private token;
    MockWETH private weth;
    address private user = address(0xA11CE);

    function setUp() external {
        factory = new MomoFactory(address(this));
        weth = new MockWETH();
        token = new MockERC20("Test Token", "TEST");
        router = new MomoRouter(address(factory), address(weth));
        token.mint(user, 1_000 ether);
        vm.deal(user, 10 ether);
    }

    function testAddLiquidityETHWrapsOnlyInsideRouter() external {
        vm.startPrank(user);
        token.approve(address(router), 1_000 ether);
        router.addLiquidityETH{value: 2 ether}(
            address(token), 1_000 ether, 1_000 ether, 2 ether, user, block.timestamp + 1
        );
        vm.stopPrank();

        MomoPair pair = MomoPair(factory.getPair(address(token), address(weth)));
        assertEq(token.balanceOf(address(pair)), 1_000 ether);
        assertEq(weth.balanceOf(address(pair)), 2 ether);
        assertEq(weth.balanceOf(user), 0, "user should not receive WETH");
        assertGt(pair.balanceOf(user), 0, "user should receive LP tokens");
    }

    function testRemoveLiquidityETHReturnsNativeEth() external {
        vm.startPrank(user);
        token.approve(address(router), 1_000 ether);
        router.addLiquidityETH{value: 2 ether}(
            address(token), 1_000 ether, 1_000 ether, 2 ether, user, block.timestamp + 1
        );
        MomoPair pair = MomoPair(factory.getPair(address(token), address(weth)));
        uint256 liquidity = pair.balanceOf(user);
        pair.approve(address(router), liquidity);
        uint256 ethBefore = user.balance;
        router.removeLiquidityETH(address(token), liquidity, 0, 0, user, block.timestamp + 1);
        vm.stopPrank();

        assertGt(user.balance, ethBefore, "user should receive native ETH");
        assertEq(weth.balanceOf(user), 0, "user should not receive WETH");
        assertEq(pair.balanceOf(user), 0, "LP tokens should be burned");
    }
}
