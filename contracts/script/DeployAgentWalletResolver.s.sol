// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {AgentWalletResolver} from "../src/AgentWalletResolver.sol";

/// Deploys AgentWalletResolver on BNB Chain against the live UniverseNames and ERC-8004 IdentityRegistry.
contract DeployAgentWalletResolver is Script {
    address constant NAMES = 0x6eBD8223c8505e5949b19230Be6a953dDd42658d;
    address constant IDENTITY = 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432;

    function run() external {
        vm.startBroadcast();
        AgentWalletResolver resolver = new AgentWalletResolver(NAMES, IDENTITY);
        vm.stopBroadcast();
        console.log("AgentWalletResolver", address(resolver));
    }
}
