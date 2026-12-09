// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IUniverseNames {
    function resolve(string calldata handle)
        external
        view
        returns (address holder, bool verified, uint256 agentId, bool agentLinked);
}

interface IERC8004Identity {
    function ownerOf(uint256 agentId) external view returns (address);
    function getAgentWallet(uint256 agentId) external view returns (address);
}

/// @title AgentWalletResolver
/// @notice One read turns an Agent ID name into the wallet of the agent behind it, for contracts and agents that
///         do not want to make two calls. Pure reads: no state, no owner, no funds, nothing to administer.
///         It resolves only names whose holder claimed its page on UniverseNames, so a name is never turned into
///         a wallet for someone who did not opt in.
contract AgentWalletResolver {
    IUniverseNames public immutable NAMES;
    IERC8004Identity public immutable IDENTITY;

    constructor(address names, address identity) {
        NAMES = IUniverseNames(names);
        IDENTITY = IERC8004Identity(identity);
    }

    /// @notice The wallet to address for `handle`: the linked agent's own wallet, else the wallet that owns the
    ///         agent, else the holder itself. Zero when the name has no claimed page.
    /// @param handle The Agent ID handle, lowercase, without `.ai`.
    function agentWalletOf(string calldata handle) external view returns (address wallet) {
        (wallet,,,) = resolve(handle);
    }

    /// @notice Everything in one read.
    /// @param handle The Agent ID handle, lowercase, without `.ai`.
    /// @return wallet What the name points at (see `agentWalletOf`); zero when nothing is claimed.
    /// @return holder The wallet that holds the name and claimed its page.
    /// @return agentId The ERC-8004 agent it linked, 0 when none.
    /// @return verified The holder still holds its Agent ID.
    function resolve(string calldata handle)
        public
        view
        returns (address wallet, address holder, uint256 agentId, bool verified)
    {
        bool agentLinked;
        (holder, verified, agentId, agentLinked) = NAMES.resolve(handle);
        if (holder == address(0)) return (address(0), address(0), 0, false);
        // No linked agent: the name points at its holder.
        if (!agentLinked) return (holder, holder, 0, verified);
        // A registry that reverts or answers zero must not break the lookup.
        address agentWallet = _agentWallet(agentId);
        wallet = agentWallet != address(0) ? agentWallet : _owner(agentId);
        if (wallet == address(0)) wallet = holder;
    }

    function _agentWallet(uint256 agentId) internal view returns (address) {
        try IDENTITY.getAgentWallet(agentId) returns (address wallet) {
            return wallet;
        } catch {
            return address(0);
        }
    }

    function _owner(uint256 agentId) internal view returns (address) {
        try IDENTITY.ownerOf(agentId) returns (address owner) {
            return owner;
        } catch {
            return address(0);
        }
    }
}
