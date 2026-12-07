// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {UniverseNames, IERC8004Identity} from "../src/UniverseNames.sol";

/// Runs against BNB Chain only when BSC_RPC_URL is set:
///   BSC_RPC_URL=https://bsc-rpc.publicnode.com forge test --match-contract UniverseNamesForkTest
/// The holder and agent below were found with `cast logs` (Transfer from address(0)) on 2026-12-07.
contract UniverseNamesForkTest is Test {
    address constant AGENT_ID = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    address constant IDENTITY = 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432;
    address constant HOLDER = 0x6df827b48B50b4E3b0B31E96aA93Fb8eFFfCB2C7; // holds an Agent ID
    uint256 constant AGENT = 422679; // ERC-8004 agent; its owner holds no Agent ID

    UniverseNames names;
    uint256 signerKey = 0x51617;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        names = new UniverseNames(AGENT_ID, IDENTITY, vm.addr(signerKey));
    }

    function _claim(address who, string memory label) internal {
        uint256 deadline = block.timestamp + 30 minutes;
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(signerKey, names.permitDigest(who, label, deadline));
        vm.prank(who);
        names.claim(label, deadline, abi.encodePacked(r, s, v));
    }

    function test_fork_realHolderClaims_nonHolderCannot() public {
        assertGt(IERC721(AGENT_ID).balanceOf(HOLDER), 0, "HOLDER lost its Agent ID: pick another");
        _claim(HOLDER, "fork-holder");
        (address holder, bool verified,,) = names.resolve("fork-holder");
        assertEq(holder, HOLDER);
        assertTrue(verified);

        address stranger = makeAddr("stranger");
        uint256 deadline = block.timestamp + 30 minutes;
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(signerKey, names.permitDigest(stranger, "fork-stranger", deadline));
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, stranger));
        names.claim("fork-stranger", deadline, abi.encodePacked(r, s, v));

        // pay by name reaches the real holder
        vm.deal(stranger, 1 ether);
        uint256 before = HOLDER.balance;
        vm.prank(stranger);
        names.pay{value: 0.01 ether}("fork-holder", "fork test");
        assertEq(HOLDER.balance, before + 0.01 ether);
    }

    function test_fork_linkAgent_realRegistry() public {
        address owner = IERC8004Identity(IDENTITY).ownerOf(AGENT);

        // a real Agent ID holder who does not control the agent is refused by the real registry
        vm.prank(HOLDER);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentController.selector, AGENT));
        names.linkAgent(AGENT);

        // the agent's real owner holds no Agent ID: mock only its Agent ID balance, the registry stays real
        assertEq(IERC721(AGENT_ID).balanceOf(owner), 0, "owner got an Agent ID: drop the mock");
        vm.mockCall(AGENT_ID, abi.encodeCall(IERC721.balanceOf, (owner)), abi.encode(uint256(1)));
        vm.prank(owner);
        names.linkAgent(AGENT);
        (,, bool linked, uint256 agentId, bool stillControlled,) = names.check(owner);
        assertTrue(linked);
        assertEq(agentId, AGENT);
        assertTrue(stillControlled);
    }
}
