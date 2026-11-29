// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HandlePayBase} from "./Base.t.sol";
import {HandleRegistry} from "../src/HandleRegistry.sol";

contract HandleRegistryTest is HandlePayBase {
    function test_RegisterAndResolve() public {
        bytes32 id = _register(FC, "alice", 1234, alice);
        assertEq(registry.resolve(FC, "alice"), alice);
        assertEq(registry.walletOf(id), alice);
        HandleRegistry.Identity memory i = registry.getIdentity(id);
        assertEq(i.handle, "alice");
        assertEq(uint256(i.platformUserId), 1234);
        assertEq(registry.identityOfWallet(alice, FC), id);
    }

    function test_PlatformsAreDistinctNamespaces() public {
        _register(FC, "alice", 1, alice);
        _register(TG, "alice", 999, bob);
        assertEq(registry.resolve(FC, "alice"), alice);
        assertEq(registry.resolve(TG, "alice"), bob);
        assertTrue(registry.identityIdOf(FC, "alice") != registry.identityIdOf(TG, "alice"));
    }

    function test_SameWalletCanHoldBothPlatforms() public {
        _register(FC, "alice", 1, alice);
        _register(TG, "alice_tg", 2, alice);
        assertEq(registry.resolve(FC, "alice"), alice);
        assertEq(registry.resolve(TG, "alice_tg"), alice);
    }

    function test_RevertWhen_SenderIsNotAttestedWallet() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(FC, "alice", 1, alice);
        vm.prank(bob); // bob tries to front-run alice's attestation
        vm.expectRevert(HandleRegistry.InvalidWallet.selector);
        registry.register(a, sig);
    }

    function test_RevertWhen_SignatureNotFromVerifier() public {
        HandleRegistry.Attestation memory a =
            HandleRegistry.Attestation(FC, "alice", 1, alice, 77, block.timestamp + 100);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, registry.attestationDigest(a));
        vm.prank(alice);
        vm.expectRevert(HandleRegistry.InvalidAttestationSignature.selector);
        registry.register(a, abi.encodePacked(r, s, v));
    }

    function test_RevertWhen_TamperedHandle() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(FC, "alice", 1, alice);
        a.handle = "vitalik";
        vm.prank(alice);
        vm.expectRevert(HandleRegistry.InvalidAttestationSignature.selector);
        registry.register(a, sig);
    }

    function test_RevertWhen_NonceReplayed() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(FC, "alice", 1, alice);
        vm.startPrank(alice);
        registry.register(a, sig);
        vm.expectRevert(HandleRegistry.NonceAlreadyUsed.selector);
        registry.register(a, sig);
        vm.stopPrank();
    }

    function test_RevertWhen_Expired() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(FC, "alice", 1, alice);
        vm.warp(block.timestamp + 2 hours);
        vm.prank(alice);
        vm.expectRevert(HandleRegistry.AttestationExpired.selector);
        registry.register(a, sig);
    }

    function test_RevertWhen_HandleNotNormalized() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(FC, "@Alice", 1, alice);
        vm.prank(alice);
        vm.expectRevert(HandleRegistry.InvalidHandle.selector);
        registry.register(a, sig);
    }

    function test_RevertWhen_InvalidPlatform() public {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(3, "alice", 1, alice);
        vm.prank(alice);
        vm.expectRevert(HandleRegistry.InvalidPlatform.selector);
        registry.register(a, sig);
    }

    function test_RenamedAccountReleasesOldHandle() public {
        _register(TG, "old_name", 42, alice);
        _register(TG, "new_name", 42, alice);
        assertEq(registry.resolve(TG, "old_name"), address(0));
        assertEq(registry.resolve(TG, "new_name"), alice);
    }

    function test_HandleTakeoverRequiresFreshAttestation() public {
        _register(TG, "shared", 1, alice); // account 1 owned "shared"
        _register(TG, "shared", 2, bob); // verifier saw account 2 now owns it
        assertEq(registry.resolve(TG, "shared"), bob);
        assertEq(registry.identityOfAccount(TG, 1), bytes32(0));
    }

    function test_Unregister() public {
        bytes32 id = _register(FC, "alice", 1, alice);
        vm.prank(bob);
        vm.expectRevert(HandleRegistry.NotIdentityOwner.selector);
        registry.unregister(id);
        vm.prank(alice);
        registry.unregister(id);
        assertEq(registry.resolve(FC, "alice"), address(0));
    }

    function test_OnlyOwnerSetsVerifier() public {
        vm.prank(alice);
        vm.expectRevert();
        registry.setVerifier(alice);
        registry.setVerifier(bob);
        assertEq(registry.verifier(), bob);
    }
}
