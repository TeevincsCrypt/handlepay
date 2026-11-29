// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title HandleRegistry
/// @notice Maps verified social identities (`farcaster:@alice`, `telegram:@alice`) to wallets.
/// @dev A handle is never trusted because it merely exists. Registration requires:
///        1. an EIP-712 attestation from the HandlePay verifier, issued only after the
///           backend verified ownership of the social account (Sign In With Farcaster +
///           verified-address check, or a one-time Telegram bot deep-link challenge), and
///        2. the transaction to be sent by the wallet being linked (proves wallet control).
///      Farcaster and Telegram identities live in separate namespaces: the identity id is
///      keccak256(abi.encode(platform, normalizedHandle)).
contract HandleRegistry is Ownable2Step, EIP712 {
    uint8 public constant PLATFORM_FARCASTER = 1;
    uint8 public constant PLATFORM_TELEGRAM = 2;

    bytes32 public constant ATTESTATION_TYPEHASH = keccak256(
        "IdentityAttestation(uint8 platform,string handle,uint64 platformUserId,address wallet,uint256 nonce,uint256 deadline)"
    );

    struct Attestation {
        uint8 platform;
        string handle; // normalized: lowercase, no leading "@"
        uint64 platformUserId; // Farcaster FID or Telegram user id
        address wallet;
        uint256 nonce;
        uint256 deadline;
    }

    struct Identity {
        address wallet;
        uint8 platform;
        uint64 platformUserId;
        uint64 registeredAt;
        uint64 updatedAt;
        string handle;
    }

    address public verifier;

    mapping(bytes32 identityId => Identity) private _identities;
    /// @dev (platform, platformUserId) => identityId currently held by that account.
    mapping(uint8 platform => mapping(uint64 platformUserId => bytes32)) public identityOfAccount;
    /// @dev wallet => platform => identityId (one identity per platform per wallet).
    mapping(address wallet => mapping(uint8 platform => bytes32)) public identityOfWallet;
    mapping(uint256 nonce => bool) public usedNonces;

    event VerifierUpdated(address indexed previousVerifier, address indexed newVerifier);
    event IdentityRegistered(
        bytes32 indexed identityId,
        address indexed wallet,
        uint8 indexed platform,
        uint64 platformUserId,
        string handle
    );
    event IdentityRemoved(bytes32 indexed identityId, address indexed wallet, uint8 indexed platform);

    error InvalidPlatform();
    error InvalidHandle();
    error InvalidWallet();
    error AttestationExpired();
    error NonceAlreadyUsed();
    error InvalidAttestationSignature();
    error NotIdentityOwner();
    error ZeroAddress();

    constructor(address initialOwner, address initialVerifier)
        Ownable(initialOwner)
        EIP712("HandlePay HandleRegistry", "1")
    {
        if (initialVerifier == address(0)) revert ZeroAddress();
        verifier = initialVerifier;
        emit VerifierUpdated(address(0), initialVerifier);
    }

    // ------------------------------------------------------------------ admin

    function setVerifier(address newVerifier) external onlyOwner {
        if (newVerifier == address(0)) revert ZeroAddress();
        emit VerifierUpdated(verifier, newVerifier);
        verifier = newVerifier;
    }

    // ------------------------------------------------------------- registration

    /// @notice Register (or move) a verified identity to `msg.sender`.
    function register(Attestation calldata a, bytes calldata signature) external returns (bytes32 identityId) {
        if (a.platform != PLATFORM_FARCASTER && a.platform != PLATFORM_TELEGRAM) revert InvalidPlatform();
        if (!isValidHandle(a.handle)) revert InvalidHandle();
        if (a.wallet != msg.sender) revert InvalidWallet();
        if (block.timestamp > a.deadline) revert AttestationExpired();
        if (usedNonces[a.nonce]) revert NonceAlreadyUsed();

        bytes32 structHash = keccak256(
            abi.encode(
                ATTESTATION_TYPEHASH,
                a.platform,
                keccak256(bytes(a.handle)),
                a.platformUserId,
                a.wallet,
                a.nonce,
                a.deadline
            )
        );
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), signature);
        if (signer != verifier) revert InvalidAttestationSignature();
        usedNonces[a.nonce] = true;

        identityId = identityIdOf(a.platform, a.handle);

        // The social account previously held a different handle (e.g. Telegram rename): release it.
        bytes32 previousOfAccount = identityOfAccount[a.platform][a.platformUserId];
        if (previousOfAccount != bytes32(0) && previousOfAccount != identityId) {
            _remove(previousOfAccount);
        }
        // The handle was held by another account / wallet: the verifier attested that the
        // current owner is `a.platformUserId`, so the stale mapping is released.
        if (_identities[identityId].wallet != address(0)) {
            _remove(identityId);
        }
        // The wallet already had an identity on this platform: one per platform per wallet.
        bytes32 previousOfWallet = identityOfWallet[msg.sender][a.platform];
        if (previousOfWallet != bytes32(0)) {
            _remove(previousOfWallet);
        }

        _identities[identityId] = Identity({
            wallet: msg.sender,
            platform: a.platform,
            platformUserId: a.platformUserId,
            registeredAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp),
            handle: a.handle
        });
        identityOfAccount[a.platform][a.platformUserId] = identityId;
        identityOfWallet[msg.sender][a.platform] = identityId;

        emit IdentityRegistered(identityId, msg.sender, a.platform, a.platformUserId, a.handle);
    }

    /// @notice Unlink one of your identities.
    function unregister(bytes32 identityId) external {
        if (_identities[identityId].wallet != msg.sender) revert NotIdentityOwner();
        _remove(identityId);
    }

    // ------------------------------------------------------------------- views

    function identityIdOf(uint8 platform, string memory handle) public pure returns (bytes32) {
        return keccak256(abi.encode(platform, handle));
    }

    function getIdentity(bytes32 identityId) external view returns (Identity memory) {
        return _identities[identityId];
    }

    function walletOf(bytes32 identityId) external view returns (address) {
        return _identities[identityId].wallet;
    }

    /// @notice Resolve a normalized handle on a platform to its verified wallet (or address(0)).
    function resolve(uint8 platform, string calldata handle) external view returns (address) {
        return _identities[identityIdOf(platform, handle)].wallet;
    }

    function attestationDigest(Attestation calldata a) external view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    ATTESTATION_TYPEHASH,
                    a.platform,
                    keccak256(bytes(a.handle)),
                    a.platformUserId,
                    a.wallet,
                    a.nonce,
                    a.deadline
                )
            )
        );
    }

    /// @notice Normalized handle: 1-64 chars of [a-z0-9_.-]. No "@", no uppercase.
    function isValidHandle(string memory handle) public pure returns (bool) {
        bytes memory b = bytes(handle);
        if (b.length == 0 || b.length > 64) return false;
        for (uint256 i; i < b.length; ++i) {
            bytes1 c = b[i];
            bool ok = (c >= 0x61 && c <= 0x7a) // a-z
                || (c >= 0x30 && c <= 0x39) // 0-9
                || c == 0x5f // _
                || c == 0x2e // .
                || c == 0x2d; // -
            if (!ok) return false;
        }
        return true;
    }

    // ---------------------------------------------------------------- internal

    function _remove(bytes32 identityId) private {
        Identity memory id = _identities[identityId];
        if (id.wallet == address(0)) return;
        if (identityOfAccount[id.platform][id.platformUserId] == identityId) {
            delete identityOfAccount[id.platform][id.platformUserId];
        }
        if (identityOfWallet[id.wallet][id.platform] == identityId) {
            delete identityOfWallet[id.wallet][id.platform];
        }
        delete _identities[identityId];
        emit IdentityRemoved(identityId, id.wallet, id.platform);
    }
}
