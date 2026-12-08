// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {UniverseNames, IAgentId, IERC8004Identity} from "../src/UniverseNames.sol";

/// Runs against BNB Chain only when BSC_RPC_URL is set:
///   BSC_RPC_URL=https://bsc-rpc.publicnode.com forge test --match-contract UniverseNamesForkTest
/// HANDLE and HOLDER come from a `Registered` event on the Agent ID registry (block 138225033,
/// tx 0xebd9b83d721fd200bd10a3ec940be4332806a724309ac79f31f0bce245cbf6da), read on 2026-12-08.
/// Agent IDs are permanent, so the pair stays valid. AGENT was found with `cast logs` on 2026-12-07.
contract UniverseNamesForkTest is Test {
    address constant AGENT_ID = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    address constant IDENTITY = 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432;
    string constant HANDLE = "nasx";
    address constant HOLDER = 0x0D2A357A1904fe9E26D5f9A20E26063A57F2D588;
    uint256 constant AGENT = 422679; // ERC-8004 agent; its owner holds no Agent ID

    UniverseNames names;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        names = new UniverseNames(AGENT_ID, IDENTITY);
    }

    function test_fork_realHolderClaims_nonHolderCannot() public {
        assertTrue(names.isHolder(HOLDER));
        (, string memory handle,,,,,) = names.check(HOLDER);
        assertEq(handle, ""); // not claimed yet: no name either way

        (address holder,,,) = names.resolve(HANDLE);
        assertEq(holder, address(0)); // not claimed yet: hidden

        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(HOLDER, keccak256(bytes(HANDLE)), HANDLE);
        vm.prank(HOLDER);
        names.claim();

        bool verified;
        (holder, verified,,) = names.resolve(HANDLE);
        assertEq(holder, HOLDER);
        assertTrue(verified);
        (, handle,,,,,) = names.check(HOLDER);
        assertEq(handle, HANDLE); // read live from the real registry

        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, stranger));
        names.claim();

        // pay by handle reaches the real holder; the real registry has no upper-case handles
        vm.deal(stranger, 1 ether);
        uint256 before = HOLDER.balance;
        vm.prank(stranger);
        names.pay{value: 0.01 ether}(HANDLE, "fork test");
        assertEq(HOLDER.balance, before + 0.01 ether);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "NASX"));
        names.pay{value: 0.01 ether}("NASX", "");
    }

    function test_fork_linkAgent_realRegistry() public {
        address owner = IERC8004Identity(IDENTITY).ownerOf(AGENT);

        // a real Agent ID holder who does not control the agent is refused by the real registry
        vm.prank(HOLDER);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentController.selector, AGENT));
        names.linkAgent(AGENT);

        // the agent's real owner holds no Agent ID: mock only its Agent ID balance, the registry stays real
        assertEq(IAgentId(AGENT_ID).balanceOf(owner), 0, "owner got an Agent ID: drop the mock");
        vm.mockCall(AGENT_ID, abi.encodeCall(IAgentId.balanceOf, (owner)), abi.encode(uint256(1)));
        vm.prank(owner);
        names.linkAgent(AGENT);
        (,,, bool linked, uint256 agentId, bool stillControlled,) = names.check(owner);
        assertTrue(linked);
        assertEq(agentId, AGENT);
        assertTrue(stillControlled);
    }
}
