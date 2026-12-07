// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {UniverseNames} from "../src/UniverseNames.sol";

/// Agent ID stand-in: only `balanceOf` is read; `burn` models a holder that lost its Agent ID.
contract MockAgentId {
    mapping(address => uint256) public balanceOf;

    function mint(address to) external {
        balanceOf[to] = 1;
    }

    function burn(address from) external {
        balanceOf[from] = 0;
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

/// A payee contract: claims a name, then on receipt either re-enters `pay` (error kept) or rejects the transfer.
contract TrickyPayee {
    UniverseNames immutable names;
    bool public reject;
    bytes public reentryError;

    constructor(UniverseNames names_) {
        names = names_;
    }

    function claim(string calldata label, uint256 deadline, bytes calldata sig) external {
        names.claim(label, deadline, sig);
    }

    function setReject(bool on) external {
        reject = on;
    }

    receive() external payable {
        require(!reject, "no thanks");
        try names.pay{value: msg.value}(names.labelOf(address(this)), "again") {}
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

    uint256 signerKey = 0x51617;
    address signer;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol"); // no Agent ID

    string constant LABEL = "alice-agent";
    uint256 constant AGENT = 7;

    function setUp() public {
        signer = vm.addr(signerKey);
        agentIdNft = new MockAgentId();
        identity = new MockIdentity();
        names = new UniverseNames(address(agentIdNft), address(identity), signer);
        // payToken takes only the BNB Chain USDT and USDC addresses, so the mock token lives at USDT's.
        vm.etch(names.USDT(), address(new MockToken()).code);
        usdt = MockToken(names.USDT());
        agentIdNft.mint(alice);
        agentIdNft.mint(bob);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
    }

    // ---------------------------------------------------------------- helpers

    function _sign(uint256 key, address holder, string memory label, uint256 deadline)
        internal
        view
        returns (bytes memory)
    {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, names.permitDigest(holder, label, deadline));
        return abi.encodePacked(r, s, v);
    }

    function _claim(address holder, string memory label) internal {
        uint256 deadline = block.timestamp + 30 minutes;
        bytes memory sig = _sign(signerKey, holder, label, deadline);
        vm.prank(holder);
        names.claim(label, deadline, sig);
    }

    function _expectClaimRevert(address who, string memory label, bytes memory err) internal {
        uint256 deadline = block.timestamp + 30 minutes;
        bytes memory sig = _sign(signerKey, who, label, deadline);
        vm.prank(who);
        vm.expectRevert(err);
        names.claim(label, deadline, sig);
    }

    // ---------------------------------------------------------------- setup and permit

    function test_immutables() public view {
        assertEq(address(names.AGENT_ID()), address(agentIdNft));
        assertEq(names.IDENTITY(), address(identity));
        assertEq(names.SIGNER(), signer);
    }

    function test_permitDigest_isStandardEip712() public view {
        bytes32 domain = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("UniverseNames"),
                keccak256("1"),
                block.chainid,
                address(names)
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Claim(address holder,string label,uint256 deadline)"),
                alice,
                keccak256(bytes(LABEL)),
                uint256(123)
            )
        );
        assertEq(
            names.permitDigest(alice, LABEL, 123),
            keccak256(abi.encodePacked("\x19\x01", domain, structHash))
        );
    }

    function test_validLabel() public view {
        assertTrue(names.validLabel("abcde"));
        assertTrue(names.validLabel("a-1-b"));
        assertTrue(names.validLabel(_repeat("a", 63)));
        assertFalse(names.validLabel("abcd")); // too short
        assertFalse(names.validLabel(_repeat("a", 64))); // too long
        assertFalse(names.validLabel("-abcde"));
        assertFalse(names.validLabel("abcde-"));
        assertFalse(names.validLabel("Abcde"));
        assertFalse(names.validLabel("abc.ai"));
        assertFalse(names.validLabel("abc_de"));
        assertFalse(names.validLabel("0x6b0947c7751367c8fe8e79f665dc27839e0812c7")); // looks like an address
        assertFalse(names.validLabel("0xbob"));
        assertTrue(names.validLabel("x0bob"));
        assertTrue(names.validLabel("0-xbob"));
    }

    // ---------------------------------------------------------------- claim

    function test_claim() public {
        uint256 deadline = block.timestamp + 30 minutes;
        bytes memory sig = _sign(signerKey, alice, LABEL, deadline);
        vm.expectEmit(address(names));
        emit UniverseNames.NameClaimed(alice, keccak256(bytes(LABEL)), LABEL);
        vm.prank(alice);
        names.claim(LABEL, deadline, sig);

        assertEq(names.labelOf(alice), LABEL);
        assertEq(names.holderOf(keccak256(bytes(LABEL))), alice);
        assertEq(names.names(), 1);
        assertTrue(names.checkedIn(alice));
        assertEq(names.checkIns(), 1);
        (address holder, bool verified, uint256 agentId, bool linked) = names.resolve(LABEL);
        assertEq(holder, alice);
        assertTrue(verified);
        assertEq(agentId, 0);
        assertFalse(linked);
    }

    function test_claim_deadlineNowIsAccepted() public {
        bytes memory sig = _sign(signerKey, alice, LABEL, block.timestamp);
        vm.prank(alice);
        names.claim(LABEL, block.timestamp, sig);
        assertEq(names.labelOf(alice), LABEL);
    }

    function test_claim_revertsForNonHolder() public {
        _expectClaimRevert(
            carol, LABEL, abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol)
        );
    }

    function test_claim_revertsForInvalidLabel() public {
        _expectClaimRevert(
            alice, "abc.ai", abi.encodeWithSelector(UniverseNames.InvalidLabel.selector, "abc.ai")
        );
    }

    function test_claim_revertsForExpiredPermit() public {
        vm.warp(1_000_000);
        uint256 deadline = block.timestamp - 1;
        bytes memory sig = _sign(signerKey, alice, LABEL, deadline);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.PermitExpired.selector, deadline));
        names.claim(LABEL, deadline, sig);
    }

    function test_claim_revertsForWrongSigner() public {
        uint256 deadline = block.timestamp + 30 minutes;
        bytes memory sig = _sign(0xBAD, alice, LABEL, deadline);
        vm.prank(alice);
        vm.expectRevert(UniverseNames.BadPermit.selector);
        names.claim(LABEL, deadline, sig);
    }

    function test_claim_revertsForMalformedSignature() public {
        vm.prank(alice);
        vm.expectRevert(UniverseNames.BadPermit.selector);
        names.claim(LABEL, block.timestamp, new bytes(64));
    }

    function test_claim_permitForAnotherHolderIsUseless() public {
        uint256 deadline = block.timestamp + 30 minutes;
        bytes memory aliceSig = _sign(signerKey, alice, LABEL, deadline);
        vm.prank(bob);
        vm.expectRevert(UniverseNames.BadPermit.selector);
        names.claim(LABEL, deadline, aliceSig);
    }

    function test_claim_revertsWhenTaken() public {
        _claim(alice, LABEL);
        _expectClaimRevert(
            bob, LABEL, abi.encodeWithSelector(UniverseNames.NameTaken.selector, LABEL)
        );
    }

    function test_claim_revertsWhenAlreadyNamed() public {
        _claim(alice, LABEL);
        _expectClaimRevert(
            alice, "second", abi.encodeWithSelector(UniverseNames.AlreadyNamed.selector, LABEL)
        );
    }

    function test_claim_afterCheckInCountsWalletOnce() public {
        vm.prank(alice);
        (bool ok,) = address(names).call{value: 1}("");
        assertTrue(ok);
        _claim(alice, LABEL);
        assertEq(names.checkIns(), 1);
    }

    // ---------------------------------------------------------------- release

    function test_release_thenReclaimBySomeoneElse() public {
        _claim(alice, LABEL);
        vm.prank(alice);
        names.setText("url", "https://alice.example");

        vm.expectEmit(address(names));
        emit UniverseNames.NameReleased(alice, keccak256(bytes(LABEL)), LABEL);
        vm.prank(alice);
        names.release();
        assertEq(names.labelOf(alice), "");
        assertEq(names.holderOf(keccak256(bytes(LABEL))), address(0));
        assertEq(names.names(), 0);

        _claim(bob, LABEL);
        (address holder, bool verified,,) = names.resolve(LABEL);
        assertEq(holder, bob);
        assertTrue(verified);
        assertEq(names.names(), 1);
        assertEq(names.text(alice, "url"), "https://alice.example"); // records stay with the address
        assertEq(names.text(bob, "url"), "");
    }

    function test_release_revertsWithoutName() public {
        vm.prank(alice);
        vm.expectRevert(UniverseNames.NoName.selector);
        names.release();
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

    function test_setText_revertsForNonHolder() public {
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentIdHolder.selector, carol));
        names.setText("url", "x");
    }

    // ---------------------------------------------------------------- agent link

    function test_linkAgent_viaOwner() public {
        identity.set(AGENT, alice, address(0));
        vm.expectEmit(address(names));
        emit UniverseNames.AgentLinked(alice, AGENT);
        vm.prank(alice);
        names.linkAgent(AGENT);
        (,,, uint256 agentId, bool stillControlled,) = names.check(alice);
        assertEq(agentId, AGENT);
        assertTrue(stillControlled);
    }

    function test_linkAgent_viaAgentWallet() public {
        identity.set(AGENT, carol, alice);
        vm.prank(alice);
        names.linkAgent(AGENT);
        (, bool linked,,) = _resolveCheck(alice);
        assertTrue(linked);
    }

    function test_linkAgent_revertsWhenNotController() public {
        identity.set(AGENT, carol, carol);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NotAgentController.selector, AGENT));
        names.linkAgent(AGENT);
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
        (,, bool linked, uint256 agentId, bool stillControlled,) = names.check(alice);
        assertTrue(linked);
        assertEq(agentId, AGENT);
        assertFalse(stillControlled);

        identity.setRevertAll(true); // a reverting registry also reads as "not controlled"
        (,,,, stillControlled,) = names.check(alice);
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
        (, bool linked, uint256 agentId, bool stillControlled) = _resolveCheck(alice);
        assertFalse(linked);
        assertEq(agentId, 0);
        assertFalse(stillControlled);
    }

    function test_check_unknownWallet() public view {
        (
            bool holder,
            string memory label,
            bool linked,
            uint256 agentId,
            bool stillControlled,
            bool checkedIn
        ) = names.check(carol);
        assertFalse(holder);
        assertEq(label, "");
        assertFalse(linked);
        assertEq(agentId, 0);
        assertFalse(stillControlled);
        assertFalse(checkedIn);
    }

    // ---------------------------------------------------------------- pay (BNB)

    function test_pay_forwardsValue() public {
        _claim(alice, LABEL);
        uint256 before = alice.balance;
        vm.expectEmit(address(names));
        emit UniverseNames.Paid(carol, alice, keccak256(bytes(LABEL)), 1 ether, "invoice 1", false);
        vm.prank(carol);
        names.pay{value: 1 ether}(LABEL, "invoice 1");
        assertEq(alice.balance, before + 1 ether);
        assertEq(address(names).balance, 0);
        assertEq(names.payments(), 1);

        vm.expectEmit(address(names));
        emit UniverseNames.Paid(bob, alice, keccak256(bytes(LABEL)), 2, "", true);
        vm.prank(bob);
        names.pay{value: 2}(LABEL, "");
        assertEq(names.payments(), 2);
    }

    function test_pay_reverts() public {
        _claim(alice, LABEL);
        vm.startPrank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "nobody"));
        names.pay{value: 1}("nobody", "");
        vm.expectRevert(UniverseNames.ZeroAmount.selector);
        names.pay(LABEL, "");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.pay{value: 1}(LABEL, _repeat("m", 257));
        names.pay{value: 1}(LABEL, _repeat("m", 256));
        vm.stopPrank();
    }

    function test_payeeWhoLostAgentId_isUnverifiedAndUnpayable() public {
        _claim(alice, LABEL);
        agentIdNft.burn(alice);
        (address holder, bool verified,,) = names.resolve(LABEL);
        assertEq(holder, alice); // still recorded
        assertFalse(verified);

        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.PayeeNotVerified.selector, alice));
        names.pay{value: 1}(LABEL, "");
        usdt.mint(carol, 10);
        vm.startPrank(carol);
        usdt.approve(address(names), 10);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.PayeeNotVerified.selector, alice));
        names.payToken(address(usdt), LABEL, 10, "");
        vm.stopPrank();
    }

    function test_pay_reentrantPayeeIsBlocked() public {
        TrickyPayee payee = new TrickyPayee(names);
        agentIdNft.mint(address(payee));
        uint256 deadline = block.timestamp + 30 minutes;
        payee.claim("tricky", deadline, _sign(signerKey, address(payee), "tricky", deadline));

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
        agentIdNft.mint(address(payee));
        uint256 deadline = block.timestamp + 30 minutes;
        payee.claim("tricky", deadline, _sign(signerKey, address(payee), "tricky", deadline));
        payee.setReject(true);

        vm.prank(carol);
        vm.expectRevert(UniverseNames.TransferFailed.selector);
        names.pay{value: 1}("tricky", "");
    }

    // ---------------------------------------------------------------- payToken

    function test_payToken_forwardsExactAmount() public {
        _claim(alice, LABEL);
        usdt.mint(carol, 100e18);
        vm.startPrank(carol);
        usdt.approve(address(names), 25e18);
        vm.expectEmit(address(names));
        emit UniverseNames.PaidToken(
            carol, alice, keccak256(bytes(LABEL)), address(usdt), 25e18, "usdt", false
        );
        names.payToken(address(usdt), LABEL, 25e18, "usdt");
        vm.stopPrank();
        assertEq(usdt.balanceOf(alice), 25e18);
        assertEq(usdt.balanceOf(carol), 75e18);
        assertEq(usdt.balanceOf(address(names)), 0);
        assertEq(usdt.allowance(carol, address(names)), 0);
        assertEq(names.payments(), 1);
    }

    function test_payToken_reverts() public {
        _claim(alice, LABEL);
        usdt.mint(carol, 100);
        vm.startPrank(carol);
        usdt.approve(address(names), 10);
        vm.expectRevert(abi.encodeWithSelector(UniverseNames.NoSuchName.selector, "nobody"));
        names.payToken(address(usdt), "nobody", 10, "");
        vm.expectRevert(UniverseNames.ZeroAmount.selector);
        names.payToken(address(usdt), LABEL, 0, "");
        vm.expectRevert(UniverseNames.TooLong.selector);
        names.payToken(address(usdt), LABEL, 10, _repeat("m", 257));
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientAllowance.selector, address(names), 10, 11
            )
        );
        names.payToken(address(usdt), LABEL, 11, "");
        vm.stopPrank();
    }

    function test_payToken_revertsForOtherToken() public {
        _claim(alice, LABEL);
        MockToken fake = new MockToken();
        fake.mint(carol, 100);
        vm.startPrank(carol);
        fake.approve(address(names), 10);
        vm.expectRevert(
            abi.encodeWithSelector(UniverseNames.UnsupportedToken.selector, address(fake))
        );
        names.payToken(address(fake), LABEL, 10, "");
        vm.stopPrank();
        assertEq(names.payments(), 0);
    }

    function test_pay_revertsForSelfPayment() public {
        _claim(alice, LABEL);
        usdt.mint(alice, 10);
        vm.startPrank(alice);
        vm.expectRevert(UniverseNames.SelfPayment.selector);
        names.pay{value: 1}(LABEL, "");
        usdt.approve(address(names), 10);
        vm.expectRevert(UniverseNames.SelfPayment.selector);
        names.payToken(address(usdt), LABEL, 10, "");
        vm.stopPrank();
        assertEq(names.payments(), 0);
    }

    // ---------------------------------------------------------------- check-in (receive)

    function test_checkIn_refundsAndCountsOnce() public {
        uint256 before = carol.balance;
        vm.expectEmit(address(names));
        emit UniverseNames.CheckedIn(carol, false);
        vm.prank(carol);
        (bool ok,) = address(names).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(carol.balance, before); // value came back
        assertEq(address(names).balance, 0);
        assertTrue(names.checkedIn(carol));
        assertEq(names.checkIns(), 1);

        vm.prank(carol);
        (ok,) = address(names).call{value: 5}("");
        assertTrue(ok);
        assertEq(names.checkIns(), 1); // same wallet counted once

        vm.expectEmit(address(names));
        emit UniverseNames.CheckedIn(alice, true);
        vm.prank(alice);
        (ok,) = address(names).call("");
        assertTrue(ok);
        assertEq(names.checkIns(), 2);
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

    function _resolveCheck(address wallet)
        internal
        view
        returns (bool holder, bool linked, uint256 agentId, bool stillControlled)
    {
        (holder,, linked, agentId, stillControlled,) = names.check(wallet);
    }

    function _repeat(string memory s, uint256 n) internal pure returns (string memory out) {
        bytes memory b = new bytes(n);
        for (uint256 i = 0; i < n; i++) {
            b[i] = bytes(s)[0];
        }
        out = string(b);
    }
}
