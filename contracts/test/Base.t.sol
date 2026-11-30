// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {HandleRegistry} from "../src/HandleRegistry.sol";
import {HandlePayRouter} from "../src/HandlePayRouter.sol";
import {HandlePayAutomation} from "../src/HandlePayAutomation.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

abstract contract HandlePayBase is Test {
    uint8 constant FC = 1;
    uint8 constant TG = 2;
    uint256 constant USDC_UNIT = 1e6;

    uint256 verifierKey = 0xA11CE;
    address verifier;
    address callbackProxy = address(0xC0FFEE);
    address reactiveSender; // HandlePayReactive address authorized on the automation contract
    address alice;
    address bob;
    address carol;
    address dave;
    address savings;
    address invest;

    MockUSDC usdc;
    HandleRegistry registry;
    HandlePayRouter router;
    HandlePayAutomation automation;
    uint256 nonce = 1;

    function setUp() public virtual {
        verifier = vm.addr(verifierKey);
        alice = makeAddr("alice");
        bob = makeAddr("bob");
        carol = makeAddr("carol");
        dave = makeAddr("dave");
        savings = makeAddr("savings");
        invest = makeAddr("invest");
        reactiveSender = makeAddr("handlepay-reactive");

        usdc = new MockUSDC();
        registry = new HandleRegistry(address(this), verifier);
        router = new HandlePayRouter(address(this), registry, address(usdc));
        automation = new HandlePayAutomation(payable(callbackProxy), reactiveSender, address(this), router, address(usdc));

        usdc.mint(alice, 10_000 * USDC_UNIT);
        usdc.mint(bob, 10_000 * USDC_UNIT);
    }

    function _attest(uint8 platform, string memory handle, uint64 uid, address wallet)
        internal
        returns (HandleRegistry.Attestation memory a, bytes memory sig)
    {
        a = HandleRegistry.Attestation(platform, handle, uid, wallet, nonce++, block.timestamp + 1 hours);
        bytes32 digest = registry.attestationDigest(a);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierKey, digest);
        sig = abi.encodePacked(r, s, v);
    }

    function _register(uint8 platform, string memory handle, uint64 uid, address wallet) internal returns (bytes32) {
        (HandleRegistry.Attestation memory a, bytes memory sig) = _attest(platform, handle, uid, wallet);
        vm.prank(wallet);
        return registry.register(a, sig);
    }

    function _pay(address from, address to, uint256 amount) internal returns (uint256 id) {
        vm.startPrank(from);
        usdc.approve(address(router), amount);
        id = router.pay(address(usdc), to, amount, bytes32(0), "");
        vm.stopPrank();
    }

    function _leg(address r, uint16 bps, uint128 fixedAmt) internal pure returns (HandlePayAutomation.LegInput memory) {
        return HandlePayAutomation.LegInput(r, bps, fixedAmt, bytes32(0));
    }
}
