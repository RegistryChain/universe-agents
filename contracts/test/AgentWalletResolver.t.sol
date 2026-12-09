// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AgentWalletResolver} from "../src/AgentWalletResolver.sol";

contract FakeNames {
    mapping(bytes32 => address) public holderOf;
    mapping(bytes32 => uint256) public agentOf;
    mapping(bytes32 => bool) public linkedOf;
    mapping(bytes32 => bool) public verifiedOf;

    function set(string memory handle, address holder, bool verified, uint256 agentId, bool linked) external {
        bytes32 k = keccak256(bytes(handle));
        holderOf[k] = holder;
        verifiedOf[k] = verified;
        agentOf[k] = agentId;
        linkedOf[k] = linked;
    }

    function resolve(string calldata handle) external view returns (address, bool, uint256, bool) {
        bytes32 k = keccak256(bytes(handle));
        return (holderOf[k], verifiedOf[k], agentOf[k], linkedOf[k]);
    }
}

contract FakeIdentity {
    mapping(uint256 => address) public wallets;
    mapping(uint256 => address) public owners;
    bool public reverts;

    function set(uint256 agentId, address wallet, address owner) external {
        wallets[agentId] = wallet;
        owners[agentId] = owner;
    }

    function setReverts(bool on) external {
        reverts = on;
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        require(!reverts, "no");
        return wallets[agentId];
    }

    function ownerOf(uint256 agentId) external view returns (address) {
        require(!reverts, "no");
        return owners[agentId];
    }
}

contract AgentWalletResolverTest is Test {
    FakeNames names;
    FakeIdentity identity;
    AgentWalletResolver resolver;

    address constant HOLDER = address(0xA11CE);
    address constant AGENT_WALLET = address(0xBEEF);
    address constant AGENT_OWNER = address(0xCAFE);

    function setUp() public {
        names = new FakeNames();
        identity = new FakeIdentity();
        resolver = new AgentWalletResolver(address(names), address(identity));
    }

    function test_unclaimedNameResolvesToNothing() public view {
        (address wallet, address holder, uint256 agentId, bool verified) = resolver.resolve("nobody");
        assertEq(wallet, address(0));
        assertEq(holder, address(0));
        assertEq(agentId, 0);
        assertFalse(verified);
        assertEq(resolver.agentWalletOf("nobody"), address(0));
    }

    function test_claimedWithoutAgentResolvesToItsHolder() public {
        names.set("luna", HOLDER, true, 0, false);
        (address wallet, address holder, uint256 agentId, bool verified) = resolver.resolve("luna");
        assertEq(wallet, HOLDER);
        assertEq(holder, HOLDER);
        assertEq(agentId, 0);
        assertTrue(verified);
    }

    function test_linkedAgentResolvesToTheAgentsOwnWallet() public {
        names.set("luna", HOLDER, true, 7, true);
        identity.set(7, AGENT_WALLET, AGENT_OWNER);
        (address wallet, address holder, uint256 agentId,) = resolver.resolve("luna");
        assertEq(wallet, AGENT_WALLET);
        assertEq(holder, HOLDER);
        assertEq(agentId, 7);
        assertEq(resolver.agentWalletOf("luna"), AGENT_WALLET);
    }

    function test_agentWithoutItsOwnWalletResolvesToItsOwner() public {
        names.set("luna", HOLDER, true, 7, true);
        identity.set(7, address(0), AGENT_OWNER);
        assertEq(resolver.agentWalletOf("luna"), AGENT_OWNER);
    }

    function test_aRegistryThatRevertsFallsBackToTheHolder() public {
        names.set("luna", HOLDER, true, 7, true);
        identity.set(7, AGENT_WALLET, AGENT_OWNER);
        identity.setReverts(true);
        assertEq(resolver.agentWalletOf("luna"), HOLDER);
    }

    function test_anUnverifiedHolderStillResolves() public {
        names.set("luna", HOLDER, false, 0, false);
        (address wallet,,, bool verified) = resolver.resolve("luna");
        assertEq(wallet, HOLDER);
        assertFalse(verified);
    }
}
