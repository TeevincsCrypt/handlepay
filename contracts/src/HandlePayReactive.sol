// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AbstractReactive} from "reactive-lib/abstract-base/AbstractReactive.sol";

/// @title HandlePayReactive
/// @notice Reactive contract deployed on Reactive Network (Lasna). It:
///           1. subscribes to `HandlePayRouter.PaymentSent` on the origin chain,
///           2. subscribes to `HandlePayAutomation.RuleSync` to keep an up-to-date mirror
///              of every user's rules inside its ReVM state,
///           3. subscribes to a Reactive system Cron topic for scheduled payments,
///         evaluates the mirrored rules against each event, and emits `Callback`s that
///         Reactive delivers to `HandlePayAutomation` on the destination chain.
/// @dev The mirror is only a filter (so callbacks are paid for only when a rule can match).
///      The destination contract re-validates every rule, cap and payment from its own
///      storage, so a stale mirror can never cause an unauthorized transfer.
contract HandlePayReactive is AbstractReactive {
    // keccak256("PaymentSent(uint256,address,address,address,uint256,bytes32,string)")
    uint256 public constant PAYMENT_SENT_TOPIC =
        uint256(keccak256("PaymentSent(uint256,address,address,address,uint256,bytes32,string)"));
    // keccak256("RuleSync(uint256,address,uint8,uint8,address,uint256,uint256)")
    uint256 public constant RULE_SYNC_TOPIC =
        uint256(keccak256("RuleSync(uint256,address,uint8,uint8,address,uint256,uint256)"));

    uint64 public constant SPLIT_CALLBACK_GAS = 900_000;
    uint64 public constant SCHEDULE_CALLBACK_GAS = 1_500_000;
    uint256 public constant MAX_BATCH = 8;
    uint256 public constant MAX_SCAN = 64;
    /// @dev Cron ticks to wait for the destination's RuleSync before re-requesting a schedule.
    uint256 public constant RETRY_TICKS = 5;

    uint8 internal constant KIND_SPLIT = 1;
    uint8 internal constant KIND_SCHEDULED = 2;
    uint8 internal constant STATUS_ACTIVE = 1;

    struct MirrorRule {
        address owner;
        uint8 kind;
        uint8 status;
        bool known;
        address token;
        uint128 minTrigger;
        uint64 nextExecution;
        uint64 pendingUntilTick;
    }

    uint256 public immutable originChainId;
    uint256 public immutable destinationChainId;
    address public immutable router;
    address public immutable automation;
    uint256 public immutable cronTopic;
    address public immutable deployer;

    // ---- ReVM state (mutated only inside react()) ----
    mapping(uint256 ruleId => MirrorRule) public rules;
    mapping(address owner => uint256[]) internal _splitRulesOf;
    uint256[] internal _scheduledRules;
    uint256 public tick;
    uint256 public scanCursor;

    event RuleMirrored(uint256 indexed ruleId, address indexed owner, uint8 kind, uint8 status, uint64 nextExecution);
    event SplitRequested(uint256 indexed ruleId, uint256 indexed paymentId, address indexed owner, uint256 amount);
    event ScheduleRequested(uint256 indexed tick, uint256 count);

    error OnlyDeployer();

    constructor(
        uint256 originChainId_,
        uint256 destinationChainId_,
        address router_,
        address automation_,
        uint256 cronTopic_
    ) payable {
        originChainId = originChainId_;
        destinationChainId = destinationChainId_;
        router = router_;
        automation = automation_;
        cronTopic = cronTopic_;
        deployer = msg.sender;

        if (!vm) {
            service.subscribe(originChainId_, router_, PAYMENT_SENT_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
            service.subscribe(originChainId_, automation_, RULE_SYNC_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
            service.subscribe(block.chainid, address(service), cronTopic_, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
    }

    // ------------------------------------------------ Reactive Network admin

    /// @notice Stop/start listening to Cron ticks (saves REACT when no schedules are needed).
    function setCronSubscription(bool enabled) external rnOnly {
        if (msg.sender != deployer) revert OnlyDeployer();
        if (enabled) {
            service.subscribe(block.chainid, address(service), cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        } else {
            service.unsubscribe(block.chainid, address(service), cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
    }

    // ------------------------------------------------------------- react

    function react(LogRecord calldata log) external vmOnly {
        if (log.chain_id == originChainId && log._contract == automation && log.topic_0 == RULE_SYNC_TOPIC) {
            _onRuleSync(log);
        } else if (log.chain_id == originChainId && log._contract == router && log.topic_0 == PAYMENT_SENT_TOPIC) {
            _onPayment(log);
        } else if (log._contract == address(SERVICE_ADDR) && log.topic_0 == cronTopic) {
            _onCron();
        }
    }

    // ------------------------------------------------------------- views

    function splitRulesOf(address owner) external view returns (uint256[] memory) {
        return _splitRulesOf[owner];
    }

    function scheduledRules() external view returns (uint256[] memory) {
        return _scheduledRules;
    }

    // ---------------------------------------------------------- handlers

    function _onRuleSync(LogRecord calldata log) internal {
        uint256 ruleId = log.topic_1;
        address owner = address(uint160(log.topic_2));
        uint8 kind = uint8(log.topic_3);
        (uint8 status, address token, uint256 minTrigger, uint256 nextExecution) =
            abi.decode(log.data, (uint8, address, uint256, uint256));

        MirrorRule storage m = rules[ruleId];
        if (!m.known) {
            m.known = true;
            m.owner = owner;
            m.kind = kind;
            if (kind == KIND_SPLIT) _splitRulesOf[owner].push(ruleId);
            else if (kind == KIND_SCHEDULED) _scheduledRules.push(ruleId);
        }
        m.status = status;
        m.token = token;
        m.minTrigger = uint128(minTrigger);
        m.nextExecution = uint64(nextExecution);
        m.pendingUntilTick = 0; // destination answered: re-arm
        emit RuleMirrored(ruleId, owner, kind, status, uint64(nextExecution));
    }

    function _onPayment(LogRecord calldata log) internal {
        uint256 paymentId = log.topic_1;
        address to = address(uint160(log.topic_3));
        (address token, uint256 amount,,) = abi.decode(log.data, (address, uint256, bytes32, string));

        uint256[] storage ids = _splitRulesOf[to];
        for (uint256 i; i < ids.length; ++i) {
            MirrorRule storage m = rules[ids[i]];
            if (m.status != STATUS_ACTIVE || m.token != token || amount < m.minTrigger) continue;
            emit SplitRequested(ids[i], paymentId, to, amount);
            emit Callback(
                destinationChainId,
                automation,
                SPLIT_CALLBACK_GAS,
                abi.encodeWithSignature("executeSplit(address,uint256,uint256)", address(0), ids[i], paymentId)
            );
        }
    }

    function _onCron() internal {
        uint256 t = ++tick;
        uint256 len = _scheduledRules.length;
        if (len == 0) return;

        uint256[] memory batch = new uint256[](MAX_BATCH);
        uint256 count;
        uint256 scan = len < MAX_SCAN ? len : MAX_SCAN;
        uint256 cursor = scanCursor % len;
        for (uint256 i; i < scan && count < MAX_BATCH; ++i) {
            uint256 id = _scheduledRules[(cursor + i) % len];
            MirrorRule storage m = rules[id];
            if (m.status != STATUS_ACTIVE) continue;
            if (m.nextExecution > block.timestamp) continue;
            if (m.pendingUntilTick >= t) continue;
            m.pendingUntilTick = uint64(t + RETRY_TICKS);
            batch[count++] = id;
        }
        scanCursor = cursor + scan;
        if (count == 0) return;

        assembly { mstore(batch, count) } // shrink to `count`
        emit ScheduleRequested(t, count);
        emit Callback(
            destinationChainId,
            automation,
            SCHEDULE_CALLBACK_GAS,
            abi.encodeWithSignature("executeScheduled(address,uint256[])", address(0), batch)
        );
    }
}
