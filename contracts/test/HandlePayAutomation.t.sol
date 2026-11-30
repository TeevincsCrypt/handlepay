// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HandlePayBase} from "./Base.t.sol";
import {HandlePayAutomation} from "../src/HandlePayAutomation.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";

contract HandlePayAutomationTest is HandlePayBase {
    address rvm; // address Reactive injects as the first callback argument (the reactive contract)

    event ExecutionSkipped(uint256 indexed ruleId, uint256 indexed paymentId, string reason);
    event ExecutionFailed(uint256 indexed ruleId, uint256 indexed paymentId, string reason);

    function setUp() public override {
        super.setUp();
        rvm = reactiveSender;
    }

    // ------------------------------------------------------------ helpers

    /// bob owns a 70/20/10 split for incoming payments ≥ 100 USDC.
    function _bobSplit() internal returns (uint256 ruleId) {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](3);
        legs[0] = _leg(carol, 7000, 0);
        legs[1] = _leg(savings, 2000, 0);
        legs[2] = _leg(invest, 1000, 0);
        vm.startPrank(bob);
        ruleId = automation.createSplitRule(
            "70/20/10", address(usdc), uint128(100 * USDC_UNIT), uint128(500 * USDC_UNIT), uint128(1000 * USDC_UNIT), 0, legs
        );
        usdc.approve(address(automation), 1000 * USDC_UNIT);
        vm.stopPrank();
    }

    function _callbackSplit(uint256 ruleId, uint256 paymentId) internal {
        vm.prank(callbackProxy);
        automation.executeSplit(rvm, ruleId, paymentId);
    }

    function _callbackScheduled(uint256 ruleId) internal {
        uint256[] memory ids = new uint256[](1);
        ids[0] = ruleId;
        vm.prank(callbackProxy);
        automation.executeScheduled(rvm, ids);
    }

    // ------------------------------------------------------ split: config

    function test_RevertWhen_SplitExceeds100Percent() public {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](2);
        legs[0] = _leg(carol, 7000, 0);
        legs[1] = _leg(savings, 4000, 0);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.InvalidLegs.selector);
        automation.createSplitRule("bad", address(usdc), 1, 1, 1, 0, legs);
    }

    function test_RevertWhen_LegHasBothBpsAndFixed() public {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 1000, 5);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.InvalidLegs.selector);
        automation.createSplitRule("bad", address(usdc), 10, 10, 10, 0, legs);
    }

    function test_RevertWhen_FixedLegsExceedTrigger() public {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 0, uint128(150 * USDC_UNIT));
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.InvalidLegs.selector);
        automation.createSplitRule("bad", address(usdc), uint128(100 * USDC_UNIT), type(uint128).max, type(uint128).max, 0, legs);
    }

    function test_RevertWhen_RecipientIsOwnerOrZero() public {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(bob, 1000, 0);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.InvalidRecipient.selector);
        automation.createSplitRule("bad", address(usdc), 1, 1, 1, 0, legs);
        legs[0] = _leg(address(0), 1000, 0);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.InvalidRecipient.selector);
        automation.createSplitRule("bad", address(usdc), 1, 1, 1, 0, legs);
    }

    function test_RevertWhen_UnsupportedToken() public {
        MockUSDC other = new MockUSDC();
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 1000, 0);
        vm.prank(bob);
        vm.expectRevert(HandlePayAutomation.UnsupportedToken.selector);
        automation.createSplitRule("bad", address(other), 1, 1, 1, 0, legs);
    }

    // --------------------------------------------------- split: execution

    function test_Split_70_20_10() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        _callbackSplit(ruleId, pid);

        assertEq(usdc.balanceOf(carol), 70 * USDC_UNIT);
        assertEq(usdc.balanceOf(savings), 20 * USDC_UNIT);
        assertEq(usdc.balanceOf(invest), 10 * USDC_UNIT);
        assertEq(usdc.balanceOf(bob), 10_000 * USDC_UNIT); // received 100, distributed 100
        HandlePayAutomation.Rule memory r = automation.getRule(ruleId);
        assertEq(uint256(r.totalExecuted), 100 * USDC_UNIT);
        assertEq(uint256(r.executions), 1);
    }

    function test_FixedAmountKeepTheRest() public {
        // "Whenever I receive 100 USDC, send 20 USDC to alice and keep the rest."
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](1);
        legs[0] = _leg(carol, 0, uint128(20 * USDC_UNIT));
        vm.startPrank(bob);
        uint256 ruleId = automation.createSplitRule(
            "20 to carol", address(usdc), uint128(100 * USDC_UNIT), uint128(20 * USDC_UNIT), uint128(200 * USDC_UNIT), 0, legs
        );
        usdc.approve(address(automation), 200 * USDC_UNIT);
        vm.stopPrank();

        uint256 pid = _pay(alice, bob, 120 * USDC_UNIT);
        _callbackSplit(ruleId, pid);
        assertEq(usdc.balanceOf(carol), 20 * USDC_UNIT);
        assertEq(usdc.balanceOf(bob), 10_100 * USDC_UNIT);
    }

    function test_RevertWhen_CallbackNotFromProxy() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, alice, callbackProxy));
        automation.executeSplit(rvm, ruleId, pid);
    }

    function test_RevertWhen_WrongRvmId() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        vm.prank(callbackProxy);
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, alice, reactiveSender));
        automation.executeSplit(alice, ruleId, pid);
    }

    function test_DuplicateExecutionIsIgnored() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        _callbackSplit(ruleId, pid);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, pid, "duplicate");
        _callbackSplit(ruleId, pid);
        assertEq(usdc.balanceOf(carol), 70 * USDC_UNIT); // paid exactly once
    }

    function test_CancelledRuleDoesNotExecute() public {
        uint256 ruleId = _bobSplit();
        vm.prank(bob);
        automation.cancelRule(ruleId);
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, pid, "inactive");
        _callbackSplit(ruleId, pid);
        assertEq(usdc.balanceOf(carol), 0);
    }

    function test_PausedThenResumed() public {
        uint256 ruleId = _bobSplit();
        vm.prank(bob);
        automation.pauseRule(ruleId);
        uint256 pid1 = _pay(alice, bob, 100 * USDC_UNIT);
        _callbackSplit(ruleId, pid1);
        assertEq(usdc.balanceOf(carol), 0);
        vm.prank(bob);
        automation.resumeRule(ruleId);
        uint256 pid2 = _pay(alice, bob, 100 * USDC_UNIT);
        _callbackSplit(ruleId, pid2);
        assertEq(usdc.balanceOf(carol), 70 * USDC_UNIT);
    }

    function test_RevertWhen_NonOwnerModifiesRule() public {
        uint256 ruleId = _bobSplit();
        vm.startPrank(alice);
        vm.expectRevert(HandlePayAutomation.NotRuleOwner.selector);
        automation.pauseRule(ruleId);
        vm.expectRevert(HandlePayAutomation.NotRuleOwner.selector);
        automation.cancelRule(ruleId);
        vm.stopPrank();
    }

    function test_PaymentToSomeoneElseIsSkipped() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, dave, 100 * USDC_UNIT); // not bob's payment
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, pid, "payment not to rule owner");
        _callbackSplit(ruleId, pid);
    }

    function test_FabricatedPaymentIsSkipped() public {
        uint256 ruleId = _bobSplit();
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, 999, "unknown payment");
        _callbackSplit(ruleId, 999);
    }

    function test_BelowTriggerIsSkipped() public {
        uint256 ruleId = _bobSplit();
        uint256 pid = _pay(alice, bob, 99 * USDC_UNIT);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, pid, "below trigger");
        _callbackSplit(ruleId, pid);
    }

    function test_PerExecutionCapEnforced() public {
        uint256 ruleId = _bobSplit(); // cap 500 per execution
        uint256 pid = _pay(alice, bob, 600 * USDC_UNIT);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionFailed(ruleId, pid, "exceeds per-execution cap");
        _callbackSplit(ruleId, pid);
        assertEq(usdc.balanceOf(carol), 0);
        assertEq(uint256(automation.getRule(ruleId).totalExecuted), 0);
    }

    function test_LifetimeCapEnforcedAndAutoCancels() public {
        uint256 ruleId = _bobSplit(); // lifetime 1000
        for (uint256 i; i < 2; ++i) {
            _callbackSplit(ruleId, _pay(alice, bob, 500 * USDC_UNIT));
        }
        assertEq(uint256(automation.getRule(ruleId).totalExecuted), 1000 * USDC_UNIT);
        assertEq(uint256(automation.getRule(ruleId).status), uint256(HandlePayAutomation.Status.CANCELLED));
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, pid, "inactive");
        _callbackSplit(ruleId, pid);
    }

    function test_InsufficientAllowanceFailsAtomically() public {
        uint256 ruleId = _bobSplit();
        vm.prank(bob);
        usdc.approve(address(automation), 75 * USDC_UNIT); // enough for 2 of 3 legs only
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        _callbackSplit(ruleId, pid);
        assertEq(usdc.balanceOf(carol), 0, "no partial split");
        assertEq(usdc.balanceOf(savings), 0, "no partial split");
        assertTrue(automation.processed(keccak256(abi.encode(ruleId, pid))));
    }

    function test_DailyLimitEnforced() public {
        uint256 ruleId = _bobSplit();
        vm.prank(bob);
        automation.setDailyLimit(150 * USDC_UNIT);
        _callbackSplit(ruleId, _pay(alice, bob, 100 * USDC_UNIT));
        uint256 pid = _pay(alice, bob, 100 * USDC_UNIT);
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionFailed(ruleId, pid, "exceeds daily limit");
        _callbackSplit(ruleId, pid);
        vm.warp(block.timestamp + 1 days);
        _callbackSplit(ruleId, _pay(alice, bob, 100 * USDC_UNIT));
        assertEq(usdc.balanceOf(carol), 140 * USDC_UNIT);
    }

    function test_PerformSplitOnlySelf() public {
        uint256 ruleId = _bobSplit();
        vm.expectRevert(HandlePayAutomation.OnlySelf.selector);
        automation.performSplit(ruleId, 100 * USDC_UNIT);
    }

    function test_PauseAll() public {
        uint256 r1 = _bobSplit();
        uint256 r2 = _bobSplit();
        vm.prank(bob);
        automation.pauseAll();
        assertEq(uint256(automation.getRule(r1).status), uint256(HandlePayAutomation.Status.PAUSED));
        assertEq(uint256(automation.getRule(r2).status), uint256(HandlePayAutomation.Status.PAUSED));
    }

    // ------------------------------------------------------- scheduled

    function _aliceWeekly(uint32 maxExec) internal returns (uint256 ruleId) {
        vm.startPrank(alice);
        ruleId = automation.createScheduledRule(
            "Weekly to carol", address(usdc), carol, bytes32(0), uint128(10 * USDC_UNIT), 7 days, uint64(block.timestamp), maxExec, uint128(100 * USDC_UNIT)
        );
        usdc.approve(address(automation), 100 * USDC_UNIT);
        vm.stopPrank();
    }

    function test_ScheduledPaysWhenDueOnly() public {
        uint256 ruleId = _aliceWeekly(0);
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);

        // A second tick in the same period must not pay again.
        vm.expectEmit(true, true, false, true, address(automation));
        emit ExecutionSkipped(ruleId, 0, "not due");
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);

        vm.warp(block.timestamp + 7 days);
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 20 * USDC_UNIT);
    }

    function test_ScheduledSkipsMissedPeriodsWithoutBurst() public {
        uint256 ruleId = _aliceWeekly(0);
        uint256 start = block.timestamp;
        vm.warp(start + 30 days); // ~4 missed weeks
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT, "pays once, not four times");
        assertEq(uint256(automation.getRule(ruleId).nextExecution), start + 35 days);
    }

    function test_ScheduledMaxExecutions() public {
        uint256 ruleId = _aliceWeekly(2);
        _callbackScheduled(ruleId);
        vm.warp(block.timestamp + 7 days);
        _callbackScheduled(ruleId);
        assertEq(uint256(automation.getRule(ruleId).status), uint256(HandlePayAutomation.Status.CANCELLED));
        vm.warp(block.timestamp + 7 days);
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 20 * USDC_UNIT);
    }

    function test_ScheduledRevertsBelowMinInterval() public {
        vm.prank(alice);
        vm.expectRevert(HandlePayAutomation.InvalidInterval.selector);
        automation.createScheduledRule("x", address(usdc), carol, bytes32(0), 1, 59, 0, 0, 1);
    }

    function test_ScheduledResumeDoesNotBackPay() public {
        uint256 ruleId = _aliceWeekly(0);
        vm.prank(alice);
        automation.pauseRule(ruleId);
        vm.warp(block.timestamp + 21 days);
        vm.prank(alice);
        automation.resumeRule(ruleId);
        _callbackScheduled(ruleId);
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);
    }

    function test_ScheduledRejectsUnauthorizedCaller() public {
        uint256 ruleId = _aliceWeekly(0);
        uint256[] memory ids = new uint256[](1);
        ids[0] = ruleId;
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, bob, callbackProxy));
        automation.executeScheduled(rvm, ids);
    }

    function test_RequiredAllowance() public {
        _bobSplit();
        assertEq(automation.requiredAllowance(bob, address(usdc)), 1000 * USDC_UNIT);
    }
}
