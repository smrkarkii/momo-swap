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

contract MomoPairFuzzTest is Test {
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
}
