// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {HandleRegistry} from "./HandleRegistry.sol";

/// @title HandlePayRouter
/// @notice Pay a social handle (or a wallet) in USDC. Every payment is recorded on-chain and
///         emits `PaymentSent` — the ORIGIN event that the HandlePay reactive contract on
///         Reactive Network subscribes to in order to run the recipient's automations.
/// @dev Non-custodial: funds move straight from sender to recipient in the same transaction.
contract HandlePayRouter is Ownable2Step, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    struct Payment {
        address from;
        address to;
        address token;
        uint128 amount;
        uint64 timestamp;
        bytes32 identityId;
    }

    HandleRegistry public immutable registry;

    mapping(address token => bool) public supportedTokens;
    mapping(uint256 paymentId => Payment) private _payments;
    uint256 public paymentCount;

    event TokenSupportUpdated(address indexed token, bool supported);
    /// @notice Origin event watched by Reactive Network.
    event PaymentSent(
        uint256 indexed paymentId,
        address indexed from,
        address indexed to,
        address token,
        uint256 amount,
        bytes32 identityId,
        string memo
    );

    error UnsupportedToken();
    error InvalidRecipient();
    error InvalidAmount();
    error IdentityNotRegistered();
    error IdentityWalletMismatch();
    error MemoTooLong();

    constructor(address initialOwner, HandleRegistry registry_, address usdc) Ownable(initialOwner) {
        registry = registry_;
        supportedTokens[usdc] = true;
        emit TokenSupportUpdated(usdc, true);
    }

    function setTokenSupport(address token, bool supported) external onlyOwner {
        supportedTokens[token] = supported;
        emit TokenSupportUpdated(token, supported);
    }

    /// @notice Emergency stop for new payments (incident response). Never touches user funds.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Pay a verified social identity. The handle is resolved on-chain at execution
    ///         time, so a stale front-end can never send to a wallet the handle no longer owns.
    function payHandle(address token, uint8 platform, string calldata handle, uint256 amount, string calldata memo)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 paymentId)
    {
        bytes32 identityId = registry.identityIdOf(platform, handle);
        address to = registry.walletOf(identityId);
        if (to == address(0)) revert IdentityNotRegistered();
        return _pay(token, to, amount, identityId, memo);
    }

    /// @notice Pay a wallet. If `identityId` is non-zero it must currently resolve to `to`
    ///         (lets the UI pin the exact preview the user confirmed).
    function pay(address token, address to, uint256 amount, bytes32 identityId, string calldata memo)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 paymentId)
    {
        if (identityId != bytes32(0) && registry.walletOf(identityId) != to) revert IdentityWalletMismatch();
        return _pay(token, to, amount, identityId, memo);
    }

    function getPayment(uint256 paymentId) external view returns (Payment memory) {
        return _payments[paymentId];
    }

    function _pay(address token, address to, uint256 amount, bytes32 identityId, string calldata memo)
        private
        returns (uint256 paymentId)
    {
        if (!supportedTokens[token]) revert UnsupportedToken();
        if (to == address(0) || to == msg.sender) revert InvalidRecipient();
        if (amount == 0 || amount > type(uint128).max) revert InvalidAmount();
        if (bytes(memo).length > 140) revert MemoTooLong();

        paymentId = ++paymentCount;
        _payments[paymentId] = Payment({
            from: msg.sender,
            to: to,
            token: token,
            amount: uint128(amount),
            timestamp: uint64(block.timestamp),
            identityId: identityId
        });

        IERC20(token).safeTransferFrom(msg.sender, to, amount);
        emit PaymentSent(paymentId, msg.sender, to, token, amount, identityId, memo);
    }
}
