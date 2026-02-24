// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./RoleManagement.sol";

contract AssetRegistry is RoleManagement {
    enum AssetType { PHONE, LAPTOP, TABLET, DESKTOP, OTHER }
    enum AssetStatus { ACTIVE, LOST, DECOMMISSIONED, PENDING_APPROVAL }

    struct Asset {
        string serialNumber;
        string name;
        address currentOwner;
        uint256 createdAt;
        address[] ownershipHistory;
        address[] historyCreators;
        address[] historyApprovers;
        AssetType assetType;
        AssetStatus status;
    }

    mapping(string => Asset) private assets;
    mapping(string => bool) private assetExists;
    string[] private assetSerialNumbers;

    event AssetCreated(string serialNumber, address owner, address creator);
    event StatusChanged(string serialNumber, AssetStatus newStatus, address changedBy);

    modifier assetExistsCheck(string memory _serialNumber) {
        require(assetExists[_serialNumber], "No asset");
        _;
    }

    modifier validString(string memory _str, uint256 maxLength) {
        require(bytes(_str).length > 0, "Empty string");
        require(bytes(_str).length <= maxLength, "String too long");
        _;
    }

    modifier validAddress(address _addr) {
        require(_addr != address(0), "Zero address");
        _;
    }

    function createAsset(
        string memory _serialNumber,
        string memory _name,
        AssetType _assetType,
        AssetStatus _status,
        address _initialOwner
    ) public onlyAssetManager validString(_serialNumber, 100) validString(_name, 200) validAddress(_initialOwner) {
        require(!assetExists[_serialNumber], "Asset exists");
        require(_status == AssetStatus.ACTIVE, "Must be ACTIVE");

        Asset storage asset = assets[_serialNumber];
        asset.serialNumber = _serialNumber;
        asset.name = _name;
        asset.currentOwner = _initialOwner;
        asset.createdAt = block.timestamp;
        asset.assetType = _assetType;
        asset.status = _status;
        asset.ownershipHistory.push(_initialOwner);
        asset.historyCreators.push(msg.sender);
        asset.historyApprovers.push(address(0));

        assetExists[_serialNumber] = true;
        assetSerialNumbers.push(_serialNumber);

        emit AssetCreated(_serialNumber, _initialOwner, msg.sender);
    }

    function updateAssetStatus(
        string memory _serialNumber,
        AssetStatus _newStatus
    ) public onlyAssetManager assetExistsCheck(_serialNumber) {
        Asset storage asset = assets[_serialNumber];
        require(asset.status != _newStatus, "Same status");

        if (asset.status == AssetStatus.DECOMMISSIONED) revert("Cannot change decommissioned");
        if (_newStatus == AssetStatus.ACTIVE && asset.status == AssetStatus.LOST) revert("Cannot reactivate lost");
        if (_newStatus == AssetStatus.PENDING_APPROVAL) revert("Cannot set pending");

        asset.status = _newStatus;
        emit StatusChanged(_serialNumber, _newStatus, msg.sender);
    }

    // Internal functions for TransferApproval contract to call
    function _setAssetStatus(string memory _serialNumber, AssetStatus _status) internal assetExistsCheck(_serialNumber) {
        assets[_serialNumber].status = _status;
    }

    function _getAsset(string memory _serialNumber) internal view returns (Asset storage) {
        return assets[_serialNumber];
    }

    function _updateAssetOwnership(
        string memory _serialNumber,
        address _newOwner,
        address _requester,
        address _approver
    ) internal assetExistsCheck(_serialNumber) {
        Asset storage asset = assets[_serialNumber];
        asset.currentOwner = _newOwner;
        asset.ownershipHistory.push(_newOwner);
        asset.historyCreators.push(_requester);
        asset.historyApprovers.push(_approver);
    }

    // View functions
    function getAsset(string memory _serialNumber) public view assetExistsCheck(_serialNumber) returns (
        string memory,
        string memory,
        address,
        uint256,
        address[] memory,
        address[] memory,
        address[] memory,
        AssetType,
        AssetStatus
    ) {
        Asset storage asset = assets[_serialNumber];
        return (
            asset.serialNumber,
            asset.name,
            asset.currentOwner,
            asset.createdAt,
            asset.ownershipHistory,
            asset.historyCreators,
            asset.historyApprovers,
            asset.assetType,
            asset.status
        );
    }

    function getFullAssetHistory(string memory _serialNumber) public view onlyAuditorOrAdmin assetExistsCheck(_serialNumber) returns (
        address[] memory,
        address[] memory,
        address[] memory
    ) {
        Asset storage asset = assets[_serialNumber];
        return (asset.ownershipHistory, asset.historyCreators, asset.historyApprovers);
    }

    function getAllAssetSerialNumbers() public view returns (string[] memory) {
        return assetSerialNumbers;
    }

    function getAssetCount() public view returns (uint256) {
        return assetSerialNumbers.length;
    }

    function assetExistsCheckPublic(string memory _serialNumber) public view returns (bool) {
        return assetExists[_serialNumber];
    }
}
