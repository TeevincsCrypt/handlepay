// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {HandlePayBase} from "./Base.t.sol";
import {HandlePayAutomation} from "../src/HandlePayAutomation.sol";
import {HandlePayReactive} from "../src/HandlePayReactive.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {MockSystemContract} from "./mocks/MockSystemContract.sol";

/// @notice Tests the reactive contract's ReVM logic and an end-to-end
///         origin event → react() → Callback → destination flow, with the Callback
///         payload delivered exactly as Reactive does (first argument replaced by ReVM ID).
contract HandlePayReactiveTest is HandlePayBase {
    address constant SYSTEM = 0x0000000000000000000000000000000000fffFfF;
    uint256 constant ORIGIN = 11155111;
    uint256 constant CRON_TOPIC = 0x04463f7c1651e6b9774d7f85c85bb94654e3c46ca79b0c16fb16d4183307b687; // Cron10
    bytes32 constant CALLBACK_SIG = keccak256("Callback(uint256,address,uint64,bytes)");

    HandlePayReactive reactive;

    function setUp() public override {
        super.setUp();
        vm.chainId(ORIGIN);
        // No code at the system address => the contract detects it is running inside a ReVM.
        reactive = new HandlePayReactive(ORIGIN, ORIGIN, address(router), address(automation), CRON_TOPIC);
    }

    // ------------------------------------------------------------ helpers

    function _record(Vm.Log memory l) internal pure returns (IReactive.LogRecord memory r) {
        r.chain_id = ORIGIN;
        r._contract = l.emitter;
        r.topic_0 = uint256(l.topics[0]);
        if (l.topics.length > 1) r.topic_1 = uint256(l.topics[1]);
        if (l.topics.length > 2) r.topic_2 = uint256(l.topics[2]);
        if (l.topics.length > 3) r.topic_3 = uint256(l.topics[3]);
        r.data = l.data;
    }

    /// Feed every log of `topic` emitted by `emitter` into react(); return all Callback payloads.
    function _relay(Vm.Log[] memory logs, address emitter, bytes32 topic) internal returns (bytes[] memory payloads) {
        vm.recordLogs();
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == emitter && logs[i].topics[0] == topic) reactive.react(_record(logs[i]));
        }
        Vm.Log[] memory out = vm.getRecordedLogs();
        uint256 n;
        for (uint256 i; i < out.length; ++i) if (out[i].topics[0] == CALLBACK_SIG) n++;
        payloads = new bytes[](n);
        n = 0;
        for (uint256 i; i < out.length; ++i) {
            if (out[i].topics[0] != CALLBACK_SIG) continue;
            assertEq(uint256(out[i].topics[1]), ORIGIN, "destination chain");
            assertEq(address(uint160(uint256(out[i].topics[2]))), address(automation), "destination contract");
            payloads[n++] = abi.decode(out[i].data, (bytes));
        }
    }

    function _cron() internal returns (bytes[] memory payloads) {
        IReactive.LogRecord memory r;
        r.chain_id = 5318007;
        r._contract = SYSTEM;
        r.topic_0 = CRON_TOPIC;
        vm.recordLogs();
        reactive.react(r);
        Vm.Log[] memory out = vm.getRecordedLogs();
        uint256 n;
        for (uint256 i; i < out.length; ++i) if (out[i].topics[0] == CALLBACK_SIG) n++;
        payloads = new bytes[](n);
        n = 0;
        for (uint256 i; i < out.length; ++i) {
            if (out[i].topics[0] == CALLBACK_SIG) payloads[n++] = abi.decode(out[i].data, (bytes));
        }
    }

    /// Deliver like the Reactive callback proxy: overwrite arg #1 with the ReVM ID.
    function _deliver(bytes memory payload, address rvmId) internal {
        assembly { mstore(add(payload, 36), rvmId) }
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

    // -------------------------------------------------------------- tests

    function test_SubscribesOnReactiveNetworkInstance() public {
        MockSystemContract mock = new MockSystemContract();
        vm.etch(SYSTEM, address(mock).code);
        vm.chainId(5318007);
        HandlePayReactive rn = new HandlePayReactive(ORIGIN, ORIGIN, address(router), address(automation), CRON_TOPIC);
        MockSystemContract sys = MockSystemContract(payable(SYSTEM));
        assertEq(sys.subCount(), 3);
        (uint256 c0, address a0, uint256 t0,,,) = sys.subs(0);
        assertEq(c0, ORIGIN);
        assertEq(a0, address(router));
        assertEq(t0, rn.PAYMENT_SENT_TOPIC());
        (, address a1, uint256 t1,,,) = sys.subs(1);
        assertEq(a1, address(automation));
        assertEq(t1, rn.RULE_SYNC_TOPIC());
        (uint256 c2, address a2, uint256 t2,,,) = sys.subs(2);
        assertEq(c2, 5318007);
        assertEq(a2, SYSTEM);
        assertEq(t2, CRON_TOPIC);
        // react() must refuse to run outside the ReVM.
        IReactive.LogRecord memory r;
        vm.expectRevert(bytes("VM only"));
        rn.react(r);
    }

    function test_TopicsMatchEventSignatures() public view {
        assertEq(reactive.PAYMENT_SENT_TOPIC(), uint256(keccak256("PaymentSent(uint256,address,address,address,uint256,bytes32,string)")));
        assertEq(reactive.RULE_SYNC_TOPIC(), uint256(keccak256("RuleSync(uint256,address,uint8,uint8,address,uint256,uint256)")));
    }

    function test_EndToEnd_SplitWorkflow() public {
        // 1. bob creates a 70/20/10 split rule (origin: RuleSync) → mirrored in ReVM.
        (uint256 ruleId, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        bytes[] memory none = _relay(ruleLogs, address(automation), bytes32(reactive.RULE_SYNC_TOPIC()));
        assertEq(none.length, 0);
        (address mOwner, uint8 kind, uint8 status, bool known,,,,) = reactive.rules(ruleId);
        assertEq(mOwner, bob);
        assertEq(uint256(kind), 1);
        assertEq(uint256(status), 1);
        assertTrue(known);

        // 2. alice pays bob 100 USDC through HandlePay (origin: PaymentSent).
        Vm.Log[] memory payLogs = _payLogs(alice, bob, 100 * USDC_UNIT);

        // 3. Reactive evaluates the rule and emits exactly one Callback.
        bytes[] memory cbs = _relay(payLogs, address(router), bytes32(reactive.PAYMENT_SENT_TOPIC()));
        assertEq(cbs.length, 1);

        // 4. Callback proxy delivers it to the destination with the ReVM ID.
        vm.recordLogs();
        _deliver(cbs[0], address(this));
        assertEq(usdc.balanceOf(carol), 70 * USDC_UNIT);
        assertEq(usdc.balanceOf(savings), 20 * USDC_UNIT);
        assertEq(usdc.balanceOf(invest), 10 * USDC_UNIT);

        // 5. Destination emits RuleSync which flows back into the mirror.
        _relay(vm.getRecordedLogs(), address(automation), bytes32(reactive.RULE_SYNC_TOPIC()));
    }

    function test_CallbackWithForeignRvmIdRejected() public {
        (, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        _relay(ruleLogs, address(automation), bytes32(reactive.RULE_SYNC_TOPIC()));
        bytes[] memory cbs = _relay(_payLogs(alice, bob, 100 * USDC_UNIT), address(router), bytes32(reactive.PAYMENT_SENT_TOPIC()));
        bytes memory payload = cbs[0];
        address attackerRvm = makeAddr("attacker-rvm");
        assembly { mstore(add(payload, 36), attackerRvm) }
        vm.prank(callbackProxy);
        (bool ok,) = address(automation).call(payload);
        assertFalse(ok);
        assertEq(usdc.balanceOf(carol), 0);
    }

    function test_NoCallbackBelowTriggerOrWithoutRule() public {
        (, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        _relay(ruleLogs, address(automation), bytes32(reactive.RULE_SYNC_TOPIC()));
        bytes32 topic = bytes32(reactive.PAYMENT_SENT_TOPIC());
        assertEq(_relay(_payLogs(alice, bob, 50 * USDC_UNIT), address(router), topic).length, 0, "below trigger");
        assertEq(_relay(_payLogs(alice, dave, 500 * USDC_UNIT), address(router), topic).length, 0, "no rule");
    }

    function test_PausedRuleStopsCallbacks() public {
        (uint256 ruleId, Vm.Log[] memory ruleLogs) = _splitRule(bob, uint128(100 * USDC_UNIT));
        bytes32 syncTopic = bytes32(reactive.RULE_SYNC_TOPIC());
        _relay(ruleLogs, address(automation), syncTopic);
        vm.recordLogs();
        vm.prank(bob);
        automation.pauseRule(ruleId);
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
        assertEq(_relay(_payLogs(alice, bob, 100 * USDC_UNIT), address(router), bytes32(reactive.PAYMENT_SENT_TOPIC())).length, 0);
    }

    function test_EndToEnd_ScheduledViaCron() public {
        vm.warp(1_800_000_000);
        bytes32 syncTopic = bytes32(reactive.RULE_SYNC_TOPIC());
        vm.recordLogs();
        vm.startPrank(alice);
        uint256 ruleId = automation.createScheduledRule(
            "weekly", address(usdc), carol, bytes32(0), uint128(10 * USDC_UNIT), 7 days, uint64(block.timestamp + 1 hours), 0, uint128(100 * USDC_UNIT)
        );
        usdc.approve(address(automation), 100 * USDC_UNIT);
        vm.stopPrank();
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);

        // Not due yet: cron tick emits nothing.
        assertEq(_cron().length, 0);

        vm.warp(block.timestamp + 1 hours);
        bytes[] memory cbs = _cron();
        assertEq(cbs.length, 1);
        // While in flight, further ticks do not re-request.
        assertEq(_cron().length, 0);

        vm.recordLogs();
        _deliver(cbs[0], address(this));
        assertEq(usdc.balanceOf(carol), 10 * USDC_UNIT);
        // Destination's RuleSync re-arms the mirror with the authoritative next execution.
        _relay(vm.getRecordedLogs(), address(automation), syncTopic);
        (,,,,,, uint64 next,) = reactive.rules(ruleId);
        assertEq(uint256(next), uint256(automation.getRule(ruleId).nextExecution));
        assertEq(_cron().length, 0, "next week not due");

        vm.warp(block.timestamp + 7 days);
        assertEq(_cron().length, 1);
    }

    function test_CronRetriesAfterLostCallback() public {
        vm.recordLogs();
        vm.prank(alice);
        automation.createScheduledRule("w", address(usdc), carol, bytes32(0), 1, 60, 0, 0, 10);
        _relay(vm.getRecordedLogs(), address(automation), bytes32(reactive.RULE_SYNC_TOPIC()));
        assertEq(_cron().length, 1);
        for (uint256 i; i < reactive.RETRY_TICKS(); ++i) assertEq(_cron().length, 0);
        assertEq(_cron().length, 1, "retry after RETRY_TICKS without a RuleSync");
    }
}
