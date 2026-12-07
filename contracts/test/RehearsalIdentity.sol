// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Rehearsal only (docs/bsc/REHEARSAL.md): an ERC-8004 IdentityRegistry stand-in put at the real address on a local
/// chain. MockIdentity in UniverseNames.t.sol has no register or tokenURI, which the site's registerAgent flow needs.
/// Ids start at 0 like the reference registry; the owner is also the agent wallet; unknown ids revert.
contract RehearsalIdentity {
    event Registered(uint256 indexed agentId, string agentURI, address indexed owner);

    uint256 internal lastId;
    mapping(uint256 => address) internal owners;
    mapping(uint256 => string) internal uris;

    function register(string calldata agentURI) external returns (uint256 agentId) {
        agentId = lastId++;
        owners[agentId] = msg.sender;
        uris[agentId] = agentURI;
        emit Registered(agentId, agentURI, msg.sender);
    }

    function ownerOf(uint256 agentId) public view returns (address owner) {
        owner = owners[agentId];
        require(owner != address(0), "ERC721NonexistentToken");
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        return ownerOf(agentId);
    }

    function tokenURI(uint256 agentId) external view returns (string memory) {
        ownerOf(agentId);
        return uris[agentId];
    }
}
