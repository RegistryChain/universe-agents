// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {UniverseNames} from "../src/UniverseNames.sol";

/// Agent ID stand-in: `register` mints a handle; `burn` models a holder that lost its Agent ID;
/// `setRevertAll` makes every read revert.
contract MockAgentId {
    mapping(address => uint256) public balances;
    mapping(address => string) public handles;
    mapping(string => address) public owners;
    bool public revertAll;

    function register(address to, string calldata handle) external {
        balances[to] = 1;
        handles[to] = handle;
        owners[handle] = to;
    }

    /// An Agent ID without a handle.
    function mint(address to) external {
        balances[to] = 1;
    }

    function burn(address from) external {
        balances[from] = 0;
    }

    function setRevertAll(bool on) external {
        revertAll = on;
    }

    function balanceOf(address wallet) external view returns (uint256) {
        require(!revertAll, "reverted");
        return balances[wallet];
    }

    function handleOf(address wallet) external view returns (string memory) {
        require(!revertAll, "reverted");
        return handles[wallet];
    }

    function ownerOfHandle(string calldata handle) external view returns (address) {
        require(!revertAll, "reverted");
        return owners[handle];
    }
}

/// ERC-8004 IdentityRegistry stand-in: `ownerOf` reverts for unknown agents, both reads can be forced to revert.
contract MockIdentity {
    mapping(uint256 => address) public owners;
    mapping(uint256 => address) public wallets;
    bool public revertAll;

    function set(uint256 agentId, address owner, address wallet) external {
        owners[agentId] = owner;
        wallets[agentId] = wallet;
    }

    function setRevertAll(bool on) external {
        revertAll = on;
    }

    function ownerOf(uint256 agentId) external view returns (address) {
        require(!revertAll && owners[agentId] != address(0), "ERC721NonexistentToken");
        return owners[agentId];
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        require(!revertAll, "reverted");
        return wallets[agentId];
    }
}

contract MockToken is ERC20 {
    constructor() ERC20("Tether USD", "USDT") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// A payee contract: claims its page, then on receipt either re-enters `pay` (error kept) or rejects the transfer.
contract TrickyPayee {
    UniverseNames immutable names;
    bool public reject;
    bytes public reentryError;

    constructor(UniverseNames names_) {
        names = names_;
    }

    function claim() external {
        names.claim();
    }

    function setReject(bool on) external {
        reject = on;
    }

    receive() external payable {
        require(!reject, "no thanks");
        try names.pay{value: msg.value}("tricky", "again") {}
        catch (bytes memory err) {
            reentryError = err;
        }
    }
}

/// A contract with no `receive`: a check-in refund to it fails.
contract NoReceive {
    function ping(address to) external payable returns (bool ok, bytes memory ret) {
        (ok, ret) = to.call{value: msg.value}("");
    }
}

contract UniverseNamesTest is Test {
    UniverseNames names;
    MockAgentId agentIdNft;
    MockIdentity identity;
    MockToken usdt;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol"); // no Agent ID

    string constant ALICE = "alice";
    string constant BOB = "bob42";
    uint256 constant AGENT = 7;

    function setUp() public {
        agentIdNft = new MockAgentId();
        identity = new MockIdentity();
        names = new UniverseNames(address(agentIdNft), address(identity));
        // payToken takes only the BNB Chain USDT and USDC addresses, so the mock token lives at USDT's.
        vm.etch(names.USDT(), address(new MockToken()).code);
        usdt = MockToken(names.USDT());
        agentIdNft.register(alice, ALICE);
        agentIdNft.register(bob, BOB);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
    }

    function _claim(address who) internal {
        vm.prank(who);
        names.claim();
    }

    // ---------------------------------------------------------------- setup

    function test_immutables() public view {
        assertEq(address(names.AGENT_ID()), address(agentIdNft));
        assertEq(names.IDENTITY(), address(identity));
    }

    // ---------------------------------------------------------------- claim

    function test_claim_emitsOnceAndCountsOnce() public {
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(alice, keccak256(bytes(ALICE)), ALICE);
        _claim(alice);
        assertTrue(names.claimed(alice));
        assertEq(names.names(), 1);
        assertTrue(names.checkedIn(alice));
        assertEq(names.checkIns(), 1);

        vm.recordLogs();
        _claim(alice); // no-op, no revert
        assertEq(vm.getRecordedLogs().length, 0);
        assertEq(names.names(), 1);
        assertEq(names.checkIns(), 1);

        _claim(bob);
        assertEq(names.names(), 2);
        assertEq(names.checkIns(), 2);
    }

    function test_claim_revertsForNonHolder() public {
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol));
        names.claim();
        assertFalse(names.checkedIn(carol));
    }

    function test_claim_revertsForHolderWithoutHandle() public {
        agentIdNft.mint(carol);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol));
        names.claim();
    }

    function test_claim_revertsWhenRegistryReverts() public {
        agentIdNft.setRevertAll(true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, alice));
        names.claim();
    }

    function test_claim_afterCheckInWithoutHandle() public {
        vm.prank(carol);
        (bool ok,) = address(names).call{value: 1}("");
        assertTrue(ok);
        assertTrue(names.checkedIn(carol));
        assertFalse(names.claimed(carol));
        assertEq(names.names(), 0);

        agentIdNft.register(carol, "carol");
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(carol, keccak256("carol"), "carol");
        _claim(carol);
        assertTrue(names.claimed(carol));
        assertEq(names.names(), 1);
        assertEq(names.checkIns(), 1); // same wallet counted once
    }

    // ---------------------------------------------------------------- text records

    function test_setText() public {
        vm.expectEmit(address(names));
        emit UniverseNames.TextChanged(alice, "description", "description", "hello");
        vm.prank(alice);
        names.setText("description", "hello");
        assertEq(names.text(alice, "description"), "hello");

        vm.startPrank(alice);
        names.setText(_repeat("k", 64), _repeat("v", 1024)); // both limits are inclusive
        vm.expectRevert(UniverseNames.EmptyKey.selector);
        names.setText("", "x");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.setText(_repeat("k", 65), "x");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.setText("url", _repeat("v", 1025));
        vm.stopPrank();
    }

    function test_setText_autoClaims() public {
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(alice, keccak256(bytes(ALICE)), ALICE);
        vm.prank(alice);
        names.setText("url", "https://alice.example");
        assertTrue(names.claimed(alice));
        assertEq(names.names(), 1);
        vm.prank(alice);
        names.setText("url", "https://alice.example/2");
        assertEq(names.names(), 1);
    }

    function test_setText_registryHandleRevertStillWrites() public {
        // balanceOf works, handleOf reverts: the record is written, the page is not claimed
        vm.mockCallRevert(
            address(agentIdNft), abi.encodeCall(MockAgentId.handleOf, (alice)), "down"
        );
        vm.prank(alice);
        names.setText("url", "x");
        assertEq(names.text(alice, "url"), "x");
        assertFalse(names.claimed(alice));
        assertTrue(names.checkedIn(alice));
    }

    function test_setText_revertsForNonHolder() public {
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol));
        names.setText("url", "x");
    }

    // ---------------------------------------------------------------- agent link

    function test_linkAgent_viaOwner_autoClaims() public {
        identity.set(AGENT, alice, address(0));
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(alice, keccak256(bytes(ALICE)), ALICE);
        vm.expectEmit(address(names));
        emit UniverseNames.AgentLinked(alice, AGENT);
        vm.prank(alice);
        names.linkAgent(AGENT);
        assertTrue(names.claimed(alice));
        (,,,, uint256 agentId, bool stillControlled,) = names.check(alice);
        assertEq(agentId, AGENT);
        assertTrue(stillControlled);
    }

    function test_linkAgent_viaAgentWallet() public {
        identity.set(AGENT, carol, alice);
        vm.prank(alice);
        names.linkAgent(AGENT);
        (, bool linked,,) = _check(alice);
        assertTrue(linked);
    }

    function test_linkAgent_revertsWhenNotController() public {
        identity.set(AGENT, carol, carol);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentController.selector, AGENT));
        names.linkAgent(AGENT);
        assertFalse(names.claimed(alice)); // the revert undid the claim
    }

    function test_linkAgent_registryRevertCountsAsNo() public {
        identity.set(AGENT, alice, alice);
        identity.setRevertAll(true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentController.selector, AGENT));
        names.linkAgent(AGENT);
    }

    function test_linkAgent_revertsForNonHolder() public {
        identity.set(AGENT, carol, address(0));
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol));
        names.linkAgent(AGENT);
    }

    function test_agentStillControlled_falseAfterAgentMoves() public {
        identity.set(AGENT, alice, address(0));
        vm.prank(alice);
        names.linkAgent(AGENT);
        identity.set(AGENT, bob, bob); // agent transferred away
        (, bool linked, uint256 agentId, bool stillControlled) = _check(alice);
        assertTrue(linked);
        assertEq(agentId, AGENT);
        assertFalse(stillControlled);

        identity.setRevertAll(true); // a reverting registry also reads as "not controlled"
        (,,, stillControlled) = _check(alice);
        assertFalse(stillControlled);
    }

    function test_unlinkAgent() public {
        identity.set(AGENT, alice, address(0));
        vm.startPrank(alice);
        names.linkAgent(AGENT);
        vm.expectEmit(address(names));
        emit UniverseNames.AgentUnlinked(alice, AGENT);
        names.unlinkAgent();
        vm.expectRevert(UniverseNames.NoAgent.selector);
        names.unlinkAgent();
        vm.stopPrank();
        (, bool linked, uint256 agentId, bool stillControlled) = _check(alice);
        assertFalse(linked);
        assertEq(agentId, 0);
        assertFalse(stillControlled);
    }

    // ---------------------------------------------------------------- check and resolve

    function test_check() public {
        (
            bool holder,
            string memory handle,
            bool claimed,
            bool linked,
            uint256 agentId,
            bool stillControlled,
            bool checkedIn
        ) = names.check(carol);
        assertFalse(holder);
        assertEq(handle, "");
        assertFalse(claimed);
        assertFalse(linked);
        assertEq(agentId, 0);
        assertFalse(stillControlled);
        assertFalse(checkedIn);

        // an unclaimed holder: a holder, but not tied to its name until it opts in
        (holder, handle, claimed,,,, checkedIn) = names.check(alice);
        assertTrue(holder);
        assertEq(handle, "");
        assertFalse(claimed);
        assertFalse(checkedIn);

        identity.set(AGENT, alice, address(0));
        vm.prank(alice);
        names.linkAgent(AGENT);
        (holder, handle, claimed, linked, agentId, stillControlled, checkedIn) = names.check(alice);
        assertTrue(holder);
        assertEq(handle, ALICE);
        assertTrue(claimed);
        assertTrue(linked);
        assertEq(agentId, AGENT);
        assertTrue(stillControlled);
        assertTrue(checkedIn);
    }

    function test_resolve_hidesUnclaimedShowsClaimed() public {
        (address holder, bool verified, uint256 agentId, bool linked) = names.resolve(ALICE);
        assertEq(holder, address(0)); // alice holds the handle but has not opted in
        assertFalse(verified);

        identity.set(AGENT, alice, address(0));
        vm.prank(alice);
        names.linkAgent(AGENT);
        (holder, verified, agentId, linked) = names.resolve(ALICE);
        assertEq(holder, alice);
        assertTrue(verified);
        assertEq(agentId, AGENT);
        assertTrue(linked);

        (holder, verified,,) = names.resolve("nobody");
        assertEq(holder, address(0));
        assertFalse(verified);
        (holder,,,) = names.resolve("ALICE"); // handles are lowercase
        assertEq(holder, address(0));

        identity.set(AGENT, bob, bob); // agent given away: the stored link is no longer reported
        (holder, verified, agentId, linked) = names.resolve(ALICE);
        assertEq(holder, alice);
        assertTrue(verified);
        assertEq(agentId, 0);
        assertFalse(linked);
        identity.set(AGENT, alice, address(0));

        agentIdNft.burn(alice); // claimed but no longer a holder: shown, not verified
        (holder, verified,,) = names.resolve(ALICE);
        assertEq(holder, alice);
        assertFalse(verified);

        agentIdNft.setRevertAll(true);
        (holder, verified,,) = names.resolve(ALICE);
        assertEq(holder, address(0));
        assertFalse(verified);
    }

    // ---------------------------------------------------------------- pay (BNB)

    function test_pay_forwardsValue() public {
        _claim(alice);
        uint256 before = alice.balance;
        vm.expectEmit(address(names));
        emit UniverseNames.Paid(carol, alice, keccak256(bytes(ALICE)), 1 ether, "invoice 1", false);
        vm.prank(carol);
        names.pay{value: 1 ether}(ALICE, "invoice 1");
        assertEq(alice.balance, before + 1 ether);
        assertEq(address(names).balance, 0);
        assertEq(names.payments(), 1);

        vm.expectEmit(address(names));
        emit UniverseNames.Paid(bob, alice, keccak256(bytes(ALICE)), 2, "", true);
        vm.prank(bob);
        names.pay{value: 2}(ALICE, "");
        assertEq(names.payments(), 2);
    }

    function test_pay_reverts() public {
        _claim(alice);
        vm.startPrank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "nobody"));
        names.pay{value: 1}("nobody", "");
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "ALICE"));
        names.pay{value: 1}("ALICE", "");
        vm.expectRevert(UniverseNames.ZeroAmount.selector);
        names.pay(ALICE, "");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.pay{value: 1}(ALICE, _repeat("m", 257));
        names.pay{value: 1}(ALICE, _repeat("m", 256));
        vm.stopPrank();
    }

    function test_pay_unclaimedHolderIsUnpayable() public {
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, BOB));
        names.pay{value: 1}(BOB, "");
        usdt.mint(carol, 10);
        vm.startPrank(carol);
        usdt.approve(address(names), 10);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, BOB));
        names.payToken(address(usdt), BOB, 10, "");
        vm.stopPrank();
    }

    function test_pay_registryRevertIsNoSuchName() public {
        _claim(alice);
        agentIdNft.setRevertAll(true);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, ALICE));
        names.pay{value: 1}(ALICE, "");
    }

    function test_payeeWhoLostAgentId_isUnpayable() public {
        _claim(alice);
        agentIdNft.burn(alice);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.PayeeNotVerified.selector, alice));
        names.pay{value: 1}(ALICE, "");
    }

    function test_pay_reentrantPayeeIsBlocked() public {
        TrickyPayee payee = new TrickyPayee(names);
        agentIdNft.register(address(payee), "tricky");
        payee.claim();

        vm.prank(carol);
        names.pay{value: 1 ether}("tricky", "");
        assertEq(
            payee.reentryError(),
            abi.encodeWithSelector(ReentrancyGuard.ReentrancyGuardReentrantCall.selector)
        );
        assertEq(names.payments(), 1);
        assertEq(address(payee).balance, 1 ether);
    }

    function test_pay_revertsWhenPayeeRejects() public {
        TrickyPayee payee = new TrickyPayee(names);
        agentIdNft.register(address(payee), "tricky");
        payee.claim();
        payee.setReject(true);

        vm.prank(carol);
        vm.expectRevert(UniverseNames.TransferFailed.selector);
        names.pay{value: 1}("tricky", "");
    }

    // ---------------------------------------------------------------- payToken

    function test_payToken_forwardsExactAmount() public {
        _claim(alice);
        usdt.mint(carol, 100e18);
        vm.startPrank(carol);
        usdt.approve(address(names), 25e18);
        vm.expectEmit(address(names));
        emit UniverseNames.PaidToken(
            carol, alice, keccak256(bytes(ALICE)), address(usdt), 25e18, "usdt", false
        );
        names.payToken(address(usdt), ALICE, 25e18, "usdt");
        vm.stopPrank();
        assertEq(usdt.balanceOf(alice), 25e18);
        assertEq(usdt.balanceOf(carol), 75e18);
        assertEq(usdt.balanceOf(address(names)), 0);
        assertEq(usdt.allowance(carol, address(names)), 0);
        assertEq(names.payments(), 1);
    }

    function test_payToken_reverts() public {
        _claim(alice);
        usdt.mint(carol, 100);
        vm.startPrank(carol);
        usdt.approve(address(names), 10);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "nobody"));
        names.payToken(address(usdt), "nobody", 10, "");
        vm.expectRevert(UniverseNames.ZeroAmount.selector);
        names.payToken(address(usdt), ALICE, 0, "");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.payToken(address(usdt), ALICE, 10, _repeat("m", 257));
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientAllowance.selector, address(names), 10, 11
            )
        );
        names.payToken(address(usdt), ALICE, 11, "");
        vm.stopPrank();
    }

    function test_payToken_revertsForOtherToken() public {
        _claim(alice);
        MockToken fake = new MockToken();
        fake.mint(carol, 100);
        vm.startPrank(carol);
        fake.approve(address(names), 10);
        vm.expectRevert(
            abi.encodeWithSelector(UniverseNames.UnsupportedToken.selector, address(fake))
        );
        names.payToken(address(fake), ALICE, 10, "");
        vm.stopPrank();
        assertEq(names.payments(), 0);
    }

    function test_pay_revertsForSelfPayment() public {
        _claim(alice);
        usdt.mint(alice, 10);
        vm.startPrank(alice);
        vm.expectRevert(UniverseNames.SelfPayment.selector);
        names.pay{value: 1}(ALICE, "");
        usdt.approve(address(names), 10);
        vm.expectRevert(UniverseNames.SelfPayment.selector);
        names.payToken(address(usdt), ALICE, 10, "");
        vm.stopPrank();
        assertEq(names.payments(), 0);
    }

    // ---------------------------------------------------------------- check-in (receive)

    function test_checkIn_nonHolder_refundsAndCountsOnce() public {
        uint256 before = carol.balance;
        vm.expectEmit(address(names));
        emit UniverseNames.CheckedIn(carol, false);
        vm.prank(carol);
        (bool ok,) = address(names).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(carol.balance, before); // value came back
        assertEq(address(names).balance, 0);
        assertTrue(names.checkedIn(carol));
        assertFalse(names.claimed(carol));
        assertEq(names.checkIns(), 1);
        assertEq(names.names(), 0);

        vm.prank(carol);
        (ok,) = address(names).call{value: 5}("");
        assertTrue(ok);
        assertEq(names.checkIns(), 1); // same wallet counted once
    }

    function test_checkIn_holder_claimsAndRefunds() public {
        uint256 before = alice.balance;
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(alice, keccak256(bytes(ALICE)), ALICE);
        vm.expectEmit(address(names));
        emit UniverseNames.CheckedIn(alice, true);
        vm.prank(alice);
        (bool ok,) = address(names).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(alice.balance, before);
        assertEq(address(names).balance, 0);
        assertTrue(names.claimed(alice));
        assertEq(names.names(), 1);
        assertEq(names.checkIns(), 1);

        vm.prank(alice);
        (ok,) = address(names).call("");
        assertTrue(ok);
        assertEq(names.names(), 1);
        assertEq(names.checkIns(), 1);
    }

    function test_checkIn_refundFailureReverts() public {
        NoReceive c = new NoReceive();
        (bool ok, bytes memory ret) = c.ping{value: 1}(address(names));
        assertFalse(ok);
        assertEq(ret, abi.encodeWithSelector(UniverseNames.TransferFailed.selector));
        assertFalse(names.checkedIn(address(c)));

        (ok,) = c.ping(address(names)); // zero value: nothing to refund, check-in works
        assertTrue(ok);
        assertTrue(names.checkedIn(address(c)));
    }

    // ---------------------------------------------------------------- utils

    function _check(address wallet)
        internal
        view
        returns (bool holder, bool linked, uint256 agentId, bool stillControlled)
    {
        (holder,,, linked, agentId, stillControlled,) = names.check(wallet);
    }

    function _repeat(string memory s, uint256 n) internal pure returns (string memory out) {
        bytes memory b = new bytes(n);
        for (uint256 i = 0; i < n; i++) {
            b[i] = bytes(s)[0];
        }
        out = string(b);
    }
}
