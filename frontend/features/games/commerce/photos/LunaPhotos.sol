// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// Photos from the shooting gallery in Luna Luna. A visitor pays Oncyber for
/// a photo, and Oncyber puts it straight into that visitor's wallet. Nobody
/// pays this contract, so it holds no money.
contract LunaPhotos is ERC721, Ownable2Step {
    uint256 public totalSupply;
    /// About the collection itself, for wallets and marketplaces (ERC-7572).
    string public contractURI;
    /// Who may add photos. The owner of the collection decides.
    mapping(address account => bool) public minters;
    /// The photo an order became, or 0. It makes a second photo for the same
    /// order impossible, however often the first one was sent.
    mapping(bytes32 order => uint256 id) public photoOf;
    mapping(uint256 id => string) private files;

    event MinterChanged(address indexed account, bool allowed);
    event ContractURIUpdated();

    error NotAMinter(address account);
    error AlreadyMinted(bytes32 order, uint256 id);
    error Incomplete();

    constructor(address owner, string memory about)
        ERC721("Luna Luna Photos", "LUNA87")
        Ownable(owner)
    {
        contractURI = about;
        minters[msg.sender] = true;
        emit MinterChanged(msg.sender, true);
    }

    /// `file` is the IPFS address of the photo's description. It never changes.
    function mint(address to, bytes32 order, string calldata file) external returns (uint256 id) {
        if (!minters[msg.sender]) revert NotAMinter(msg.sender);
        if (order == 0 || bytes(file).length == 0) revert Incomplete();
        if (photoOf[order] != 0) revert AlreadyMinted(order, photoOf[order]);
        id = ++totalSupply;
        photoOf[order] = id;
        files[id] = file;
        // Not _safeMint: a wallet that is a contract must not be able to turn
        // down, or run code during, a photo that has been paid for.
        _mint(to, id);
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return string.concat("ipfs://", files[id]);
    }

    function setMinter(address account, bool allowed) external onlyOwner {
        minters[account] = allowed;
        emit MinterChanged(account, allowed);
    }

    function setContractURI(string calldata about) external onlyOwner {
        contractURI = about;
        emit ContractURIUpdated();
    }
}
