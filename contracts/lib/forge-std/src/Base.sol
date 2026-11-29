// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;
import {Vm} from "./Vm.sol";
abstract contract CommonBase {
    address internal constant VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));
    Vm internal constant vm = Vm(VM_ADDRESS);
}
