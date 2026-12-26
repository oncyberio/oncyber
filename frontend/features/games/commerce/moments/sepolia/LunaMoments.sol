// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// Sepolia souvenir only. A score is self-reported. The recipient pays and
/// the host attests to the print, payout terms and short-lived USD quote.
contract LunaMoments is ERC721URIStorage, EIP712, ReentrancyGuard {
    address public immutable issuer;
    address public constant creator = 0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119;
    address public constant oncyber = 0xD52b58d3a0B9d19FBABC9a9Cf98ffCDcC9a8161E;
    mapping(address => uint256) public proceeds;
    event Payment(uint256 indexed tokenId, address indexed payer, uint256 creatorWei, uint256 oncyberWei);
    event Withdrawal(address indexed payee, uint256 amount);
    bytes32 private constant TYPEHASH = keccak256(
        "Postcard(address wallet,address recipient,bytes32 photo,string uri,uint32 score,uint16 cans,bytes32 nonce,uint64 deadline,uint256 priceWei)"
    );
    struct Postcard {
        address wallet;
        address recipient;
        bytes32 photo;
        string uri;
        uint32 score;
        uint16 cans;
        bytes32 nonce;
        uint64 deadline;
        uint256 priceWei;
    }

    constructor(address authorizer) ERC721("Luna Luna Moments", "LUNA87") EIP712("Luna Luna Moments", "1") {
        require(block.chainid == 11155111 && authorizer != address(0), "Sepolia issuer required");
        issuer = authorizer;
    }
    function collect(Postcard calldata card, bytes calldata signature) external payable nonReentrant returns(uint256 id) {
        require(block.chainid == 11155111 && msg.sender == card.recipient, "Wrong payer");
        require(block.timestamp <= card.deadline && card.deadline <= block.timestamp + 300, "Expired");
        require(msg.value == card.priceWei && msg.value != 0 && msg.value <= 0.02 ether && msg.value % 50 == 0, "Price");
        require(card.wallet != address(0) && card.recipient != address(0), "Bad delivery");
        require(card.nonce != 0 && card.photo != 0 && bytes(card.uri).length <= 96 &&
            bytes7(bytes(card.uri)) == bytes7("ipfs://"), "Bad postcard");
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            TYPEHASH, card.wallet, card.recipient, card.photo, keccak256(bytes(card.uri)),
            card.score, card.cans, card.nonce, card.deadline, card.priceWei
        )));
        require(ECDSA.recover(digest, signature) == issuer, "Wrong issuer");
        id = uint256(keccak256(abi.encode(card.wallet, card.photo)));
        _mint(card.wallet, id);
        _setTokenURI(id, card.uri);
        if (card.recipient != card.wallet) {
            _safeTransfer(card.wallet, card.recipient, id);
            require(ownerOf(id) == card.recipient, "Delivery failed");
        }
        uint256 fee = msg.value / 50;
        proceeds[creator] += msg.value - fee;
        proceeds[oncyber] += fee;
        emit Payment(id, msg.sender, msg.value - fee, fee);
    }

    // Anyone may trigger payout. Only the fixed beneficiary can receive it.
    function withdraw(address payable payee) external nonReentrant {
        uint256 amount = proceeds[payee];
        require(amount > 0, "Nothing due");
        proceeds[payee] = 0;
        (bool ok,) = payee.call{value:amount}("");
        require(ok, "Payout failed");
        emit Withdrawal(payee, amount);
    }
}
