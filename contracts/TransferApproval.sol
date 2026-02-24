// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./AssetRegistry.sol";

contract TransferApproval is AssetRegistry {
    struct TransferRequest {
        string serialNumber;
        address from;
        address to;
        address requester;
        address approver;
        uint256 requestTime;
        bool approved;
        bool executed;
    }

    mapping(string => TransferRequest) private pendingTransfers;
    string[] private pendingTransferSerials;

    event TransferRequested(string serialNumber, address from, address to, address requester);
    event TransferApproved(string serialNumber, address from, address to, address requester, address approver);
    event TransferExecuted(string serialNumber, address from, address to, address requester, address approver);
    event OwnershipTransferred(string serialNumber, address from, address to, address requester, address approver);

    modifier notSelfTransfer(address _from, address _to) {
        require(_from != _to, "Self transfer");
        _;
    }

    function requestTransferOwnership(
        string memory _serialNumber,
        address _newOwner
    ) public onlyAdminOrAssetManager validAddress(_newOwner) {
        require(assetExistsCheckPublic(_serialNumber), "No asset");

        Asset storage asset = _getAsset(_serialNumber);
        require(asset.status == AssetStatus.ACTIVE, "Not active");
        require(!pendingTransfers[_serialNumber].executed, "Already pending");
        require(asset.currentOwner != _newOwner, "Self transfer");

        TransferRequest storage request = pendingTransfers[_serialNumber];
        request.serialNumber = _serialNumber;
        request.from = asset.currentOwner;
        request.to = _newOwner;
        request.requester = msg.sender;
        request.requestTime = block.timestamp;
        request.approved = false;
        request.executed = false;

        // Add to pending list if new
        bool exists = false;
        for (uint i = 0; i < pendingTransferSerials.length; i++) {
            if (keccak256(bytes(pendingTransferSerials[i])) == keccak256(bytes(_serialNumber))) {
                exists = true;
                break;
            }
        }
        if (!exists) {
            pendingTransferSerials.push(_serialNumber);
        }

        _setAssetStatus(_serialNumber, AssetStatus.PENDING_APPROVAL);
        emit TransferRequested(_serialNumber, asset.currentOwner, _newOwner, msg.sender);
    }

    // FIXED: Proper approval logic - anyone except requester can approve
    function approveTransfer(string memory _serialNumber) public {
        require(assetExistsCheckPublic(_serialNumber), "No asset");

        TransferRequest storage request = pendingTransfers[_serialNumber];
        require(request.requester != address(0), "No request");
        require(!request.executed, "Already executed");
        require(msg.sender != request.requester, "Cannot approve your own request");

        // Check if approver is admin or asset manager
        require(isAdmin(msg.sender) || isAssetManager(msg.sender), "Not authorized");

        request.approved = true;
        request.approver = msg.sender;

        emit TransferApproved(_serialNumber, request.from, request.to, request.requester, msg.sender);
        _executeTransfer(_serialNumber);
    }

    // Helper function to check if user can approve
    function canApproveTransfer(string memory _serialNumber, address _user) public view returns (bool) {
        TransferRequest storage request = pendingTransfers[_serialNumber];

        if (request.requester == address(0)) return false;
        if (request.executed) return false;
        if (request.requester == _user) return false;

        // User must be admin or asset manager
        if (!(isAdmin(_user) || isAssetManager(_user))) return false;

        return true;
    }

    function _executeTransfer(string memory _serialNumber) internal {
        TransferRequest storage request = pendingTransfers[_serialNumber];
        require(request.approved, "Not approved");
        require(!request.executed, "Already executed");

        Asset storage asset = _getAsset(_serialNumber);
        require(asset.status == AssetStatus.PENDING_APPROVAL, "Not pending");

        _updateAssetOwnership(_serialNumber, request.to, request.requester, request.approver);
        _setAssetStatus(_serialNumber, AssetStatus.ACTIVE);

        request.executed = true;

        // Remove from pending list
        for (uint i = 0; i < pendingTransferSerials.length; i++) {
            if (keccak256(bytes(pendingTransferSerials[i])) == keccak256(bytes(_serialNumber))) {
                pendingTransferSerials[i] = pendingTransferSerials[pendingTransferSerials.length - 1];
                pendingTransferSerials.pop();
                break;
            }
        }

        emit TransferExecuted(_serialNumber, request.from, request.to, request.requester, request.approver);
        emit OwnershipTransferred(_serialNumber, request.from, request.to, request.requester, request.approver);
    }

    function cancelTransferRequest(string memory _serialNumber) public {
        require(assetExistsCheckPublic(_serialNumber), "No asset");

        TransferRequest storage request = pendingTransfers[_serialNumber];
        require(request.requester == msg.sender, "Not requester");
        require(!request.executed, "Already executed");

        Asset storage asset = _getAsset(_serialNumber);
        require(asset.status == AssetStatus.PENDING_APPROVAL, "Not pending");

        _setAssetStatus(_serialNumber, AssetStatus.ACTIVE);
        delete pendingTransfers[_serialNumber];

        for (uint i = 0; i < pendingTransferSerials.length; i++) {
            if (keccak256(bytes(pendingTransferSerials[i])) == keccak256(bytes(_serialNumber))) {
                pendingTransferSerials[i] = pendingTransferSerials[pendingTransferSerials.length - 1];
                pendingTransferSerials.pop();
                break;
            }
        }
    }

    // View functions for pending transfers
    function getPendingTransfer(string memory _serialNumber) public view returns (
        string memory,
        address,
        address,
        address,
        address,
        uint256,
        bool,
        bool
    ) {
        TransferRequest storage request = pendingTransfers[_serialNumber];
        return (
            request.serialNumber,
            request.from,
            request.to,
            request.requester,
            request.approver,
            request.requestTime,
            request.approved,
            request.executed
        );
    }

    function getAllPendingTransferSerials() public view returns (string[] memory) {
        return pendingTransferSerials;
    }
}
