// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HandlePayBase} from "./Base.t.sol";
import {HandlePayRouter} from "../src/HandlePayRouter.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract HandlePayRouterTest is HandlePayBase {
    event PaymentSent(
        uint256 indexed paymentId,
        address indexed from,
        address indexed to,
        address token,
        uint256 amount,
        bytes32 identityId,
        string memo
    );

    function test_PayHandle() public {
        bytes32 id = _register(FC, "carol", 7, carol);
        vm.startPrank(alice);
        usdc.approve(address(router), 25 * USDC_UNIT);
        vm.expectEmit(true, true, true, true, address(router));
        emit PaymentSent(1, alice, carol, address(usdc), 25 * USDC_UNIT, id, "lunch");
        uint256 pid = router.payHandle(address(usdc), FC, "carol", 25 * USDC_UNIT, "lunch");
        vm.stopPrank();

        assertEq(pid, 1);
        assertEq(usdc.balanceOf(carol), 25 * USDC_UNIT);
        HandlePayRouter.Payment memory p = router.getPayment(pid);
        assertEq(p.from, alice);
        assertEq(p.to, carol);
        assertEq(uint256(p.amount), 25 * USDC_UNIT);
        assertEq(p.identityId, id);
    }

    function test_RevertWhen_HandleUnregistered() public {
        vm.prank(alice);
        vm.expectRevert(HandlePayRouter.IdentityNotRegistered.selector);
        router.payHandle(address(usdc), FC, "nobody", 1, "");
    }

    function test_TelegramHandleDoesNotResolveFarcaster() public {
        _register(FC, "carol", 7, carol);
        vm.prank(alice);
        vm.expectRevert(HandlePayRouter.IdentityNotRegistered.selector);
        router.payHandle(address(usdc), TG, "carol", 1, "");
    }

    function test_RevertWhen_IdentityWalletMismatch() public {
        bytes32 id = _register(FC, "carol", 7, carol);
        vm.startPrank(alice);
        usdc.approve(address(router), 1);
        vm.expectRevert(HandlePayRouter.IdentityWalletMismatch.selector);
        router.pay(address(usdc), dave, 1, id, "");
        vm.stopPrank();
    }

    function test_RevertWhen_UnsupportedToken() public {
        MockUSDC other = new MockUSDC();
        vm.prank(alice);
        vm.expectRevert(HandlePayRouter.UnsupportedToken.selector);
        router.pay(address(other), bob, 1, bytes32(0), "");
    }

    function test_RevertWhen_ZeroAmountOrSelf() public {
        vm.startPrank(alice);
        vm.expectRevert(HandlePayRouter.InvalidAmount.selector);
        router.pay(address(usdc), bob, 0, bytes32(0), "");
        vm.expectRevert(HandlePayRouter.InvalidRecipient.selector);
        router.pay(address(usdc), alice, 1, bytes32(0), "");
        vm.stopPrank();
    }

    function test_RevertWhen_NoAllowance() public {
        vm.prank(alice);
        vm.expectRevert();
        router.pay(address(usdc), bob, 1, bytes32(0), "");
    }
}
