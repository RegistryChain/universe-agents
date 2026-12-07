// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The two reads this contract makes on the ERC-8004 IdentityRegistry.
interface IERC8004Identity {
    function ownerOf(uint256 agentId) external view returns (address);

    function getAgentWallet(uint256 agentId) external view returns (address);
}

/**
 * @title UniverseNames
 * @notice `<label>.universe.eth` names for Agentic Wallets on BNB Chain. Only a wallet that holds an
 *         Agent ID (`AGENT_ID.balanceOf(wallet) > 0`) can claim a name, set records or link its
 *         ERC-8004 agent, and only a wallet that still holds one can be paid by name.
 *         Agent ID names (`*.ai`) are never read or stored: the label is a separate name the holder picks.
 * @dev Owner permissions: none. No owner, admin, pause, upgrade, fee or token. This contract never keeps
 *      funds: payments go straight from payer to payee and a check-in send is refunded in the same call.
 *      The only privileged key is `SIGNER`: its EIP-712 permit is required to claim a new name
 *      (anti-squatting, reserved names). It cannot take, change or block an existing name, move funds or
 *      stop payments.
 */
contract UniverseNames is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 internal constant CLAIM_TYPEHASH =
        keccak256("Claim(address holder,string label,uint256 deadline)");

    /// @notice Agent ID: non-transferable ERC-721 (SPACE ID) that marks an Agentic Wallet.
    IERC721 public immutable AGENT_ID;
    /// @notice ERC-8004 IdentityRegistry, read for `linkAgent` and `check`.
    address public immutable IDENTITY;
    /// @notice Approves new names with an EIP-712 `Claim` permit. Nothing else.
    address public immutable SIGNER;
    /// @notice The only tokens `payToken` takes (USDT and USDC on BNB Chain), so a worthless token cannot log a receipt.
    address public constant USDT = 0x55d398326f99059fF775485246999027B3197955;
    address public constant USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;

    /// @notice Current number of claimed names.
    uint256 public names;
    /// @notice Distinct wallets that checked in (plain send or claim).
    uint256 public checkIns;
    /// @notice Number of `pay` and `payToken` calls.
    uint256 public payments;

    /// @notice The holder's label (empty = no name). One name per holder.
    mapping(address => string) public labelOf;
    /// @notice keccak256(label) to holder.
    mapping(bytes32 => address) public holderOf;
    mapping(address => uint256) internal agentOf;
    mapping(address => bool) internal agentLinked;
    /// @notice The holder's text records, e.g. `description`, `url`, `avatar`, `agent-card`, `x402`.
    mapping(address => mapping(string => string)) public text;
    /// @notice True once a wallet checked in or claimed a name.
    mapping(address => bool) public checkedIn;

    event CheckedIn(address indexed wallet, bool holder);
    event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label);
    event NameReleased(address indexed holder, bytes32 indexed labelhash, string label);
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
    error InvalidLabel(string label);
    error PermitExpired(uint256 deadline);
    error BadPermit();
    error NameTaken(string label);
    error AlreadyNamed(string label);
    error NoName();
    error EmptyKey();
    error TooLong();
    error NotAgentController(uint256 agentId);
    error NoAgent();
    error NoSuchName(string label);
    error PayeeNotVerified(address payee);
    error ZeroAmount();
    error TransferFailed();
    error SelfPayment();
    error UnsupportedToken(address token);

    /// @param agentId Agent ID contract (BNB Chain: 0x60b9262456de011f7d15a54cdd8c48baaa8b022f).
    /// @param identityRegistry ERC-8004 IdentityRegistry (BNB Chain: 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432).
    /// @param signer Key that signs claim permits.
    constructor(address agentId, address identityRegistry, address signer)
        EIP712("UniverseNames", "1")
    {
        AGENT_ID = IERC721(agentId);
        IDENTITY = identityRegistry;
        SIGNER = signer;
    }

    modifier onlyAgentIdHolder() {
        if (AGENT_ID.balanceOf(msg.sender) == 0) revert NotAgentIdHolder(msg.sender);
        _;
    }

    // ---------------------------------------------------------------- names

    /// @notice Claim `<label>.universe.eth` for the caller.
    /// @dev Needs an Agent ID, a valid label, a `Claim(holder=msg.sender,label,deadline)` permit from
    ///      `SIGNER` that has not expired, a free label and no name already held by the caller.
    ///      Counts as a check-in.
    /// @param label 5 to 63 bytes of a-z, 0-9 and `-`, no leading or trailing `-`, not starting with `0x`.
    /// @param deadline Unix time after which the permit is refused.
    /// @param signature 65-byte EIP-712 signature by `SIGNER`.
    function claim(string calldata label, uint256 deadline, bytes calldata signature)
        external
        onlyAgentIdHolder
    {
        if (!validLabel(label)) revert InvalidLabel(label);
        if (deadline < block.timestamp) revert PermitExpired(deadline);
        (address recovered, ECDSA.RecoverError err,) =
            ECDSA.tryRecoverCalldata(permitDigest(msg.sender, label, deadline), signature);
        if (err != ECDSA.RecoverError.NoError || recovered != SIGNER) revert BadPermit();
        bytes32 labelhash = keccak256(bytes(label));
        if (holderOf[labelhash] != address(0)) revert NameTaken(label);
        if (bytes(labelOf[msg.sender]).length != 0) revert AlreadyNamed(labelOf[msg.sender]);

        holderOf[labelhash] = msg.sender;
        labelOf[msg.sender] = label;
        names++;
        if (!checkedIn[msg.sender]) {
            checkedIn[msg.sender] = true;
            checkIns++;
        }
        emit NameClaimed(msg.sender, labelhash, label);
    }

    /// @notice Give up the caller's name so anyone with a new permit can claim it.
    /// @dev Text records and the agent link stay keyed by the caller's address.
    function release() external {
        string memory label = labelOf[msg.sender];
        if (bytes(label).length == 0) revert NoName();
        bytes32 labelhash = keccak256(bytes(label));
        delete holderOf[labelhash];
        delete labelOf[msg.sender];
        names--;
        emit NameReleased(msg.sender, labelhash, label);
    }

    /// @notice Set one of the caller's public text records (empty value clears it).
    /// @param key 1 to 64 bytes, e.g. `description`, `url`, `avatar`, `agent-card`, `x402`.
    /// @param value Up to 1024 bytes.
    function setText(string calldata key, string calldata value) external onlyAgentIdHolder {
        if (bytes(key).length == 0) revert EmptyKey();
        if (bytes(key).length > 64 || bytes(value).length > 1024) revert TooLong();
        text[msg.sender][key] = value;
        emit TextChanged(msg.sender, key, key, value);
    }

    // ---------------------------------------------------------------- ERC-8004 agent

    /// @notice Link the caller to an ERC-8004 agent it controls: the caller must be the agent's
    ///         `ownerOf` or its `getAgentWallet` on the IdentityRegistry. Replaces any earlier link.
    /// @param agentId ERC-8004 agent id on BNB Chain.
    function linkAgent(uint256 agentId) external onlyAgentIdHolder {
        if (!_controls(agentId, msg.sender)) revert NotAgentController(agentId);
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

    /// @notice Pay the holder of `label` in BNB. The whole `msg.value` goes straight to the payee.
    /// @dev Refused when the payee no longer holds an Agent ID, or is the caller.
    /// @param label The payee's universe label.
    /// @param memo Up to 256 bytes, logged in `Paid`.
    function pay(string calldata label, string calldata memo) external payable nonReentrant {
        (address payee, bytes32 labelhash) = _payee(label, msg.value, memo);
        payments++;
        emit Paid(msg.sender, payee, labelhash, msg.value, memo, isHolder(msg.sender));
        (bool ok,) = payee.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Pay the holder of `label` in an ERC-20 token, straight from the caller to the payee.
    /// @dev The caller approves this contract for exactly `amount` first. Refused when the payee no
    ///      longer holds an Agent ID, or is the caller.
    /// @param token `USDT` or `USDC`; any other token reverts with `UnsupportedToken`.
    /// @param label The payee's universe label.
    /// @param amount Token amount in the token's smallest unit.
    /// @param memo Up to 256 bytes, logged in `PaidToken`.
    function payToken(address token, string calldata label, uint256 amount, string calldata memo)
        external
        nonReentrant
    {
        if (token != USDT && token != USDC) revert UnsupportedToken(token);
        (address payee, bytes32 labelhash) = _payee(label, amount, memo);
        payments++;
        emit PaidToken(msg.sender, payee, labelhash, token, amount, memo, isHolder(msg.sender));
        IERC20(token).safeTransferFrom(msg.sender, payee, amount);
    }

    /// @notice Check in: send any amount of BNB from any wallet. The wallet is marked `checkedIn` and the
    ///         whole amount is sent back in the same call. This contract keeps nothing.
    receive() external payable {
        if (!checkedIn[msg.sender]) {
            checkedIn[msg.sender] = true;
            checkIns++;
        }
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

    /// @notice Look up a name. `verified` is false when nobody holds it or the holder no longer has an
    ///         Agent ID (the name stays recorded, but `pay` refuses it).
    /// @param label The universe label, without `.universe.eth`.
    function resolve(string calldata label)
        external
        view
        returns (address holder, bool verified, uint256 agentId, bool agentLinked_)
    {
        holder = holderOf[keccak256(bytes(label))];
        verified = holder != address(0) && isHolder(holder);
        agentId = agentOf[holder];
        agentLinked_ = agentLinked[holder];
    }

    /// @notice The trust check another agent runs before paying `wallet`.
    /// @return holder `wallet` holds an Agent ID now.
    /// @return label Its universe label (empty if none).
    /// @return agentLinked_ It linked an ERC-8004 agent.
    /// @return agentId The linked agent id.
    /// @return agentStillControlled The wallet is still the agent's owner or agent wallet (read live).
    /// @return checkedIn_ It checked in or claimed a name.
    function check(address wallet)
        external
        view
        returns (
            bool holder,
            string memory label,
            bool agentLinked_,
            uint256 agentId,
            bool agentStillControlled,
            bool checkedIn_
        )
    {
        holder = isHolder(wallet);
        label = labelOf[wallet];
        agentLinked_ = agentLinked[wallet];
        agentId = agentOf[wallet];
        agentStillControlled = agentLinked_ && _controls(agentId, wallet);
        checkedIn_ = checkedIn[wallet];
    }

    /// @notice Label rule: 5 to 63 bytes, only a-z, 0-9 and `-`, no leading or trailing `-`, and no `0x` at the
    ///         start (`UniverseRegistrar.validLabel` on Ethereum plus that last rule).
    function validLabel(string calldata label) public pure returns (bool) {
        bytes calldata b = bytes(label);
        if (b.length < 5 || b.length > 63 || b[0] == "-" || b[b.length - 1] == "-") return false;
        // A label shaped like a lowercase address would let a payment meant for that address go to the name's holder.
        if (b[0] == "0" && b[1] == "x") return false;
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            if (!((c >= "a" && c <= "z") || (c >= "0" && c <= "9") || c == "-")) return false;
        }
        return true;
    }

    /// @notice EIP-712 digest of `Claim(address holder,string label,uint256 deadline)` under the domain
    ///         ("UniverseNames", "1", chain id, this contract). `SIGNER` signs this digest.
    function permitDigest(address holder, string calldata label, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(CLAIM_TYPEHASH, holder, keccak256(bytes(label)), deadline))
        );
    }

    // ---------------------------------------------------------------- internal

    function _payee(string calldata label, uint256 amount, string calldata memo)
        internal
        view
        returns (address payee, bytes32 labelhash)
    {
        labelhash = keccak256(bytes(label));
        payee = holderOf[labelhash];
        if (payee == address(0)) revert NoSuchName(label);
        if (!isHolder(payee)) revert PayeeNotVerified(payee);
        // Paying yourself costs only gas, so it would inflate `payments` and the receipts the trust check counts.
        if (payee == msg.sender) revert SelfPayment();
        if (amount == 0) revert ZeroAmount();
        if (bytes(memo).length > 256) revert TooLong();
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
