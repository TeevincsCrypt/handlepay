// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";
import {AbstractReactive} from "@reactive/src/base/AbstractReactive.sol";

/// @title HandlePayReactive
/// @notice Reactive contract (Reactive Omni) deployed on Reactive Network. It:
///           1. subscribes to `HandlePayRouter.PaymentSent` on the origin chain,
///           2. subscribes to `HandlePayAutomation.RuleSync` to keep a mirror of every user's rules,
///           3. subscribes to a Reactive Cron topic for scheduled payments,
///         evaluates the mirrored rules against each event, and requests callbacks through the
///         system contract, which Reactive delivers to `HandlePayAutomation` on the destination chain.
/// @dev The mirror is only a filter so callbacks are paid for only when a rule can match. The
///      destination contract re-validates every rule, cap and payment from its own storage, so a
///      stale mirror can never cause an unauthorized transfer.
///
///      Deployment order (Omni): deploy this contract → deploy HandlePayAutomation with this
///      contract's address as its immutable callback sender → call `setAutomation()` here.
contract HandlePayReactive is AbstractReactive {
    /// @dev Cron events are still emitted by the legacy system contract address.
    address internal constant LEGACY_SYSTEM = 0x0000000000000000000000000000000000fffFfF;

    uint256 public constant PAYMENT_SENT_TOPIC =
        uint256(keccak256("PaymentSent(uint256,address,address,address,uint256,bytes32,string)"));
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
    uint256 public immutable cronTopic;
    address public immutable owner;

    /// @notice HandlePayAutomation on the destination chain (set once, after it is deployed).
    address public automation;
    bool public cronEnabled;

    mapping(uint256 ruleId => MirrorRule) public rules;
    mapping(address ruleOwner => uint256[]) internal _splitRulesOf;
    uint256[] internal _scheduledRules;
    uint256 public tick;
    uint256 public scanCursor;

    event AutomationSet(address indexed automation);
    event CronSubscriptionChanged(bool enabled);
    event RuleMirrored(uint256 indexed ruleId, address indexed owner, uint8 kind, uint8 status, uint64 nextExecution);
    event SplitRequested(uint256 indexed ruleId, uint256 indexed paymentId, address indexed owner, uint256 amount);
    event ScheduleRequested(uint256 indexed tick, uint256 count);

    error OnlyOwner();
    error AutomationAlreadySet();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    constructor(uint256 originChainId_, uint256 destinationChainId_, address router_, uint256 cronTopic_) payable {
        originChainId = originChainId_;
        destinationChainId = destinationChainId_;
        router = router_;
        cronTopic = cronTopic_;
        owner = msg.sender;
        SYSTEM.subscribe(originChainId_, router_, PAYMENT_SENT_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    // ------------------------------------------------------------------ admin

    /// @notice Point callbacks at HandlePayAutomation, start mirroring its rules and start Cron.
    function setAutomation(address automation_) external onlyOwner {
        if (automation != address(0)) revert AutomationAlreadySet();
        if (automation_ == address(0)) revert ZeroAddress();
        automation = automation_;
        SYSTEM.subscribe(originChainId, automation_, RULE_SYNC_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        _setCron(true);
        emit AutomationSet(automation_);
    }

    /// @notice Cron ticks are billed even when nothing is due — switch them off when no schedules exist.
    function setCronSubscription(bool enabled) external onlyOwner {
        if (enabled == cronEnabled) return;
        if (enabled) _coverDebt();
        _setCron(enabled);
    }

    /// @notice Settle outstanding debt with the system contract from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }

    /// @notice Withdraw REACT not needed for operations.
    function withdraw(address payable to, uint256 amount) external onlyOwner {
        _pay(to, amount);
    }

    // ------------------------------------------------------------------ react

    /// @notice Called by the system contract for every subscribed log. Unmatched logs fall through.
    function react(LogRecord calldata log_) external onlySystem {
        if (log_.chainId == originChainId && log_.contractAddress == router && log_.topic0 == PAYMENT_SENT_TOPIC) {
            if (log_.opCode == 4) _onPayment(log_);
        } else if (
            log_.chainId == originChainId && log_.contractAddress == automation && log_.topic0 == RULE_SYNC_TOPIC
        ) {
            if (log_.opCode == 4) _onRuleSync(log_);
        } else if (log_.contractAddress == LEGACY_SYSTEM && log_.topic0 == cronTopic) {
            _onCron();
        }
    }

    // ------------------------------------------------------------------ views

    function splitRulesOf(address owner_) external view returns (uint256[] memory) {
        return _splitRulesOf[owner_];
    }

    function scheduledRules() external view returns (uint256[] memory) {
        return _scheduledRules;
    }

    // --------------------------------------------------------------- handlers

    function _onRuleSync(LogRecord calldata log_) internal {
        uint256 ruleId = log_.topic1;
        address ruleOwner = address(uint160(log_.topic2));
        uint8 kind = uint8(log_.topic3);
        (uint8 status, address token, uint256 minTrigger, uint256 nextExecution) =
            abi.decode(log_.data, (uint8, address, uint256, uint256));

        MirrorRule storage m = rules[ruleId];
        if (!m.known) {
            m.known = true;
            m.owner = ruleOwner;
            m.kind = kind;
            if (kind == KIND_SPLIT) _splitRulesOf[ruleOwner].push(ruleId);
            else if (kind == KIND_SCHEDULED) _scheduledRules.push(ruleId);
        }
        m.status = status;
        m.token = token;
        m.minTrigger = uint128(minTrigger);
        m.nextExecution = uint64(nextExecution);
        m.pendingUntilTick = 0; // destination answered: re-arm
        emit RuleMirrored(ruleId, ruleOwner, kind, status, uint64(nextExecution));
    }

    function _onPayment(LogRecord calldata log_) internal {
        if (automation == address(0)) return;
        uint256 paymentId = log_.topic1;
        address to = address(uint160(log_.topic3));
        (address token, uint256 amount,,) = abi.decode(log_.data, (address, uint256, bytes32, string));

        uint256[] storage ids = _splitRulesOf[to];
        for (uint256 i; i < ids.length; ++i) {
            MirrorRule storage m = rules[ids[i]];
            if (m.status != STATUS_ACTIVE || m.token != token || amount < m.minTrigger) continue;
            emit SplitRequested(ids[i], paymentId, to, amount);
            _requestCallback(
                SPLIT_CALLBACK_GAS,
                abi.encodeWithSignature("executeSplit(address,uint256,uint256)", address(0), ids[i], paymentId)
            );
        }
    }

    function _onCron() internal {
        uint256 t = ++tick;
        uint256 len = _scheduledRules.length;
        if (len == 0 || automation == address(0)) return;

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
        _requestCallback(
            SCHEDULE_CALLBACK_GAS, abi.encodeWithSignature("executeScheduled(address,uint256[])", address(0), batch)
        );
    }

    /// @dev The first payload argument is a placeholder: Reactive overwrites it with this contract's address.
    function _requestCallback(uint64 gasLimit, bytes memory payload) internal {
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: destinationChainId,
                recipient: automation,
                gasLimit: gasLimit,
                payload: payload
            })
        );
    }

    function _setCron(bool enabled) internal {
        if (enabled) {
            SYSTEM.subscribe(block.chainid, LEGACY_SYSTEM, cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        } else {
            SYSTEM.unsubscribe(block.chainid, LEGACY_SYSTEM, cronTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        }
        cronEnabled = enabled;
        emit CronSubscriptionChanged(enabled);
    }
}
