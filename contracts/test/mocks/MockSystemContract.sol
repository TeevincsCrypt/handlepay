// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @dev Stand-in for the Reactive system contract (0x...fffFfF) in unit tests. Records subscriptions.
contract MockSystemContract {
    struct Sub { uint256 chainId; address target; uint256 t0; uint256 t1; uint256 t2; uint256 t3; }
    Sub[] public subs;
    uint256 public unsubscribed;

    function subscribe(uint256 c, address a, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external {
        subs.push(Sub(c, a, t0, t1, t2, t3));
    }

    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external {
        unsubscribed++;
    }

    function subCount() external view returns (uint256) { return subs.length; }

    function debt(address) external pure returns (uint256) { return 0; }

    receive() external payable {}
}
