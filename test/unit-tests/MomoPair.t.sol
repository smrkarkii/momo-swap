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
import {FlashSwapCallee} from "../../test/mocks/MockFlashSwapCallee.sol";

contract MomoPairTest is Test {
    MomoRouter public router;
    MomoFactory public factory;
    MomoPair public pair;

    address user1 = address(0x1);
    address user2 = address(0x2);
    address feeSetter = address(0x3);
    address feeTo = address(0x4);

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
    modifier liquidityAddedFeeOn() {
        uint256 amount0 = 1000e18;
        uint256 amount1 = 2000e18;
        uint256 minAmount0 = 900e18;
        uint256 minAmount1 = 1800e18;
        uint256 deadline = block.timestamp + 100;

        vm.prank(feeSetter);
        factory.setFeeTo(feeTo); // Enable fee on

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

    modifier Swapped() {
        //for swapping ,lets direclty transfer some tokens to the pair contract to simulate a swap scenario
        uint256 exactInput0 = 100e18;
        vm.prank(feeSetter);
        factory.setFeeTo(feeTo); // Enable fee on

        vm.startPrank(user2);
        MockERC20(address(token0)).mint(user2, exactInput0);
        token0.transfer(address(pair), exactInput0);
        //reserves before swap
        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        //call swap
        uint256 calculatedAmount1Out = router.calculateOutput(exactInput0, pair, address(token0), address(token1));
        pair.swap(0, calculatedAmount1Out, "", user2);

        vm.stopPrank();

        //users token1 after
        uint256 user2Token1BalanceAfter = token1.balanceOf(user2);
        assertEq(
            user2Token1BalanceAfter,
            calculatedAmount1Out,
            "User2 should receive the correct amount of token1 after swap"
        );
        //check reserve after swap
        (uint112 reserve0After, uint112 reserve1After,) = pair.getReserves();
        assertEq(reserve0After, reserve0 + exactInput0, "Reserve0 should be updated correctly after swap");
        assertEq(reserve1After, reserve1 - calculatedAmount1Out, "Reserve1 should be updated correctly after swap");
        _;
    }

    //tests for mint function in MomoPair contract
    function testMintFirstTime() external {
        //transfer the token0 and token1 directly to the pair contract to simulate a mint scenario
        uint256 amount0 = 1000e18;
        uint256 amount1 = 2000e18;

        vm.startPrank(user1);
        MockERC20(address(token0)).mint(user1, amount0);
        MockERC20(address(token1)).mint(user1, amount1);
        token0.transfer(address(pair), amount0);
        token1.transfer(address(pair), amount1);

        uint256 liquidity = pair.mint(user1);
        assertGt(liquidity, 0, "User1 should receive liquidity tokens after minting");
        uint256 expectedLiquidity = Math.sqrt(amount0 * amount1) - pair.MINIMUM_LIQUIDITY();
        assertEq(liquidity, expectedLiquidity, "Liquidity tokens minted should match the expected amount");
        vm.stopPrank();
    }

    function testMintSecondTime() external liquidityAdded {
        //transfer the token0 and token1 directly to the pair contract to simulate a mint scenario
        uint256 amount0 = 500e18;
        uint256 amount1 = 1000e18;

        vm.startPrank(user2);
        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);
        token0.transfer(address(pair), amount0);
        token1.transfer(address(pair), amount1);

        uint256 liquidity = pair.mint(user2);
        assertGt(liquidity, 0, "User2 should receive liquidity tokens after minting");
        vm.stopPrank();
    }

    function testMintWithFeeOn() external liquidityAddedFeeOn Swapped {
        //transfer the token0 and token1 directly to the pair contract to simulate a mint scenario
        uint256 amount0 = 500e18;
        uint256 amount1 = 1000e18;

        vm.prank(feeSetter);
        factory.setFeeTo(feeTo); // Enable fee on
        uint256 initialFeeToBalance = pair.balanceOf(feeTo);
        uint256 kLastBeforeMint = pair.kLast();
        vm.startPrank(user2);
        MockERC20(address(token0)).mint(user2, amount0);
        MockERC20(address(token1)).mint(user2, amount1);
        token0.transfer(address(pair), amount0);
        token1.transfer(address(pair), amount1);

        uint256 liquidity = pair.mint(user2);
        //check liq tokens of feeTo
        uint256 feeToBalance = pair.balanceOf(feeTo);
        assertGt(feeToBalance, 0, "FeeTo should receive liquidity tokens when fee is on");
        assertGt(feeToBalance, initialFeeToBalance, "FeeTo balance should increase after minting when fee is on");
        uint256 kLastAfterMint = pair.kLast();
        assertGt(kLastAfterMint, kLastBeforeMint, "kLast should be updated after minting when fee is on");

        vm.stopPrank();
    }

    //tests for burn function in MomoPair contract
    function testBurn() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        vm.startPrank(user1);
        pair.transfer(address(pair), liquidity);
        (uint256 amount0, uint256 amount1) = pair.burn(user1);
        assertGt(amount0, 0, "User1 should receive token0 after burning liquidity");
        assertGt(amount1, 0, "User1 should receive token1 after burning liquidity");
        vm.stopPrank();
    }

    function testBurnWithFeeOn() external liquidityAddedFeeOn Swapped {
        uint256 liquidity = pair.balanceOf(user1);
        vm.startPrank(user1);
        pair.transfer(address(pair), liquidity);
        uint256 initialFeeToBalance = pair.balanceOf(feeTo);
        uint256 kLastBeforeBurn = pair.kLast();
        (uint256 amount0, uint256 amount1) = pair.burn(user1);
        //check liq tokens of feeTo
        uint256 feeToBalance = pair.balanceOf(feeTo);
        assertGt(feeToBalance, 0, "FeeTo should receive liquidity tokens when fee is on");
        assertGt(feeToBalance, initialFeeToBalance, "FeeTo balance should increase after burning when fee is on");
        uint256 kLastAfterBurn = pair.kLast();
        //klast is updated
        assertNotEq(kLastAfterBurn, kLastBeforeBurn, "kLast should be updated after burning when fee is on");
        assertGt(amount0, 0, "User1 should receive token0 after burning liquidity");
        assertGt(amount1, 0, "User1 should receive token1 after burning liquidity");
        vm.stopPrank();
    }

    function testBurnCheckStates() external liquidityAdded {
        uint256 liquidity = pair.balanceOf(user1);
        vm.startPrank(user1);
        pair.transfer(address(pair), liquidity);
        (uint256 amount0, uint256 amount1) = pair.burn(user1);

        // Check that the reserves are updated correctly after burning
        (uint112 reserve0After, uint112 reserve1After,) = pair.getReserves();
        assertEq(reserve0After, token0.balanceOf(address(pair)), "Reserve0 should match token0 balance after burn");
        assertEq(reserve1After, token1.balanceOf(address(pair)), "Reserve1 should match token1 balance after burn");

        // Check that the total supply of liquidity tokens is reduced
        uint256 totalSupplyAfter = pair.totalSupply();
        assertLt(totalSupplyAfter, liquidity, "Total supply of liquidity tokens should decrease after burn");

        vm.stopPrank();
    }

    function testMintWithInsufficientLiquidity() external liquidityAdded {
        uint256 amount0 = 1;
        uint256 amount1 = 1;

        MockERC20(address(token0)).mint(address(this), amount0);
        MockERC20(address(token1)).mint(address(this), amount1);

        token0.transfer(address(pair), amount0);
        token1.transfer(address(pair), amount1);

        vm.expectRevert(MomoPair.MomoPair__InsufficientLiquidityMinted.selector);
        pair.mint(address(this));
    }

    function testSwapToken0Input() external liquidityAdded {
        //for swapping ,lets direclty transfer some tokens to the pair contract to simulate a swap scenario
        uint256 exactInput0 = 100e18;

        vm.startPrank(user2);
        MockERC20(address(token0)).mint(user2, exactInput0);
        token0.transfer(address(pair), exactInput0);
        //reserves before swap
        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        //call swap
        uint256 calculatedAmount1Out = router.calculateOutput(exactInput0, pair, address(token0), address(token1));
        pair.swap(0, calculatedAmount1Out, "", user2);

        vm.stopPrank();

        //users token1 after
        uint256 user2Token1BalanceAfter = token1.balanceOf(user2);
        assertEq(
            user2Token1BalanceAfter,
            calculatedAmount1Out,
            "User2 should receive the correct amount of token1 after swap"
        );
        //check reserve after swap
        (uint112 reserve0After, uint112 reserve1After,) = pair.getReserves();
        assertEq(reserve0After, reserve0 + exactInput0, "Reserve0 should be updated correctly after swap");
        assertEq(reserve1After, reserve1 - calculatedAmount1Out, "Reserve1 should be updated correctly after swap");
    }

    function testSwapToken1Input() external liquidityAdded {
        //for swapping ,lets direclty transfer some tokens to the pair contract to simulate a swap scenario
        uint256 exactInput1 = 100e18;

        vm.startPrank(user2);
        MockERC20(address(token1)).mint(user2, exactInput1);
        token1.transfer(address(pair), exactInput1);
        //reserves before swap
        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        //call swap
        uint256 calculatedAmount0Out = router.calculateOutput(exactInput1, pair, address(token1), address(token0));
        pair.swap(calculatedAmount0Out, 0, "", user2);

        vm.stopPrank();
        uint256 user2Token0BalanceAfter = token0.balanceOf(user2);
        assertEq(
            user2Token0BalanceAfter,
            calculatedAmount0Out,
            "User2 should receive the correct amount of token0 after swap"
        );
        //check reserve after swap
        (uint112 reserve0After, uint112 reserve1After,) = pair.getReserves();
        assertEq(reserve0After, reserve0 - calculatedAmount0Out, "Reserve0 should be updated correctly after swap");
        assertEq(reserve1After, reserve1 + exactInput1, "Reserve1 should be updated correctly after swap");
    }

    function testSwapWithInsufficientLiquidity() external liquidityAdded {
        (, uint112 reserve1,) = pair.getReserves();

        uint256 amount1Out = uint256(reserve1) + 1;

        vm.expectRevert(MomoPair.MomoPair__InsufficientLiquidity.selector);

        pair.swap(0, amount1Out, "", user2);
    }

    //test the invariant check i.e. (balance0 * balance1) >= (reserve0 * reserve1)
    function testSwapInvariantCheck() external liquidityAdded {
        uint256 exactInput0 = 100e18;

        vm.startPrank(user2);
        MockERC20(address(token0)).mint(user2, exactInput0);
        token0.transfer(address(pair), exactInput0);
        //reserves before swap
        (uint112 reserve0, uint112 reserve1,) = pair.getReserves();
        //call swap with amount1Out greater than calculated output to violate invariant
        uint256 calculatedAmount1Out = router.calculateOutput(exactInput0, pair, address(token0), address(token1));
        uint256 amount1OutToViolateInvariant = calculatedAmount1Out + 1; // Increase by 1 to violate the invariant
        vm.expectRevert(MomoPair.MomoPair__InvariantFail.selector);
        pair.swap(0, amount1OutToViolateInvariant, "", user2);

        vm.stopPrank();
    }
    //FLASHSWAP TESTS

    function testFlashSwap() external liquidityAdded {
        uint256 amount0Out = 100e18;
        uint256 amount1Out = 0;

        FlashSwapCallee callee = new FlashSwapCallee(address(pair), address(token0), address(token1));

        // Give callback contract enough tokens to repay
        //the extra 1 covers the fee for the flash swap, ensuring that the pair receives more than it lent out.
        MockERC20(address(token0)).mint(address(callee), 1e18);

        uint256 balanceBefore = token0.balanceOf(address(pair));

        pair.swap(amount0Out, amount1Out, abi.encode("flashswap"), address(callee));

        uint256 balanceAfter = token0.balanceOf(address(pair));

        assertEq(balanceAfter, balanceBefore + 1e18);
    }

    function testFlashSwapTokenNoFees() external liquidityAdded {
        uint256 amount0Out = 100e18;
        uint256 amount1Out = 0;

        FlashSwapCallee callee = new FlashSwapCallee(address(pair), address(token0), address(token1));

        
        uint256 balanceBefore = token0.balanceOf(address(pair));
        vm.expectRevert(MomoPair.MomoPair__InvariantFail.selector);
        pair.swap(amount0Out, amount1Out, abi.encode("flashswap"), address(callee));

        uint256 balanceAfter = token0.balanceOf(address(pair));

        assertEq(balanceAfter, balanceBefore);
    }

    function testFlashSwapWithInsufficientRepayment() external liquidityAdded {
        uint256 amount0Out = 100e18;
        uint256 amount1Out = 0;

        FlashSwapCallee callee = new FlashSwapCallee(address(pair), address(token0), address(token1));

        // Give callback contract insufficient tokens to repay
        // MockERC20(address(token0)).mint(address(callee), 50e18);

        vm.expectRevert(MomoPair.MomoPair__InvariantFail.selector);
        pair.swap(amount0Out, amount1Out, abi.encode("flashswap"), address(callee));
    }

    function testFlashSwapBothTokensOutput() external liquidityAdded {
        uint256 amount0Out = 100e18;
        uint256 amount1Out = 50e18;

        FlashSwapCallee callee = new FlashSwapCallee(address(pair), address(token0), address(token1));

        // Give callback contract enough tokens to repay
        //the extra 1 covers the fee for the flash swap, ensuring that the pair receives more than it lent out.
        MockERC20(address(token0)).mint(address(callee), 1e18);
        MockERC20(address(token1)).mint(address(callee), 1e18);

        uint256 balance0Before = token0.balanceOf(address(pair));
        uint256 balance1Before = token1.balanceOf(address(pair));

        pair.swap(amount0Out, amount1Out, abi.encode("flashswap"), address(callee));

        uint256 balance0After = token0.balanceOf(address(pair));
        uint256 balance1After = token1.balanceOf(address(pair));

        assertEq(balance0After, balance0Before + 1e18);
        assertEq(balance1After, balance1Before + 1e18);
    }
}
