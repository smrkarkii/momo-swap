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
        router = new MomoRouter(address(factory), address(0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2));
    }

    modifier liquidityAdded() {
        uint256 deadline = block.timestamp + 100;

        MockERC20(address(token0)).mint(user1, 1000e18);
        MockERC20(address(token1)).mint(user1, 2000e18);

        // Approve the router to spend tokens
        vm.startPrank(user1);
        token0.approve(address(router), 1000e18);
        token1.approve(address(router), 2000e18);

        router.addLiquidity(address(token0), address(token1), 1000e18, 2000e18, 900e18, 180e18, deadline);

        vm.stopPrank();
        _;
    }

    function testFuzzAddLiquidityCheckUserStates(uint256 amount0, uint256 amount1) external {
        amount0 = bound(amount0, 1e18, type(uint112).max);
        amount1 = bound(amount1, 1e18, type(uint112).max);

        uint256 minAmount0 = amount0 * 8 / 10;
        uint256 minAmount1 = amount1 * 8 / 10;

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);
        uint256 liquidityUserBefore = pair.balanceOf(user1);
        uint256 expectedLiquidity = Math.sqrt(amount0 * amount1) - pair.MINIMUM_LIQUIDITY();

        vm.startPrank(user1);

        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) = router.addLiquidity(
            address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, block.timestamp + 100
        );

        vm.stopPrank();

        _assertUserBalances(userToken0Before, userToken1Before, addedAmount0, addedAmount1);
        assertEq(
            liquidityUserBefore + liquidity,
            pair.balanceOf(user1),
            "Liquidity of user is not equal to the calculated liquidity"
        );
    }

    function testFuzzAddLiquidityCheckPoolStates(uint256 amount0, uint256 amount1) external {
        amount0 = bound(amount0, 1e18, type(uint112).max);
        amount1 = bound(amount1, 1e18, type(uint112).max);

        uint256 minAmount0 = amount0 * 8 / 10;
        uint256 minAmount1 = amount1 * 8 / 10;

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        //call get reserives
        (uint256 reserve0Before, uint256 reserve1Before,) = pair.getReserves();
        uint256 totalLiquidityBefore = pair.totalSupply();

        vm.startPrank(user1);

        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) = router.addLiquidity(
            address(token0), address(token1), amount0, amount1, minAmount0, minAmount1, block.timestamp + 100
        );

        vm.stopPrank();

        _assertPoolStateBalances(
            reserve0Before,
            reserve1Before,
            totalLiquidityBefore,
            addedAmount0,
            addedAmount1,
            liquidity + pair.MINIMUM_LIQUIDITY()
        );
    }

    function testFuzzAddLiquidityCheckUserStatesExistingPool(uint256 amount0, uint256 amount1) external liquidityAdded {
        amount0 = bound(amount0, 1e18, type(uint112).max - 1000e18);
        amount1 = bound(amount1, 1e18, type(uint112).max - 2000e18);

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);
        uint256 liquidityUserBefore = pair.balanceOf(user1);

        vm.startPrank(user1);

        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, 1, 1, block.timestamp + 100);

        vm.stopPrank();

        _assertUserBalances(userToken0Before, userToken1Before, addedAmount0, addedAmount1);
        assertEq(
            liquidityUserBefore + liquidity,
            pair.balanceOf(user1),
            "Liquidity of user is not equal to the calculated liquidity"
        );
    }

    function testFuzzAddLiquidityCheckPoolStatesExistingPool(uint256 amount0, uint256 amount1) external liquidityAdded {
        amount0 = bound(amount0, 1e18, type(uint112).max - 1000e18);
        amount1 = bound(amount1, 1e18, type(uint112).max - 2000e18);

        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);

        //call get reserives
        (uint256 reserve0Before, uint256 reserve1Before,) = pair.getReserves();
        uint256 totalLiquidityBefore = pair.totalSupply();

        vm.startPrank(user1);

        token0.approve(address(router), amount0);
        token1.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0), address(token1), amount0, amount1, 1, 1, block.timestamp + 100);

        vm.stopPrank();

        _assertPoolStateBalances(
            reserve0Before, reserve1Before, totalLiquidityBefore, addedAmount0, addedAmount1, liquidity
        );
    }

    function testFuzzAddLiquidityRandomTokens(
        string memory name1_,
        string memory symbol1_,
        string memory name2_,
        string memory symbol2_,
        uint256 amount0,
        uint256 amount1
    ) external {
        vm.assume(
            keccak256(bytes(name1_)) != keccak256(bytes(name2_))
                && keccak256(bytes(symbol1_)) != keccak256(bytes(symbol2_))
        );
        MockERC20 token0a = new MockERC20(name1_, symbol1_);
        MockERC20 token1b = new MockERC20(name2_, symbol2_);

        amount0 = bound(amount0, 1e18, type(uint112).max);
        amount1 = bound(amount1, 1e18, type(uint112).max);

        token0a.mint(user1, amount0);
        token1b.mint(user1, amount1);

        vm.startPrank(user1);

        token0a.approve(address(router), amount0);
        token1b.approve(address(router), amount1);

        (uint256 addedAmount0, uint256 addedAmount1, uint256 liquidity) =
            router.addLiquidity(address(token0a), address(token1b), amount0, amount1, 0, 0, block.timestamp + 100);

        vm.stopPrank();

        assertGt(addedAmount0, 0, "Added amount0 not greater than 0");
        assertGt(addedAmount1, 0, "Added amount1 not greater than 0");
        assertGt(liquidity, 0, "Liquidity not greater than 0");

        assertLe(addedAmount0, amount0, "Added amount0 is greater than amount0");
        assertLe(addedAmount1, amount1, "Added amount 1 is greater than amount1");
        assertEq(
            MomoPair(factory.getPair(address(token0a), address(token1b))).balanceOf(user1),
            liquidity,
            "Liquidity of user is not equal to the calculated "
        );
    }

    function testFuzzRemoveLiquidityCheckUserStates(uint256 liquidity) external liquidityAdded {
        liquidity = bound(liquidity, 1e18, pair.balanceOf(user1));

        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);

        vm.startPrank(user1);

        pair.approve(address(router), liquidity);

        (uint256 amount0, uint256 amount1) =
            router.removeLiquidity(address(token0), address(token1), liquidity, 0, 0, block.timestamp + 100);

        vm.stopPrank();

        _assertUserBalancesAfterRemove(userToken0Before, userToken1Before, amount0, amount1);
    }

    function testFuzzRemoveLiquidityCheckPoolStates(uint256 liquidity) external liquidityAdded {
        liquidity = bound(liquidity, 1e18, pair.balanceOf(user1));

        (uint256 reserve0Before, uint256 reserve1Before,) = pair.getReserves();
        uint256 totalLiquidityBefore = pair.totalSupply();

        vm.startPrank(user1);

        pair.approve(address(router), liquidity);

        (uint256 amount0, uint256 amount1) =
            router.removeLiquidity(address(token0), address(token1), liquidity, 0, 0, block.timestamp + 100);

        vm.stopPrank();

        _assertPoolStateBalancesAfterRemove(
            reserve0Before, reserve1Before, totalLiquidityBefore, amount0, amount1, liquidity
        );
    }

    function testFuzzSwapExactTokensForTokensCheckUserStates(uint256 exactInput) external liquidityAdded {
        exactInput = bound(exactInput, 1e18, 2000e18);

        MockERC20(address(token0)).mint(user1, exactInput);

        uint256 userToken0Before = token0.balanceOf(user1);
        uint256 userToken1Before = token1.balanceOf(user1);

        vm.startPrank(user1);

        token0.approve(address(router), exactInput);

        uint256 amountOut = router.swapExactTokensForTokens(
            exactInput, 0, address(token0), address(token1), user1, block.timestamp + 100
        );

        vm.stopPrank();

        _assertUserBalancesAfterSwap(userToken0Before, userToken1Before, exactInput, amountOut);
    }

    function testFuzzSwapExactTokensForTokensCheckPoolStates(uint256 exactInput) external liquidityAdded {
        exactInput = bound(exactInput, 1e18, 2000e18);

        MockERC20(address(token0)).mint(user1, exactInput);

        (uint256 reserve0Before, uint256 reserve1Before,) = pair.getReserves();

        vm.startPrank(user1);

        token0.approve(address(router), exactInput);

        uint256 amountOut = router.swapExactTokensForTokens(
            exactInput, 0, address(token0), address(token1), user1, block.timestamp + 100
        );

        vm.stopPrank();

        (uint256 reserve0After, uint256 reserve1After,) = pair.getReserves();

        assertEq(reserve0After - reserve0Before, exactInput, "Reserve0 did not increase by the expected amount");
        assertEq(reserve1Before - reserve1After, amountOut, "Reserve1 did not decrease by the expected amount");
    }

    function _assertUserBalances(
        uint256 userToken0Before,
        uint256 userToken1Before,
        uint256 addedAmount0,
        uint256 addedAmount1
    ) internal {
        assertEq(
            userToken0Before - token0.balanceOf(user1),
            addedAmount0,
            "User token0 balance did not decrease by the expected amount"
        );

        assertEq(
            userToken1Before - token1.balanceOf(user1),
            addedAmount1,
            "User token1 balance did not decrease by the expected amount"
        );
    }

    function _assertUserBalancesAfterRemove(
        uint256 userToken0Before,
        uint256 userToken1Before,
        uint256 removedAmount0,
        uint256 removedAmount1
    ) internal {
        assertEq(
            token0.balanceOf(user1) - userToken0Before,
            removedAmount0,
            "User token0 balance did not decrease by the expected amount"
        );

        assertEq(
            token1.balanceOf(user1) - userToken1Before,
            removedAmount1,
            "User token1 balance did not decrease by the expected amount"
        );
    }

    function _assertPoolStateBalances(
        uint256 reserve0Before,
        uint256 reserve1Before,
        uint256 totalLiquidityBefore,
        uint256 addedAmount0,
        uint256 addedAmount1,
        uint256 liquidity
    ) internal {
        (uint256 reserve0, uint256 reserve1,) = pair.getReserves();
        uint256 totalLiquidity = pair.totalSupply();
        assertEq(reserve0Before + addedAmount0, reserve0, "Pool reserve0 did not increase by the expected amount");
        assertEq(reserve1Before + addedAmount1, reserve1, "Pool reserve1 did not increase by the expected amount");

        assertEq(
            totalLiquidityBefore + liquidity, totalLiquidity, "Total liquidity did not increase by the expected amount"
        );
    }

    function _assertPoolStateBalancesAfterRemove(
        uint256 reserve0Before,
        uint256 reserve1Before,
        uint256 totalLiquidityBefore,
        uint256 removedAmount0,
        uint256 removedAmount1,
        uint256 liquidity
    ) internal {
        (uint256 reserve0, uint256 reserve1,) = pair.getReserves();
        uint256 totalLiquidity = pair.totalSupply();
        assertEq(reserve0Before - removedAmount0, reserve0, "Pool reserve0 did not decrease by the expected amount");
        assertEq(reserve1Before - removedAmount1, reserve1, "Pool reserve1 did not decrease by the expected amount");

        assertEq(
            totalLiquidityBefore - liquidity, totalLiquidity, "Total liquidity did not decrease by the expected amount"
        );
    }

    function _assertUserBalancesAfterSwap(
        uint256 userToken0Before,
        uint256 userToken1Before,
        uint256 exactInput,
        uint256 amountOut
    ) internal {
        assertEq(
            userToken0Before - token0.balanceOf(user1),
            exactInput,
            "User token0 balance did not decrease by the expected amount"
        );

        assertEq(
            token1.balanceOf(user1) - userToken1Before,
            amountOut,
            "User token1 balance did not increase by the expected amount"
        );
    }
}
