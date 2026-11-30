// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Vm} from "forge-std/Vm.sol";
import {HandlePayBase} from "./Base.t.sol";
import {HandlePayAutomation} from "../src/HandlePayAutomation.sol";
import {HandlePayReactive} from "../src/HandlePayReactive.sol";
import {IReactive} from "@reactive/src/interfaces/IReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {AbstractPayer} from "@reactive/src/base/AbstractPayer.sol";
import {MockSystemContract} from "./mocks/MockSystemContract.sol";

/// @notice Reactive Omni flow, end to end: origin event → react() (called by the system contract)
///         → requestCallbackV_1_0 → callback proxy delivers to HandlePayAutomation with the first
///         argument replaced by the reactive contract's address (as Reactive Network does).
contract HandlePayReactiveTest is HandlePayBase {
    address constant SYSTEM = 0x8888888888888888888888888888888888888888;
    address constant LEGACY_SYSTEM = 0x0000000000000000000000000000000000fffFfF;
    uint256 constant ORIGIN = 8453;
    uint256 constant REACTIVE_CHAIN = 1597;
    uint256 constant CRON_TOPIC = 0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70; // Cron100

    HandlePayReactive reactive;
    MockSystemContract sys;

    function setUp() public override {
        super.setUp();
        vm.etch(SYSTEM, address(new MockSystemContract()).code);
        sys = MockSystemContract(payable(SYSTEM));
        vm.chainId(REACTIVE_CHAIN);
        // Omni deployment order: reactive → automation (with reactive as callback sender) → setAutomation.
        reactive = new HandlePayReactive(ORIGIN, ORIGIN, address(router), CRON_TOPIC);
        automation = new HandlePayAutomation(payable(callbackProxy), address(reactive), address(this), router, address(usdc));
        reactive.setAutomation(address(automation));
    }

    // ------------------------------------------------------------ helpers

    function _record(Vm.Log memory l) internal pure returns (IReactive.LogRecord memory r) {
        r.chainId = ORIGIN;
        r.contractAddress = l.emitter;
        r.topic0 = uint256(l.topics[0]);
        if (l.topics.length > 1) r.topic1 = uint256(l.topics[1]);
        if (l.topics.length > 2) r.topic2 = uint256(l.topics[2]);
        if (l.topics.length > 3) r.topic3 = uint256(l.topics[3]);
        r.data = l.data;
        r.opCode = l.topics.length;
    }

    /// Feed every log of `topic` emitted by `emitter` into react(); return the callbacks requested.
    function _relay(Vm.Log[] memory logs, address emitter, bytes32 topic) internal returns (bytes[] memory payloads) {
        uint256 before = sys.callbackCount();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == emitter && logs[i].topics[0] == topic) {
                vm.prank(SYSTEM);
                reactive.react(_record(logs[i]));
            }
        }
        payloads = _newCallbacks(before);
    }

    function _newCallbacks(uint256 before) internal view returns (bytes[] memory payloads) {
        uint256 n = sys.callbackCount() - before;
        payloads = new bytes[](n);
        for (uint256 i; i < n; ++i) {
            ISystemContract.CallbackConfiguration_V_1_0 memory c = sys.callbackAt(before + i);
            assertEq(c.chainId, ORIGIN, "destination chain");
            assertEq(c.recipient, address(automation), "recipient");
            payloads[i] = c.payload;
        }
    }

    function _cron() internal returns (bytes[] memory) {
        IReactive.LogRecord memory r;
        r.chainId = REACTIVE_CHAIN;
        r.contractAddress = LEGACY_SYSTEM;
        r.topic0 = CRON_TOPIC;
        r.opCode = 1;
        r.data = abi.encode(block.number);
        uint256 before = sys.callbackCount();
        vm.prank(SYSTEM);
        reactive.react(r);
        return _newCallbacks(before);
    }

    /// Deliver like the callback proxy: overwrite arg #1 with the requesting reactive contract.
    function _deliver(bytes memory payload, address sender) internal {
        assembly { mstore(add(payload, 36), sender) }
        vm.prank(callbackProxy);
        (bool ok, bytes memory ret) = address(automation).call(payload);
        assertTrue(ok, string(ret));
    }

    function _splitRule(address owner, uint128 minTrigger) internal returns (uint256 ruleId, Vm.Log[] memory logs) {
        HandlePayAutomation.LegInput[] memory legs = new HandlePayAutomation.LegInput[](3);
        legs[0] = _leg(carol, 7000, 0);
        legs[1] = _leg(savings, 2000, 0);
        legs[2] = _leg(invest, 1000, 0);
        vm.recordLogs();
        vm.startPrank(owner);
        ruleId = automation.createSplitRule("split", address(usdc), minTrigger, uint128(1000 * USDC_UNIT), uint128(5000 * USDC_UNIT), 0, legs);
        usdc.approve(address(automation), 5000 * USDC_UNIT);
        vm.stopPrank();
        logs = vm.getRecordedLogs();
    }

    function _payLogs(address from, address to, uint256 amount) internal returns (Vm.Log[] memory) {
        vm.startPrank(from);
        usdc.approve(address(router), amount);
        vm.recordLogs();
        router.pay(address(usdc), to, amount, bytes32(0), "");
        vm.stopPrank();
        return vm.getRecordedLogs();
    }

    bytes32 syncTopic;
    bytes32 payTopic;

    function _topics() internal {
        syncTopic = bytes32(reactive.RULE_SYNC_TOPIC());
        payTopic = bytes32(reactive.PAYMENT_SENT_TOPIC());
    }

    // -------------------------------------------------------------- tests

    function test_SubscriptionsThroughSystemContract() public view {
        assertEq(sys.subCount(), 3);
        (uint256 c0, address a0, uint256 t0,,,, bool on0) = sys.subs(0);
        assertEq(c0, ORIGIN);
        assertEq(a0, address(router));
        assertEq(t0, reactive.PAYMENT_SENT_TOPIC());
        assertTrue(on0);
        (, address a1, uint256 t1,,,,) = sys.subs(1);
        assertEq(a1, address(automation));
        assertEq(t1, reactive.RULE_SYNC_TOPIC());
        (uint256 c2, address a2, uint256 t2,,,,) = sys.subs(2);
        assertEq(c2, REACTIVE_CHAIN);
        assertEq(a2, LEGACY_SYSTEM);
        assertEq(t2, CRON_TOPIC);
        assertTrue(reactive.cronEnabled());
    }

    function test_ReactOnlyFromSystem() public {
        IReactive.LogRecord memory r;
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM));
        reactive.react(r);
    }

    function test_SetAutomationOnlyOnceAndOnlyOwner() public {
        vm.prank(alice);
        vm.expectRevert(HandlePayReactive.OnlyOwner.selector);
        reactive.setAutomation(alice);
        vm.expectRevert(HandlePayReactive.AutomationAlreadySet.selector);
        reactive.setAutomation(alice);
    }

    function test_CronToggle() public {
        reactive.setCronSubscription(false);
        assertFalse(reactive.cronEnabled());
        (,,,,,, bool on) = sys.subs(2);
        assertFalse(on);
        reactive.setCronSubscription(true);
        assertTrue(reactive.cronEnabled());
    }

    function test_EndToEnd_SplitWorkflow() public {
        _topics();
        (uint256 ruleId, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        assertEq(_relay(ruleLogs, address(automation), syncTopic).length, 0);
        (address mOwner, uint8 kind, uint8 status, bool known,,,,) = reactive.rules(ruleId);
        assertEq(mOwner, bob);
        assertEq(uint256(kind), 1);
        assertEq(uint256(status), 1);
        assertTrue(known);

        bytes[] memory cbs = _relay(_payLogs(alice, bob, 100 * USDC_UNIT), address(router), payTopic);
        assertEq(cbs.length, 1);

        vm.recordLogs();
        _deliver(cbs[0], address(reactive));
        assertEq(usdc.balanceOf(carol), 70 * USDC_UNIT);
        assertEq(usdc.balanceOf(savings), 20 * USDC_UNIT);
        assertEq(usdc.balanceOf(invest), 10 * USDC_UNIT);
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
    }

    function test_CallbackFromAnotherReactiveContractRejected() public {
        _topics();
        (, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        _relay(ruleLogs, address(automation), syncTopic);
        bytes[] memory cbs = _relay(_payLogs(alice, bob, 100 * USDC_UNIT), address(router), payTopic);
        bytes memory payload = cbs[0];
        address impostor = makeAddr("some-other-reactive-contract");
        assembly { mstore(add(payload, 36), impostor) }
        vm.prank(callbackProxy);
        (bool ok,) = address(automation).call(payload);
        assertFalse(ok);
        assertEq(usdc.balanceOf(carol), 0);
    }

    function test_NoCallbackBelowTriggerOrWithoutRule() public {
        _topics();
        (, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        _relay(ruleLogs, address(automation), syncTopic);
        assertEq(_relay(_payLogs(alice, bob, 50 * USDC_UNIT), address(router), payTopic).length, 0, "below trigger");
        assertEq(_relay(_payLogs(alice, dave, 500 * USDC_UNIT), address(router), payTopic).length, 0, "no rule");
    }

    function test_UnrelatedLogFallsThroughWithoutRevert() public {
        IReactive.LogRecord memory r;
        r.chainId = ORIGIN;
        r.contractAddress = address(usdc);
        r.topic0 = uint256(keccak256("Transfer(address,address,uint256)"));
        r.opCode = 3;
        vm.prank(SYSTEM);
        reactive.react(r);
        assertEq(sys.callbackCount(), 0);
    }

    function test_PausedRuleStopsCallbacks() public {
        _topics();
        (uint256 ruleId, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        _relay(ruleLogs, address(automation), syncTopic);
        vm.recordLogs();
        vm.prank(bob);
        automation.pauseRule(ruleId);
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
        assertEq(_relay(_payLogs(alice, bob, 100 * USDC_UNIT), address(router), payTopic).length, 0);
    }

    function test_EndToEnd_ScheduledViaCron() public {
        _topics();
        vm.warp(1_800_000_000);
        vm.recordLogs();
        vm.startPrank(alice);
        uint256 ruleId = automation.createScheduledRule(
            "weekly", address(usdc), carol, bytes32(0), uint128(10 * USDC_UNIT), 7 days, uint64(block.timestamp + 1 hours), 0, uint128(100 * USDC_UNIT)
        );
        usdc.approve(address(automation), 100 * USDC_UNIT);
        vm.stopPrank();
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);

        assertEq(_cron().length, 0, "not due yet");
        vm.warp(block.timestamp + 1 hours);
        bytes[] memory cbs = _cron();
        assertEq(cbs.length, 1);
        assertEq(_cron().length, 0, "in flight");

        vm.recordLogs();
        _deliver(cbs[0], address(reactive));
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
        (,,,,,, uint64 next,) = reactive.rules(ruleId);
        assertEq(uint256(next), uint256(automation.getRule(ruleId).nextExecution));
        assertEq(_cron().length, 0, "next week not due");

        vm.warp(block.timestamp + 7 days);
        assertEq(_cron().length, 1);
    }

    function test_CronRetriesAfterLostCallback() public {
        _topics();
        vm.recordLogs();
        vm.prank(alice);
        automation.createScheduledRule("w", address(usdc), carol, bytes32(0), 1, 60, 0, 0, 10);
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
        assertEq(_cron().length, 1);
        for (uint256 i; i < reactive.RETRY_TICKS(); ++i) assertEq(_cron().length, 0);
        assertEq(_cron().length, 1, "retry after RETRY_TICKS without a RuleSync");
    }

    function test_FundingAndWithdraw() public {
        vm.deal(address(reactive), 1 ether);
        reactive.coverDebt(); // no debt in the mock: no-op
        reactive.withdraw(payable(dave), 0.4 ether);
        assertEq(dave.balance, 0.4 ether);
        vm.prank(alice);
        vm.expectRevert(HandlePayReactive.OnlyOwner.selector);
        reactive.withdraw(payable(alice), 1);
    }
}
