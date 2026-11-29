// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.0;

/// @notice Contracts that can be asked to pay for Reactive Network services.
interface IPayer {
    function pay(uint256 amount) external;
    receive() external payable;
}
