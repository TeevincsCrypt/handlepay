// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HandlePayBase} from "./Base.t.sol";
import {HandlePayAutomation} from "../src/HandlePayAutomation.sol";

/// @notice Mainnet guard rails: owner emergency pause and platform per-execution cap.
contract SafeguardsTest is HandlePayBase {
    function _split(address owner) internal returns (uint256 id) {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 2000, 0);
        vm.startPrank(owner);
        id = automation.createSplitRule("s", address(usdc), uint128(10 * USDC_UNIT), uint128(100 * USDC_UNIT), uint128(1000 * USDC_UNIT), 0, legs);
        usdc.approve(address(automation), 1000 * USDC_UNIT);
        vm.stopPrank();
    }

    function test_RouterPauseBlocksPayments() public {
        router.pause();
        vm.startPrank(alice);
        usdc.approve(address(router), 1);
        vm.expectRevert();
        router.pay(address(usdc), bob, 1, bytes32(0), "");
        vm.stopPrank();
        router.unpause();
        assertEq(_pay(alice, bob, 1), 1);
    }

    function test_OnlyOwnerCanPause() public {
        vm.prank(alice);
        vm.expectRevert();
        router.pause();
        vm.prank(alice);
        vm.expectRevert();
        automation.pause();
    }

    function test_AutomationPauseBlocksCallbacksAndNewRules() public {
        uint256 id = _split(bob);
        uint256 pid = _pay(alice, bob, 50 * USDC_UNIT);
        automation.pause();
        vm.prank(callbackProxy);
        vm.expectRevert();
        automation.executeSplit(reactiveSender, id, pid);
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 2000, 0);
        vm.prank(bob);
        vm.expectRevert();
        automation.createSplitRule("x", address(usdc), 1, 1, 1, 0, legs);
        // Users can still protect themselves while paused.
        vm.prank(bob);
        automation.cancelRule(id);
        automation.unpause();
    }

    function test_CallbackWorksAfterUnpause() public {
        uint256 id = _split(bob);
        uint256 pid = _pay(alice, bob, 50 * USDC_UNIT);
        automation.pause();
        automation.unpause();
        vm.prank(callbackProxy);
        automation.executeSplit(reactiveSender, id, pid);
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);
    }

    function test_PlatformLimitOnCreation() public {
        automation.setPlatformMaxPerExecution(50 * USDC_UNIT);
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 2000, 0);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.ExceedsPlatformLimit.selector);
        automation.createSplitRule("x", address(usdc), 1, uint128(100 * USDC_UNIT), uint128(100 * USDC_UNIT), 0, legs);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.ExceedsPlatformLimit.selector);
        automation.createScheduledRule("x", address(usdc), carol, bytes32(0), uint128(60 * USDC_UNIT), 3600, 0, 0, uint128(600 * USDC_UNIT));
    }

    function test_PlatformLimitLoweredAfterCreationStillEnforced() public {
        uint256 id = _split(bob); // per-exec cap 100
        automation.setPlatformMaxPerExecution(5 * USDC_UNIT);
        uint256 pid = _pay(alice, bob, 50 * USDC_UNIT); // 20% = 10 > 5
        vm.prank(callbackProxy);
        automation.executeSplit(reactiveSender, id, pid);
        assertEq(usdc.balanceOf(carol), 0);
    }
}
