// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;
import {CommonBase} from "./Base.sol";
import {Vm} from "./Vm.sol";
/// Minimal forge-std compatible Test base (subset of upstream API).
abstract contract Test is CommonBase {
    bool public IS_TEST = true;
    function assertEq(uint256 a, uint256 b) internal pure { vm.assertEq(a, b, ""); }
    function assertEq(uint256 a, uint256 b, string memory m) internal pure { vm.assertEq(a, b, m); }
    function assertEq(address a, address b) internal pure { vm.assertEq(a, b, ""); }
    function assertEq(address a, address b, string memory m) internal pure { vm.assertEq(a, b, m); }
    function assertEq(bytes32 a, bytes32 b) internal pure { vm.assertEq(a, b, ""); }
    function assertEq(bool a, bool b) internal pure { vm.assertEq(a, b, ""); }
    function assertEq(string memory a, string memory b) internal pure { vm.assertEq(a, b, ""); }
    function assertTrue(bool c) internal pure { vm.assertTrue(c, ""); }
    function assertTrue(bool c, string memory m) internal pure { vm.assertTrue(c, m); }
    function assertFalse(bool c) internal pure { vm.assertFalse(c, ""); }
    function makeAddr(string memory name) internal returns (address a) {
        a = vm.addr(uint256(keccak256(bytes(name))));
        vm.label(a, name);
    }
}
