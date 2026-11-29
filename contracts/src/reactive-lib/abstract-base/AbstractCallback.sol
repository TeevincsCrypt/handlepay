// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.0;

import './AbstractPayer.sol';

/// @notice Base for destination-chain contracts that receive Reactive callbacks.
/// @dev The callback proxy (`_callback_sender`) is the only authorized `msg.sender`.
///      Reactive overwrites the first 160 bits of the first callback argument with the
///      ReVM ID (= deployer of the reactive contract); `rvmIdOnly` checks it against the
///      deployer of this contract.
abstract contract AbstractCallback is AbstractPayer {
    address internal rvm_id;

    constructor(address _callback_sender) {
        rvm_id = msg.sender;
        vendor = IPayable(payable(_callback_sender));
        addAuthorizedSender(_callback_sender);
    }

    modifier rvmIdOnly(address _rvm_id) {
        require(rvm_id == address(0) || rvm_id == _rvm_id, 'Authorized RVM ID only');
        _;
    }
}
