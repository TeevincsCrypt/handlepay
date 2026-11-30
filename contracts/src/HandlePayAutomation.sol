// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AbstractCallback} from "@reactive/src/base/AbstractCallback.sol";
import {IPayable} from "@reactive/src/interfaces/IPayable.sol";
import {HandlePayRouter} from "./HandlePayRouter.sol";

/// @title HandlePayAutomation
/// @notice Stores user-authorized payment rules and executes them when Reactive Network
///         delivers an authenticated callback. This is the DESTINATION contract.
///
///         Rule kinds:
///           • SPLIT      — "whenever I receive ≥ X USDC via HandlePay, send 70/20/10 %" or
///                          "send 20 USDC to alice". Triggered by `HandlePayRouter.PaymentSent`.
///           • SCHEDULED  — "send 10 USDC to alice every week". Triggered by Reactive's
///                          native Cron events; due-ness is enforced here with block.timestamp.
///
/// @dev Funding model: a capped ERC-20 allowance from the rule owner to this contract. Funds
///      stay in the user's wallet until a rule executes. Every execution is bounded on-chain by
///      the rule's per-execution cap, lifetime cap, optional max execution count and the owner's
///      optional daily limit. The AI assistant and backend can only *propose* rules — creating,
///      pausing and cancelling requires a transaction from the owner's wallet.
contract HandlePayAutomation is AbstractCallback, Ownable2Step, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    enum Kind {
        NONE,
        SPLIT,
        SCHEDULED
    }

    enum Status {
        NONE,
        ACTIVE,
        PAUSED,
        CANCELLED
    }

    struct Leg {
        address recipient;
        uint16 bps; // share of the incoming amount (SPLIT only); 0 if fixed
        uint128 fixedAmount; // fixed token amount; 0 if bps
        bytes32 identityId; // informational: the handle the user chose (0 for raw wallet)
    }

    struct Rule {
        address owner;
        Kind kind;
        Status status;
        address token;
        uint128 minTrigger; // SPLIT: minimum incoming amount that triggers the rule
        uint128 maxPerExecution;
        uint128 maxTotal;
        uint128 totalExecuted;
        uint32 executions;
        uint32 maxExecutions; // 0 = unlimited (bounded by maxTotal)
        uint64 interval; // SCHEDULED: seconds between payments
        uint64 nextExecution; // SCHEDULED: unix time of next due payment
        uint64 lastExecuted;
        uint64 createdAt;
        string name;
    }

    struct LegInput {
        address recipient;
        uint16 bps;
        uint128 fixedAmount;
        bytes32 identityId;
    }

    uint256 public constant MAX_LEGS = 5;
    uint256 public constant MAX_RULES_PER_OWNER = 25;
    uint256 public constant MAX_SCHEDULED_BATCH = 8;
    uint64 public constant MIN_INTERVAL = 60;
    uint16 public constant BPS = 10_000;

    HandlePayRouter public immutable router;

    mapping(address token => bool) public supportedTokens;
    mapping(uint256 ruleId => Rule) private _rules;
    mapping(uint256 ruleId => Leg[]) private _legs;
    mapping(address owner => uint256[]) private _ownerRules;
    /// @dev keccak256(ruleId, paymentId) => processed. Prevents duplicate split execution.
    mapping(bytes32 => bool) public processed;
    mapping(address owner => uint256) public dailyLimit; // 0 = no additional limit
    /// @notice Platform-wide cap on a single execution (beta guard rail). 0 = no cap.
    uint256 public platformMaxPerExecution;
    mapping(address owner => mapping(uint256 day => uint256)) public spentOnDay;
    uint256 public ruleCount;

    // ------------------------------------------------------------------ events

    event TokenSupportUpdated(address indexed token, bool supported);
    event DailyLimitUpdated(address indexed owner, uint256 limit);
    event PlatformMaxPerExecutionUpdated(uint256 limit);
    event RuleCreated(uint256 indexed ruleId, address indexed owner, Kind kind, string name);
    event RuleStatusChanged(uint256 indexed ruleId, address indexed owner, Status status);
    /// @notice Mirror event consumed by the reactive contract to keep its ReVM view in sync.
    event RuleSync(
        uint256 indexed ruleId,
        address indexed owner,
        uint8 indexed kind,
        uint8 status,
        address token,
        uint256 minTrigger,
        uint256 nextExecution
    );
    event SplitExecuted(
        uint256 indexed ruleId, uint256 indexed paymentId, address indexed owner, uint256 incomingAmount, uint256 total
    );
    event ScheduledExecuted(uint256 indexed ruleId, address indexed owner, uint256 amount, uint256 nextExecution);
    event LegPaid(uint256 indexed ruleId, address indexed recipient, uint256 amount);
    event ExecutionFailed(uint256 indexed ruleId, uint256 indexed paymentId, string reason);
    event ExecutionSkipped(uint256 indexed ruleId, uint256 indexed paymentId, string reason);

    // ------------------------------------------------------------------ errors

    error UnsupportedToken();
    error InvalidLegs();
    error InvalidRecipient();
    error InvalidAmount();
    error InvalidInterval();
    error InvalidCaps();
    error TooManyRules();
    error NotRuleOwner();
    error InvalidStatusTransition();
    error OnlySelf();
    error NameTooLong();
    error ExceedsPlatformLimit();

    /// @param callbackProxy Reactive callback proxy on this chain (bills callbacks, sole caller of callbacks).
    /// @param reactiveSender The HandlePayReactive contract on Reactive Network — the only reactive contract
    ///        whose callbacks are accepted. Immutable: deploy HandlePayReactive first.
    constructor(
        address payable callbackProxy,
        address reactiveSender,
        address initialOwner,
        HandlePayRouter router_,
        address usdc
    )
        payable
        AbstractCallback(IPayable(callbackProxy), reactiveSender)
        Ownable(initialOwner)
    {
        router = router_;
        supportedTokens[usdc] = true;
        emit TokenSupportUpdated(usdc, true);
    }

    // ------------------------------------------------------------------- admin

    function setTokenSupport(address token, bool supported) external onlyOwner {
        supportedTokens[token] = supported;
        emit TokenSupportUpdated(token, supported);
    }

    /// @notice Beta guard rail: no rule may move more than `limit` per execution (0 disables).
    function setPlatformMaxPerExecution(uint256 limit) external onlyOwner {
        platformMaxPerExecution = limit;
        emit PlatformMaxPerExecutionUpdated(limit);
    }

    /// @notice Emergency stop: blocks new rules, resumes and all callback executions.
    ///         Users can still pause and cancel their own rules while paused.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Settle any outstanding callback debt with the callback proxy from this contract's balance.
    function coverDebt() external {
        _coverDebt();
    }

    /// @notice Withdraw native balance not needed for callback debt (deployer housekeeping).
    function withdrawNative(address payable to, uint256 amount) external onlyOwner {
        _pay(to, amount);
    }

    // ---------------------------------------------------------- user: limits

    /// @notice Optional global daily cap (in token units) across all of your automations.
    function setDailyLimit(uint256 limit) external {
        dailyLimit[msg.sender] = limit;
        emit DailyLimitUpdated(msg.sender, limit);
    }

    // ------------------------------------------------------- user: rule CRUD

    function createSplitRule(
        string calldata name,
        address token,
        uint128 minTrigger,
        uint128 maxPerExecution,
        uint128 maxTotal,
        uint32 maxExecutions,
        LegInput[] calldata legs
    ) external whenNotPaused returns (uint256 ruleId) {
        if (!supportedTokens[token]) revert UnsupportedToken();
        _checkPlatformLimit(maxPerExecution);
        if (legs.length == 0 || legs.length > MAX_LEGS) revert InvalidLegs();
        if (minTrigger == 0) revert InvalidAmount();
        if (maxPerExecution == 0 || maxTotal < maxPerExecution) revert InvalidCaps();

        uint256 totalBps;
        uint256 totalFixed;
        for (uint256 i; i < legs.length; ++i) {
            LegInput calldata l = legs[i];
            if (l.recipient == address(0) || l.recipient == msg.sender || l.recipient == address(this)) {
                revert InvalidRecipient();
            }
            // Exactly one of bps / fixedAmount.
            if ((l.bps == 0) == (l.fixedAmount == 0)) revert InvalidLegs();
            totalBps += l.bps;
            totalFixed += l.fixedAmount;
        }
        if (totalBps > BPS) revert InvalidLegs();
        // Fixed legs must be payable out of the smallest triggering payment.
        if (totalFixed > minTrigger) revert InvalidLegs();

        ruleId = _newRule(name, Kind.SPLIT, token, maxPerExecution, maxTotal, maxExecutions);
        Rule storage r = _rules[ruleId];
        r.minTrigger = minTrigger;
        for (uint256 i; i < legs.length; ++i) {
            _legs[ruleId].push(Leg(legs[i].recipient, legs[i].bps, legs[i].fixedAmount, legs[i].identityId));
        }
        _emitSync(ruleId);
    }

    function createScheduledRule(
        string calldata name,
        address token,
        address recipient,
        bytes32 identityId,
        uint128 amount,
        uint64 interval,
        uint64 firstExecution,
        uint32 maxExecutions,
        uint128 maxTotal
    ) external whenNotPaused returns (uint256 ruleId) {
        if (!supportedTokens[token]) revert UnsupportedToken();
        _checkPlatformLimit(amount);
        if (recipient == address(0) || recipient == msg.sender || recipient == address(this)) {
            revert InvalidRecipient();
        }
        if (amount == 0) revert InvalidAmount();
        if (interval < MIN_INTERVAL) revert InvalidInterval();
        if (maxTotal < amount) revert InvalidCaps();

        ruleId = _newRule(name, Kind.SCHEDULED, token, amount, maxTotal, maxExecutions);
        Rule storage r = _rules[ruleId];
        r.interval = interval;
        r.nextExecution = firstExecution < block.timestamp ? uint64(block.timestamp) : firstExecution;
        _legs[ruleId].push(Leg(recipient, 0, amount, identityId));
        _emitSync(ruleId);
    }

    function pauseRule(uint256 ruleId) external {
        Rule storage r = _ownedRule(ruleId);
        if (r.status != Status.ACTIVE) revert InvalidStatusTransition();
        r.status = Status.PAUSED;
        emit RuleStatusChanged(ruleId, msg.sender, Status.PAUSED);
        _emitSync(ruleId);
    }

    function resumeRule(uint256 ruleId) external whenNotPaused {
        Rule storage r = _ownedRule(ruleId);
        if (r.status != Status.PAUSED) revert InvalidStatusTransition();
        r.status = Status.ACTIVE;
        if (r.kind == Kind.SCHEDULED && r.nextExecution < block.timestamp) {
            r.nextExecution = uint64(block.timestamp); // no back-payments for paused periods
        }
        emit RuleStatusChanged(ruleId, msg.sender, Status.ACTIVE);
        _emitSync(ruleId);
    }

    function cancelRule(uint256 ruleId) external {
        Rule storage r = _ownedRule(ruleId);
        if (r.status == Status.CANCELLED) revert InvalidStatusTransition();
        r.status = Status.CANCELLED;
        emit RuleStatusChanged(ruleId, msg.sender, Status.CANCELLED);
        _emitSync(ruleId);
    }

    /// @notice Emergency stop: pause every active rule you own.
    function pauseAll() external {
        uint256[] storage ids = _ownerRules[msg.sender];
        for (uint256 i; i < ids.length; ++i) {
            Rule storage r = _rules[ids[i]];
            if (r.status == Status.ACTIVE) {
                r.status = Status.PAUSED;
                emit RuleStatusChanged(ids[i], msg.sender, Status.PAUSED);
                _emitSync(ids[i]);
            }
        }
    }

    // ------------------------------------------------- Reactive callbacks

    /// @notice Callback from Reactive Network after a `PaymentSent` origin event matched a
    ///         split rule in the reactive contract's ReVM. Re-validates everything on-chain.
    /// @param reactiveSender Overwritten by Reactive Network with the address of the reactive
    ///        contract that requested the callback; must be HandlePayReactive.
    function executeSplit(address reactiveSender, uint256 ruleId, uint256 paymentId)
        external
        onlyServiceProvider
        onlyCallbackSender(reactiveSender)
        nonReentrant
        whenNotPaused
    {
        bytes32 key = keccak256(abi.encode(ruleId, paymentId));
        if (processed[key]) {
            emit ExecutionSkipped(ruleId, paymentId, "duplicate");
            return;
        }

        Rule storage r = _rules[ruleId];
        HandlePayRouter.Payment memory p = router.getPayment(paymentId);

        string memory reason = _splitPrecheck(r, p);
        if (bytes(reason).length != 0) {
            emit ExecutionSkipped(ruleId, paymentId, reason);
            return;
        }
        processed[key] = true;

        try this.performSplit(ruleId, p.amount) returns (uint256 total) {
            emit SplitExecuted(ruleId, paymentId, r.owner, p.amount, total);
        } catch Error(string memory err) {
            emit ExecutionFailed(ruleId, paymentId, err);
        } catch {
            emit ExecutionFailed(ruleId, paymentId, "transfer failed (allowance or balance)");
        }
        _emitSync(ruleId);
    }

    /// @notice Callback from Reactive Network on a Cron tick. Executes the rules that are due.
    function executeScheduled(address reactiveSender, uint256[] calldata ruleIds)
        external
        onlyServiceProvider
        onlyCallbackSender(reactiveSender)
        nonReentrant
        whenNotPaused
    {
        uint256 n = ruleIds.length > MAX_SCHEDULED_BATCH ? MAX_SCHEDULED_BATCH : ruleIds.length;
        for (uint256 i; i < n; ++i) {
            uint256 id = ruleIds[i];
            Rule storage r = _rules[id];
            if (r.kind != Kind.SCHEDULED) continue;
            if (r.status != Status.ACTIVE) {
                emit ExecutionSkipped(id, 0, "inactive");
                _emitSync(id);
                continue;
            }
            if (block.timestamp < r.nextExecution) {
                emit ExecutionSkipped(id, 0, "not due");
                _emitSync(id);
                continue;
            }
            // Advance schedule first (missed periods are skipped, never paid in a burst).
            uint64 missed = uint64((block.timestamp - r.nextExecution) / r.interval);
            r.nextExecution += (missed + 1) * r.interval;

            try this.performScheduled(id) returns (uint256 amount) {
                emit ScheduledExecuted(id, r.owner, amount, r.nextExecution);
            } catch Error(string memory err) {
                emit ExecutionFailed(id, 0, err);
            } catch {
                emit ExecutionFailed(id, 0, "transfer failed (allowance or balance)");
            }
            _emitSync(id);
        }
    }

    /// @dev Atomic leg execution. External so a failure rolls back every leg (no partial split).
    function performSplit(uint256 ruleId, uint256 incoming) external returns (uint256 total) {
        if (msg.sender != address(this)) revert OnlySelf();
        Rule storage r = _rules[ruleId];
        Leg[] storage legs = _legs[ruleId];
        uint256[] memory amounts = new uint256[](legs.length);
        for (uint256 i; i < legs.length; ++i) {
            amounts[i] = legs[i].fixedAmount != 0 ? legs[i].fixedAmount : (incoming * legs[i].bps) / BPS;
            total += amounts[i];
        }
        require(total > 0, "nothing to pay");
        require(total <= incoming, "exceeds incoming amount");
        _consume(r, total);
        for (uint256 i; i < legs.length; ++i) {
            if (amounts[i] == 0) continue;
            IERC20(r.token).safeTransferFrom(r.owner, legs[i].recipient, amounts[i]);
            emit LegPaid(ruleId, legs[i].recipient, amounts[i]);
        }
    }

    /// @dev Atomic scheduled payment. External so a failed transfer rolls back accounting.
    function performScheduled(uint256 ruleId) external returns (uint256 amount) {
        if (msg.sender != address(this)) revert OnlySelf();
        Rule storage r = _rules[ruleId];
        Leg storage l = _legs[ruleId][0];
        amount = l.fixedAmount;
        _consume(r, amount);
        IERC20(r.token).safeTransferFrom(r.owner, l.recipient, amount);
        emit LegPaid(ruleId, l.recipient, amount);
    }

    // -------------------------------------------------------------- views

    function getRule(uint256 ruleId) external view returns (Rule memory) {
        return _rules[ruleId];
    }

    function getLegs(uint256 ruleId) external view returns (Leg[] memory) {
        return _legs[ruleId];
    }

    function getOwnerRules(address owner_) external view returns (uint256[] memory) {
        return _ownerRules[owner_];
    }

    /// @notice Total allowance a user should grant to cover all their active rules' remaining caps.
    function requiredAllowance(address owner_, address token) external view returns (uint256 total) {
        uint256[] storage ids = _ownerRules[owner_];
        for (uint256 i; i < ids.length; ++i) {
            Rule storage r = _rules[ids[i]];
            if (r.token == token && r.status != Status.CANCELLED) total += r.maxTotal - r.totalExecuted;
        }
    }

    // ----------------------------------------------------------- internal

    function _newRule(
        string calldata name,
        Kind kind,
        address token,
        uint128 maxPerExecution,
        uint128 maxTotal,
        uint32 maxExecutions
    ) private returns (uint256 ruleId) {
        if (bytes(name).length > 64) revert NameTooLong();
        if (_ownerRules[msg.sender].length >= MAX_RULES_PER_OWNER) revert TooManyRules();
        ruleId = ++ruleCount;
        Rule storage r = _rules[ruleId];
        r.owner = msg.sender;
        r.kind = kind;
        r.status = Status.ACTIVE;
        r.token = token;
        r.maxPerExecution = maxPerExecution;
        r.maxTotal = maxTotal;
        r.maxExecutions = maxExecutions;
        r.createdAt = uint64(block.timestamp);
        r.name = name;
        _ownerRules[msg.sender].push(ruleId);
        emit RuleCreated(ruleId, msg.sender, kind, name);
    }

    function _ownedRule(uint256 ruleId) private view returns (Rule storage r) {
        r = _rules[ruleId];
        if (r.owner != msg.sender) revert NotRuleOwner();
    }

    function _splitPrecheck(Rule storage r, HandlePayRouter.Payment memory p) private view returns (string memory) {
        if (r.kind != Kind.SPLIT) return "not a split rule";
        if (r.status != Status.ACTIVE) return "inactive";
        if (p.to == address(0)) return "unknown payment";
        if (p.to != r.owner) return "payment not to rule owner";
        if (p.token != r.token) return "token mismatch";
        if (p.amount < r.minTrigger) return "below trigger";
        return "";
    }

    function _checkPlatformLimit(uint256 perExecution) private view {
        if (platformMaxPerExecution != 0 && perExecution > platformMaxPerExecution) revert ExceedsPlatformLimit();
    }

    /// @dev Enforces all spending caps and updates accounting. Reverts with a readable reason.
    function _consume(Rule storage r, uint256 amount) private {
        require(amount <= r.maxPerExecution, "exceeds per-execution cap");
        require(platformMaxPerExecution == 0 || amount <= platformMaxPerExecution, "exceeds platform limit");
        require(uint256(r.totalExecuted) + amount <= r.maxTotal, "exceeds lifetime cap");
        require(r.maxExecutions == 0 || r.executions < r.maxExecutions, "max executions reached");
        uint256 limit = dailyLimit[r.owner];
        if (limit != 0) {
            uint256 day = block.timestamp / 1 days;
            require(spentOnDay[r.owner][day] + amount <= limit, "exceeds daily limit");
            spentOnDay[r.owner][day] += amount;
        }
        r.totalExecuted += uint128(amount);
        r.executions += 1;
        r.lastExecuted = uint64(block.timestamp);
        if (r.maxExecutions != 0 && r.executions >= r.maxExecutions) r.status = Status.CANCELLED;
        if (r.maxTotal - r.totalExecuted < (r.kind == Kind.SCHEDULED ? r.maxPerExecution : 1)) {
            r.status = Status.CANCELLED; // cap exhausted
        }
    }

    function _emitSync(uint256 ruleId) private {
        Rule storage r = _rules[ruleId];
        emit RuleSync(ruleId, r.owner, uint8(r.kind), uint8(r.status), r.token, r.minTrigger, r.nextExecution);
    }
}
