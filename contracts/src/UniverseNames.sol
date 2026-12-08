// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The two reads this contract makes on the ERC-8004 IdentityRegistry.
interface IERC8004Identity {
    function ownerOf(uint256 agentId) external view returns (address);

    function getAgentWallet(uint256 agentId) external view returns (address);
}

/// @notice The three reads this contract makes on the Agent ID registry (SPACE ID, BNB Chain).
interface IAgentId {
    function balanceOf(address wallet) external view returns (uint256);

    /// @dev The wallet's handle without `.ai`, "" if none.
    function handleOf(address wallet) external view returns (string memory);

    /// @dev The handle's owner, address(0) if unregistered.
    function ownerOfHandle(string calldata handle) external view returns (address);
}

/**
 * @title UniverseNames
 * @notice Name pages for Agentic Wallets on BNB Chain. A wallet's name is its own Agent ID handle
 *         (`<handle>.ai`), read live from the Agent ID registry; nothing about a name is stored here.
 *         A holder claims its page with `claim()`, its first `setText`/`linkAgent`, or a plain BNB send.
 *         Only a claimed wallet that still holds an Agent ID can be paid by name or resolved.
 * @dev Owner permissions: none. No owner, admin, signer, pause, upgrade, fee or token. This contract never
 *      keeps funds: payments go straight from payer to payee and a check-in send is refunded in the same call.
 */
contract UniverseNames is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Agent ID: non-transferable, permanent ERC-721 (SPACE ID), one per wallet.
    IAgentId public immutable AGENT_ID;
    /// @notice ERC-8004 IdentityRegistry, read for `linkAgent` and `check`.
    address public immutable IDENTITY;
    /// @notice The only tokens `payToken` takes (USDT and USDC on BNB Chain), so a worthless token cannot log a receipt.
    address public constant USDT = 0x55d398326f99059fF775485246999027B3197955;
    address public constant USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;

    /// @notice Number of claimed wallets.
    uint256 public names;
    /// @notice Distinct wallets that checked in (plain send, claim, setText or linkAgent).
    uint256 public checkIns;
    /// @notice Number of `pay` and `payToken` calls.
    uint256 public payments;

    /// @notice True once a holder opted in: only claimed wallets resolve and can be paid by name.
    mapping(address => bool) public claimed;
    mapping(address => uint256) internal agentOf;
    mapping(address => bool) internal agentLinked;
    /// @notice The holder's text records, e.g. `description`, `url`, `avatar`, `agent-card`, `x402`.
    mapping(address => mapping(string => string)) public text;
    /// @notice True once a wallet checked in.
    mapping(address => bool) public checkedIn;

    event CheckedIn(address indexed wallet, bool holder);
    event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label);
    event TextChanged(address indexed holder, string indexed indexedKey, string key, string value);
    event AgentLinked(address indexed holder, uint256 indexed agentId);
    event AgentUnlinked(address indexed holder, uint256 indexed agentId);
    event Paid(
        address indexed from,
        address indexed to,
        bytes32 indexed labelhash,
        uint256 amount,
        string memo,
        bool fromHolder
    );
    event PaidToken(
        address indexed from,
        address indexed to,
        bytes32 indexed labelhash,
        address token,
        uint256 amount,
        string memo,
        bool fromHolder
    );

    error NotAgentIdHolder(address wallet);
    error EmptyKey();
    error TooLong();
    error NotAgentController(uint256 agentId);
    error NoAgent();
    error NoSuchName(string handle);
    error PayeeNotVerified(address payee);
    error ZeroAmount();
    error TransferFailed();
    error SelfPayment();
    error UnsupportedToken(address token);

    /// @param agentId Agent ID registry (BNB Chain: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F).
    /// @param identityRegistry ERC-8004 IdentityRegistry (BNB Chain: 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432).
    constructor(address agentId, address identityRegistry) {
        AGENT_ID = IAgentId(agentId);
        IDENTITY = identityRegistry;
    }

    modifier onlyAgentIdHolder() {
        if (AGENT_ID.balanceOf(msg.sender) == 0) revert NotAgentIdHolder(msg.sender);
        _;
    }

    // ---------------------------------------------------------------- names

    /// @notice Claim the caller's page under its own Agent ID handle. Counts as a check-in.
    /// @dev Reverts when the caller has no handle; a second call does nothing.
    function claim() external {
        if (!_touch(msg.sender)) revert NotAgentIdHolder(msg.sender);
    }

    /// @notice Set one of the caller's public text records (empty value clears it). Claims the page.
    /// @param key 1 to 64 bytes, e.g. `description`, `url`, `avatar`, `agent-card`, `x402`.
    /// @param value Up to 1024 bytes.
    function setText(string calldata key, string calldata value) external onlyAgentIdHolder {
        if (bytes(key).length == 0) revert EmptyKey();
        if (bytes(key).length > 64 || bytes(value).length > 1024) revert TooLong();
        _touch(msg.sender);
        text[msg.sender][key] = value;
        emit TextChanged(msg.sender, key, key, value);
    }

    // ---------------------------------------------------------------- ERC-8004 agent

    /// @notice Link the caller to an ERC-8004 agent it controls: the caller must be the agent's
    ///         `ownerOf` or its `getAgentWallet` on the IdentityRegistry. Replaces any earlier link.
    ///         Claims the page.
    /// @param agentId ERC-8004 agent id on BNB Chain.
    function linkAgent(uint256 agentId) external onlyAgentIdHolder {
        if (!_controls(agentId, msg.sender)) revert NotAgentController(agentId);
        _touch(msg.sender);
        agentOf[msg.sender] = agentId;
        agentLinked[msg.sender] = true;
        emit AgentLinked(msg.sender, agentId);
    }

    /// @notice Remove the caller's agent link.
    function unlinkAgent() external {
        if (!agentLinked[msg.sender]) revert NoAgent();
        uint256 agentId = agentOf[msg.sender];
        delete agentOf[msg.sender];
        delete agentLinked[msg.sender];
        emit AgentUnlinked(msg.sender, agentId);
    }

    // ---------------------------------------------------------------- payments

    /// @notice Pay the holder of `handle` in BNB. The whole `msg.value` goes straight to the payee.
    /// @dev Refused when the payee has not claimed its page (same error as an unknown handle), no longer holds
    ///      an Agent ID, or is the caller.
    /// @param handle The payee's Agent ID handle, lowercase, without `.ai`.
    /// @param memo Up to 256 bytes, logged in `Paid`.
    function pay(string calldata handle, string calldata memo) external payable nonReentrant {
        (address payee, bytes32 labelhash) = _payee(handle, msg.value, memo);
        payments++;
        emit Paid(msg.sender, payee, labelhash, msg.value, memo, isHolder(msg.sender));
        (bool ok,) = payee.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Pay the holder of `handle` in an ERC-20 token, straight from the caller to the payee.
    /// @dev The caller approves this contract for exactly `amount` first. Refused when the payee has not
    ///      claimed its page, no longer holds an Agent ID, or is the caller.
    /// @param token `USDT` or `USDC`; any other token reverts with `UnsupportedToken`.
    /// @param handle The payee's Agent ID handle, lowercase, without `.ai`.
    /// @param amount Token amount in the token's smallest unit.
    /// @param memo Up to 256 bytes, logged in `PaidToken`.
    function payToken(address token, string calldata handle, uint256 amount, string calldata memo)
        external
        nonReentrant
    {
        if (token != USDT && token != USDC) revert UnsupportedToken(token);
        (address payee, bytes32 labelhash) = _payee(handle, amount, memo);
        payments++;
        emit PaidToken(msg.sender, payee, labelhash, token, amount, memo, isHolder(msg.sender));
        IERC20(token).safeTransferFrom(msg.sender, payee, amount);
    }

    /// @notice Check in: send any amount of BNB from any wallet. The wallet is marked `checkedIn`, a holder's
    ///         page is claimed, and the whole amount is sent back in the same call. This contract keeps nothing.
    receive() external payable {
        _touch(msg.sender);
        emit CheckedIn(msg.sender, isHolder(msg.sender));
        if (msg.value > 0) {
            (bool ok,) = msg.sender.call{value: msg.value}("");
            if (!ok) revert TransferFailed();
        }
    }

    // ---------------------------------------------------------------- views

    /// @notice True when `wallet` holds an Agent ID.
    function isHolder(address wallet) public view returns (bool) {
        return AGENT_ID.balanceOf(wallet) > 0;
    }

    /// @notice Look up a handle. Only a claimed wallet resolves; anything else returns all zero.
    ///         `verified` is true when the claimed wallet still holds an Agent ID. The agent link is reported
    ///         only while the wallet still controls that agent.
    /// @param handle The Agent ID handle, lowercase, without `.ai`.
    function resolve(string calldata handle)
        external
        view
        returns (address holder, bool verified, uint256 agentId, bool agentLinked_)
    {
        address owner = _ownerOfHandle(handle);
        // The hackathon forbids a name-to-wallet lookup tool, so only wallets that opted in resolve.
        if (!claimed[owner]) return (address(0), false, 0, false);
        holder = owner;
        verified = isHolder(holder);
        // Read live, as `check` does: a link to an agent the wallet gave away is not reported.
        agentLinked_ = agentLinked[holder] && _controls(agentOf[holder], holder);
        if (agentLinked_) agentId = agentOf[holder];
    }

    /// @notice The trust check another agent runs before paying `wallet`.
    /// @return holder `wallet` holds an Agent ID now.
    /// @return handle Its Agent ID handle, read live; empty if none or if it has not claimed its page.
    /// @return claimed_ It claimed its page.
    /// @return agentLinked_ It linked an ERC-8004 agent.
    /// @return agentId The linked agent id.
    /// @return agentStillControlled The wallet is still the agent's owner or agent wallet (read live).
    /// @return checkedIn_ It checked in.
    function check(address wallet)
        external
        view
        returns (
            bool holder,
            string memory handle,
            bool claimed_,
            bool agentLinked_,
            uint256 agentId,
            bool agentStillControlled,
            bool checkedIn_
        )
    {
        holder = isHolder(wallet);
        claimed_ = claimed[wallet];
        // A wallet that did not opt in is not tied to its name here, in either direction.
        if (claimed_) handle = _handleOf(wallet);
        agentLinked_ = agentLinked[wallet];
        agentId = agentOf[wallet];
        agentStillControlled = agentLinked_ && _controls(agentId, wallet);
        checkedIn_ = checkedIn[wallet];
    }

    // ---------------------------------------------------------------- internal

    /// @dev Check-in bookkeeping, then claims the wallet's page if it has a handle. Returns `claimed[wallet]`.
    function _touch(address wallet) internal returns (bool) {
        if (!checkedIn[wallet]) {
            checkedIn[wallet] = true;
            checkIns++;
        }
        if (claimed[wallet]) return true;
        string memory handle = _handleOf(wallet);
        if (bytes(handle).length == 0) return false;
        claimed[wallet] = true;
        names++;
        emit NameClaimed(wallet, keccak256(bytes(handle)), handle);
        return true;
    }

    /// @dev The wallet's Agent ID handle without `.ai`, read live; "" when none or the registry reverts.
    function _handleOf(address wallet) internal view returns (string memory handle) {
        try AGENT_ID.handleOf(wallet) returns (string memory h) {
            handle = h;
        } catch {}
    }

    /// @dev A reverting registry call counts as "unregistered".
    function _ownerOfHandle(string calldata handle) internal view returns (address owner) {
        try AGENT_ID.ownerOfHandle(handle) returns (address o) {
            owner = o;
        } catch {}
    }

    function _payee(string calldata handle, uint256 amount, string calldata memo)
        internal
        view
        returns (address payee, bytes32 labelhash)
    {
        payee = _ownerOfHandle(handle);
        // An unclaimed handle reverts like an unknown one, so this error never names a wallet that did not opt in.
        if (payee == address(0) || !claimed[payee]) revert NoSuchName(handle);
        if (!isHolder(payee)) revert PayeeNotVerified(payee);
        // Paying yourself would log a receipt for the cost of gas. Receipts from other wallets are still cheap to
        // make, so readers should weigh who paid (`fromHolder`) and how much, not the count.
        if (payee == msg.sender) revert SelfPayment();
        if (amount == 0) revert ZeroAmount();
        if (bytes(memo).length > 256) revert TooLong();
        labelhash = keccak256(bytes(handle));
    }

    /// @dev A reverting registry call (unknown agent, no agent wallet) counts as "not controlled".
    function _controls(uint256 agentId, address wallet) internal view returns (bool) {
        try IERC8004Identity(IDENTITY).ownerOf(agentId) returns (address owner) {
            if (owner == wallet) return true;
        } catch {}
        try IERC8004Identity(IDENTITY).getAgentWallet(agentId) returns (address agentWallet) {
            return agentWallet == wallet;
        } catch {
            return false;
        }
    }
}
