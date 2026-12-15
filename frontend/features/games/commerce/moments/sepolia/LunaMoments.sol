// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Sepolia-only souvenir. A score is self-reported, never a prize claim.
contract LunaMoments is ERC721URIStorage, EIP712, ReentrancyGuard {
    address public immutable sponsor;
    bytes32 private constant TYPEHASH = keccak256(
        "Postcard(address wallet,address recipient,bytes32 photo,string uri,uint32 score,uint16 cans,bytes32 nonce,uint64 deadline)"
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
    }

    constructor(address relay) ERC721("Luna Luna Moments", "LUNA87") EIP712("Luna Luna Moments", "1") {
        require(block.chainid == 11155111 && relay != address(0), "Sepolia relay required");
        sponsor = relay;
    }

    function collect(Postcard calldata card, bytes calldata signature) external nonReentrant returns (uint256 id) {
        require(block.chainid == 11155111 && msg.sender == sponsor, "Wrong relay");
        require(block.timestamp <= card.deadline && card.deadline <= block.timestamp + 600, "Expired");
        require(card.wallet != address(0) && card.recipient != address(0), "Bad delivery");
        require(card.nonce != 0 && card.photo != 0 && bytes(card.uri).length <= 96 &&
            bytes7(bytes(card.uri)) == bytes7("ipfs://"), "Bad postcard");
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            TYPEHASH, card.wallet, card.recipient, card.photo, keccak256(bytes(card.uri)),
            card.score, card.cans, card.nonce, card.deadline
        )));
        require(ECDSA.recover(digest, signature) == card.wallet, "Wrong signer");

        // A fresh intent cannot duplicate a previously collected photograph.
        id = uint256(keccak256(abi.encode(card.wallet, card.photo)));
        _mint(card.wallet, id);
        _setTokenURI(id, card.uri);
        if (card.recipient != card.wallet) {
            _safeTransfer(card.wallet, card.recipient, id);
            require(ownerOf(id) == card.recipient, "Delivery failed");
        }
    }
}
