// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;
import {CommonBase} from "./Base.sol";
abstract contract Script is CommonBase {
    bool public IS_SCRIPT = true;
}
