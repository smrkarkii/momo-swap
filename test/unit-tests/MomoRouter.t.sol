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

        vm.expectRevert(MomoRouter.MomoRouter__MinimumAmountMatchFail.selector);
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
        uint256 totalSupplyBefore = pair.totalSupply();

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
}
