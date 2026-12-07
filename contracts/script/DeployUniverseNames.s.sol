// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {UniverseNames} from "../src/UniverseNames.sol";

/**
 * Deploy UniverseNames on BNB Chain (chain id 56). No owner, nothing to hand over afterwards.
 * Full command, verification and gas table: ../docs/bsc/CONTRACT.md.
 *
 * Defaults (BNB Chain), each overridable by the env var of the same name:
 *   AGENT_ID          0x60b9262456de011f7d15a54cdd8c48baaa8b022f  Agent ID (SPACE ID)
 *   IDENTITY_REGISTRY 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432  ERC-8004 IdentityRegistry
 *   CLAIM_SIGNER      0x7794fC06425E4801035104F8F690c48697884fA2  signs claim permits
 */
contract DeployUniverseNames is Script {
    function run() external returns (UniverseNames names) {
        require(block.chainid == 56, "BNB Chain only");
        address agentId = vm.envOr("AGENT_ID", 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F);
        address identity = vm.envOr("IDENTITY_REGISTRY", 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432);
        address signer = vm.envOr("CLAIM_SIGNER", 0x7794fC06425E4801035104F8F690c48697884fA2);

        require(agentId.code.length > 0, "AGENT_ID has no code");
        require(identity.code.length > 0, "IDENTITY_REGISTRY has no code");
        require(signer != address(0), "CLAIM_SIGNER is zero");

        vm.startBroadcast();
        names = new UniverseNames(agentId, identity, signer);
        vm.stopBroadcast();

        console.log("UniverseNames", address(names));
        console.log("AGENT_ID", agentId);
        console.log("IDENTITY", identity);
        console.log("SIGNER", signer);
    }
}
