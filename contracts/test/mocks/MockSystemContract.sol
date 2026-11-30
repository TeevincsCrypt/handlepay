// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";

/// @dev Stand-in for the Reactive Omni system contract (0x8888…8888) in unit tests.
///      Records subscriptions and callback requests; never bills.
contract MockSystemContract {
    struct Sub { uint256 chainId; address target; uint256 t0; uint256 t1; uint256 t2; uint256 t3; bool active; }
    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;

    function subscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        subs.push(Sub(c, a, t0, t1, t2, t3, true));
    }

    function unsubscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        for (uint256 i; i < subs.length; ++i) {
            Sub storage s = subs[i];
            if (s.active && s.chainId == c && s.target == a && s.t0 == t0 && s.t1 == t1 && s.t2 == t2 && s.t3 == t3) s.active = false;
        }
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory config_) external {
        _callbacks.push(config_);
    }

    function subCount() external view returns (uint256) { return subs.length; }
    function callbackCount() external view returns (uint256) { return _callbacks.length; }
    function callbackAt(uint256 i) external view returns (ISystemContract.CallbackConfiguration_V_1_0 memory) { return _callbacks[i]; }
    function debt(address) external pure returns (uint256) { return 0; }
    receive() external payable {}
}
