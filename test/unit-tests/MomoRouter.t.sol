pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "../../src/MomoRouter.sol";
import "../../src/MomoFactory.sol";
import "../../src/MomoPair.sol";
import "../../test/unit-tests/mockerc20/MockErc20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

contract MomoRouterTest is Test {
    MomoRouter public router;
    MomoFactory public factory;
    MomoPair public pair;

    address user1 = address(0x1);
    address user2 = address(0x2);
    address feeSetter = address(0x3);

    //config tokens0 and token1 for testing
    IERC20 public token0;
    IERC20 public token1;
    IERC20 public token2;
    IERC20 public token3;

    function setUp() external {
        factory = new MomoFactory(feeSetter);

        token0 = ERC20(address(new MockERC20("Token0", "TK0")));
        token1 = ERC20(address(new MockERC20("Token1", "TK1")));
        token2 = ERC20(address(new MockERC20("Token2", "TK2")));
        token3 = ERC20(address(new MockERC20("Token3", "TK3")));

        address pairAdd = factory.createPair(address(token0), address(token1));
        pair = MomoPair(pairAdd);
        router = new MomoRouter(address(factory));
    }

    modifier liquidityAdded() {
        uint256 amount0 = 1000e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 900e18;
        uint256 minAmount1 = 1800e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        // Approve the router to spend tokens
        vm.startPrank(user1);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        vm.stopPrank();
        _;
    }

    function testAddLiquidity() external {
        uint256 amount0 = 1000e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 900e18;
        uint256 minAmount1 = 1800e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        // Approve the router to spend tokens
        vm.startPrank(user1);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        //pool amount before adding liquidity
        uint256 token0BalanceBefore = token0.balanceOf(address(pair));
        uint256 token1BalanceBefore = token1.balanceOf(address(pair));
        //users token balances before adding liquidity
        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        //pool balances check
        uint256 token0BalanceAfter = token0.balanceOf(address(pair));
        uint256 token1BalanceAfter = token1.balanceOf(address(pair));
        assertEq(token0BalanceAfter - token0BalanceBefore, addedAmount0, "Token0 balance mismatch");
        assertEq(token1BalanceAfter - token1BalanceBefore, addedAmount1, "Token1 balance mismatch");

        // slippage check
        require(addedAmount0 >= minAmount0, "Added amount0 is less than minimum");
        require(addedAmount1 >= minAmount1, "Added amount1 is less than minimum");

        uint256 userToken0After = token0.balanceOf(user1);
        uint256 userToken1After = token1.balanceOf(user1);

        //user balance check
        assertEq(userToken0Before - userToken0After, addedAmount0, "User token0 balance mismatch");
        assertEq(userToken1Before - userToken1After, addedAmount1, "User token1 balance mismatch");

        // liquidity check
        assertGt(liquidity, 0, "Liquidity should be greater than zero");
        //the liquidity went to the user1

        assertEq(pair.balanceOf(user1), liquidity, "User1 liquidity mismatch");

        vm.stopPrank();
    }

    //test to add liquidity when there's no pair created yet
    //use token2 and token3 for this test as they have no pair yet
    function testAddLiquidityCreatesPair() external {
        uint256 amount0 = 500e18;
        uint256 amount1 = 1000e18;
        uint256 minAmount0 = 450e18;
        uint256 minAmount1 = 900e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token2)).mint(user2, amount0);
        MockERC20(address(token3)).mint(user2, amount1);

        // Approve the router to spend tokens
        vm.startPrank(user2);
        token2.approve(address(router), amount0);
        token3.approve(address(router), amount1);

        // Ensure no pair exists before adding liquidity
        address pairAddressBefore = factory.getPair(address(token2), address(token3));
        assertEq(pairAddressBefore, address(0), "Pair should not exist before adding liquidity");

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token2), address(token3), amount0, amount1, minAmount0, minAmount1, deadline);

        // Ensure a new pair is created after adding liquidity
        address pairAddressAfter = factory.getPair(address(token2), address(token3));
        assertTrue(pairAddressAfter != address(0), "Pair should be created after adding liquidity");

        // Check that the added amounts are correct
        assertEq(addedAmount0, amount0, "Added amount0 mismatch");
        assertEq(addedAmount1, amount1, "Added amount1 mismatch");

        // Check that liquidity is greater than zero
        assertGt(liquidity, 0, "Liquidity should be greater than zero");
        //first liquidity calculation should be equal to the sqrt of the product of the amounts added
        MomoPair pairs = MomoPair(pairAddressAfter);
        uint256 expectedLiquidity = Math.sqrt(addedAmount0 * addedAmount1) - pairs.MINIMUM_LIQUIDITY();
        assertEq(liquidity, expectedLiquidity, "Liquidity calculation mismatch");

        assertEq(token2.balanceOf(address(pairs)), amount0, "Pairs token0 balance mismatch");

        assertEq(token3.balanceOf(address(pairs)), amount1, "Pairs token1 balance mismatch");

        vm.stopPrank();
    }

    function testAddLiquidityExistingLiquidityCorrectRatio() external liquidityAdded {
        uint256 amount0 = 500e18;
        uint256 amount1 = 1000e18;
        uint256 minAmount0 = 450e18;
        uint256 minAmount1 = 900e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        // Approve the router to spend tokens
        vm.startPrank(user2);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);
        uint256 totalSupplyBefore = pair.totalSupply();

        (uint112 reserve0Before, uint112 reserve1Before,) = pair.getReserves();

        uint256 expectedLiquidity = ((amount0 * totalSupplyBefore) / reserve0Before);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        // Check that the added amounts are correct
        assertEq(addedAmount0, amount0, "Added amount0 mismatch");
        assertEq(addedAmount1, amount1, "Added amount1 mismatch");

        // Check that liquidity is greater than zero
        assertGt(liquidity, 0, "Liquidity should be greater than zero");
        assertEq(liquidity, expectedLiquidity, "Liquidity calculation mismatch");
        (uint112 reserve0After, uint112 reserve1After,) = pair.getReserves();

        assertEq(reserve0After - reserve0Before, amount0, "Reserve0 did not increase correctly");

        assertEq(reserve1After - reserve1Before, amount1, "Reserve1 did not increase correctly");

        vm.stopPrank();
    }

    function testAddLiquidityTooMuchToken1() external liquidityAdded {
        uint256 amount0 = 500e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 450e18;
        uint256 minAmount1 = 900e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        vm.startPrank(user2);

        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();

        uint256 optimalAmount1 = router.quote(amount0, reserve0, reserve1);

        (uint256 addedAmount0, uint256 addedAmount1,) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        assertEq(addedAmount0, amount0, "Token0 amount mismatch");
        assertEq(addedAmount1, optimalAmount1, "Token1 should be optimal");

        vm.stopPrank();
    }

    //test to add liquidity with too much token0, should adjust to optimal amount of token0
    function testAddLiquidityTooMuchToken0() external liquidityAdded {
        uint256 amount0 = 2000e18;
        uint256 amount1 = 500e18;
        uint256 minAmount0 = 200e18;
        uint256 minAmount1 = 450e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        vm.startPrank(user2);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        uint256 optimalAmount0 = router.quote(amount1, reserve1, reserve0);

        (uint256 addedAmount0, uint256 addedAmount1,) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);
        assertEq(addedAmount0, optimalAmount0, "Token0 amount mismatch");
        assertEq(addedAmount1, amount1, "Token1 amount mismatch");
        vm.stopPrank();
    }

    function testSlippageFailure() external liquidityAdded {
        uint256 amount0 = 500e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 600e18; // set minAmount0 higher than what will be added
        uint256 minAmount1 = 900e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        vm.startPrank(user2);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        vm.expectRevert(MomoRouter.MomoRouter__SlippageCheckFail.selector);
        router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        vm.stopPrank();
    }

    function testDeadlineFailure() external liquidityAdded {
        uint256 amount0 = 500e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 450e18;
        uint256 minAmount1 = 900e18;
        uint256 deadline = block.timestamp + 10; // set deadline in the past

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        vm.startPrank(user2);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        vm.expectRevert(MomoRouter.MomoRouter__DeadlineCrossed.selector);
        vm.warp(block.timestamp + 20); // move time forward to cross the deadline
        router.addLiquidity(address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, deadline);

        vm.stopPrank();
    }

    function testAddLiquidityTokenOrderOpposite() external liquidityAdded {
        uint256 amount0 = 1000e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 900e18;
        uint256 minAmount1 = 1800e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);

        // Approve the router to spend tokens
        vm.startPrank(user2);
        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        //returns in the order of user input
        (uint256 addedAmount1, uint256 addedAmount0, uint256 liquidity) =
            router.addLiquidity(address(token1), address(token0), amount1, amount0, minAmount1, minAmount0, deadline);

        // Check that the added amounts are correct
        assertEq(addedAmount0, amount0, "Added amount0 mismatch");
        assertEq(addedAmount1, amount1, "Added amount1 mismatch");

        // Check that liquidity is greater than zero
        assertGt(liquidity, 0, "Liquidity should be greater than zero");

        vm.stopPrank();
    }

    //tests for removeLiquidity function
    function testRemoveAllLiquidity() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        //total supply before removing liquidity
        uint256 totalSupplyBefore = pair.totalSupply();
        router.removeLiquidity(address(token0), address(token1), liquidity, amountAMin, amountBMin, deadline);
        vm.stopPrank();

        // Check that the user's liquidity is now zero
        assertEq(pair.balanceOf(user1), 0, "User1 liquidity should be zero after removal");
        //supply after
        uint256 totalSupplyAfter = pair.totalSupply();
        // Check that the total supply has decreased by the amount of liquidity removed
        assertEq(
            totalSupplyBefore - totalSupplyAfter,
            liquidity,
            "Total supply should decrease by the amount of liquidity removed"
        );
    }

    function testRemoveLiquidityAndCheckBalance() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        //user balances before removing liquidity
        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);

        //balances of pool before removing liquidity
        uint256 poolToken0Before = token0.balanceOf(address(pair));
        uint256 poolToken1Before = token1.balanceOf(address(pair));

        router.removeLiquidity(address(token0), address(token1), liquidity, amountAMin, amountBMin, deadline);
        vm.stopPrank();

        //user balances after removing liquidity
        uint256 userToken0After = token0.balanceOf(user1);
        uint256 userToken1After = token1.balanceOf(user1);

        //balances of pool after removing liquidity
        uint256 poolToken0After = token0.balanceOf(address(pair));
        uint256 poolToken1After = token1.balanceOf(address(pair));

        assertEq(
            poolToken0Before - poolToken0After,
            userToken0After - userToken0Before,
            "Pool token0 decrease should match user token0 increase"
        );
        assertEq(
            poolToken1Before - poolToken1After,
            userToken1After - userToken1Before,
            "Pool token1 decrease should match user token1 increase"
        );

        // Check that the user's token balances have increased by the expected amounts
        assertGt(userToken0After, userToken0Before, "User1 token0 balance should increase after removal");
        assertGt(userToken1After, userToken1Before, "User1 token1 balance should increase after removal");
    }

    function testRemovePartialLiquidity() external liquidityAdded {
        uint256 liquidityBefore = pair.balanceOf(user1);
        uint256 liquidityToRemove = liquidityBefore / 2;
        uint256 amountAMin = 450e18;
        uint256 amountBMin = 900e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidityToRemove);

        //total supply before removing liquidity
        uint256 totalSupplyBefore = pair.totalSupply();
        router.removeLiquidity(address(token0), address(token1), liquidityToRemove, amountAMin, amountBMin, deadline);
        vm.stopPrank();

        // Check that the user's liquidityis now reduced by the amount removed
        assertEq(
            pair.balanceOf(user1),
            liquidityBefore - liquidityToRemove,
            "User1 liquidity should be reduced by the amount removed"
        );
        //supply after
        uint256 totalSupplyAfter = pair.totalSupply();
        // Check that the total supply has decreased by the amount of liquidity removed
        assertEq(
            totalSupplyBefore - totalSupplyAfter,
            liquidityToRemove,
            "Total supply should decrease by the amount of liquidity removed"
        );
    }

    function testRemoveLiquidityDeadlineFailure() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 10; // set deadline in the past

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        vm.expectRevert(MomoRouter.MomoRouter__DeadlineCrossed.selector);
        vm.warp(block.timestamp + 20); // move time forward to cross the deadline
        router.removeLiquidity(address(token0), address(token1), liquidity, amountAMin, amountBMin, deadline);

        vm.stopPrank();
    }

    function testRemoveLiquidityNoPair() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        // Use token2 and token3 which have no pair
        vm.expectRevert(MomoRouter.MomoRouter__NoLiquidityPair.selector);
        router.removeLiquidity(address(token2), address(token3), liquidity, amountAMin, amountBMin, deadline);

        vm.stopPrank();
    }

    function testRemoveLiquidityInsufficientLiquidity() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1) + 1; // more than user1 has
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        vm.expectRevert(MomoRouter.MomoRouter_InsufficientLiquidity.selector);
        router.removeLiquidity(address(token0), address(token1), liquidity, amountAMin, amountBMin, deadline);

        vm.stopPrank();
    }

    function testRemoveLiquiditySlippageFailure() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 2000e18; // set minAmount0 higher than what will be removed
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        vm.expectRevert(MomoRouter.MomoRouter__SlippageCheckFail.selector);
        router.removeLiquidity(address(token0), address(token1), liquidity, amountAMin, amountBMin, deadline);

        vm.stopPrank();
    }

    function testRemoveLiquidityTokenOrderOpposite() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        uint256 amountAMin = 900e18;
        uint256 amountBMin = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.startPrank(user1);
        pair.approve(address(router), liquidity);

        //returns in the order of user input
        router.removeLiquidity(address(token1), address(token0), liquidity, amountBMin, amountAMin, deadline);
        vm.stopPrank();

        // Check that the user's liquidity is now zero
        assertEq(pair.balanceOf(user1), 0, "User1 liquidity should be zero after removal");
    }

    function testSwapExactTokensForTokens() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 180e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, exactInput);

        vm.startPrank(user2);
        token0.approve(address(router), exactInput);
         uint256 expectedAmountOut = router.calculateOutput(exactInput, pair, address(token0), address(token1));

        uint256 amountOut = router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token0),
            address(token1),
            user2,
            deadline
        );

        // Check that the output amount is greater than or equal to the minimum specified
        assertGe(amountOut, amountOutMin, "Output amount is less than the minimum specified");
       
        assertEq(amountOut, expectedAmountOut, "Output amount does not match expected amount");

        vm.stopPrank();
    }

    function testSwapExactTokensAndCheckBalances() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 180e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, exactInput);

        vm.startPrank(user2);
        token0.approve(address(router), exactInput);

        //user balances before swap
        uint256 userToken0Before = token0.balanceOf(user2);
        uint256 userToken1Before = token1.balanceOf(user2);

        //balances of pool before swap
        uint256 poolToken0Before = token0.balanceOf(address(pair));
        uint256 poolToken1Before = token1.balanceOf(address(pair));

        router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token0),
            address(token1),
            user2,
            deadline
        );

        //user balances after swap
        uint256 userToken0After = token0.balanceOf(user2);
        uint256 userToken1After = token1.balanceOf(user2);

        //balances of pool after swap
        uint256 poolToken0After = token0.balanceOf(address(pair));
        uint256 poolToken1After = token1.balanceOf(address(pair));

        assertEq(
            userToken0Before - userToken0After,
            poolToken0After - poolToken0Before,
            "User token0 decrease should match pool token0 increase"
        );
        assertEq(
            poolToken1Before - poolToken1After,
            userToken1After - userToken1Before,
            "Pool token1 decrease should match user token1 increase"
        );

        vm.stopPrank();
    }
    
    function testSwapExactTokensForTokensSlippageFails() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 190e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user2, exactInput);

        vm.startPrank(user2);
        token0.approve(address(router), exactInput);
        vm.expectRevert(MomoRouter.MomoRouter__SlippageCheckFail.selector);
        router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token0),
            address(token1),
            user2,
            deadline
        );

      

        vm.stopPrank();
    }

    function testSwapExactTokensForTokensDeadlineFails() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 180e18;
        uint256 deadline = block.timestamp + 10; // set deadline in the past

        MockERC20(address(token0)).mint(user2, exactInput);

        vm.startPrank(user2);
        token0.approve(address(router), exactInput);

        vm.expectRevert(MomoRouter.MomoRouter__DeadlineCrossed.selector);
        vm.warp(block.timestamp + 20); // move time forward to cross the deadline
        router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token0),
            address(token1),
            user2,
            deadline
        );

        vm.stopPrank();
    }

    function testSwapExactTokensForTokensNoPair() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 180e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token2)).mint(user2, exactInput);

        vm.startPrank(user2);
        token2.approve(address(router), exactInput);

        vm.expectRevert(MomoRouter.MomoRouter__NoLiquidityPair.selector);
        router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token2),
            address(token3),
            user2,
            deadline
        );

        vm.stopPrank();
    }

    function testSwapExactTokens_Token1AsInput() external liquidityAdded {
        uint256 exactInput = 100e18;
        uint256 amountOutMin = 35e18;
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token1)).mint(user2, exactInput);

        vm.startPrank(user2);
        token1.approve(address(router), exactInput);
        uint256 expectedAmountOut = router.calculateOutput(exactInput, pair, address(token1), address(token0));

        uint256 amountOut = router.swapExactTokensForTokens(
            exactInput,
            amountOutMin,
            address(token1),
            address(token0),
            user2,
            deadline
        );

        // Check that the output amount is greater than or equal to the minimum specified
        assertGe(amountOut, amountOutMin, "Output amount is less than the minimum specified");
       
        assertEq(amountOut, expectedAmountOut, "Output amount does not match expected amount");

        vm.stopPrank();
    }


}

