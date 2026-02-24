// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract RoleManagement {
    address public admin;

    mapping(address => bool) public assetManagers;
    mapping(address => bool) public auditors;

    event RoleGranted(string role, address account);
    event RoleRevoked(string role, address account);
    event AdminTransferred(address oldAdmin, address newAdmin);

    constructor() {
        admin = msg.sender;
        assetManagers[msg.sender] = true;
        auditors[msg.sender] = true;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "Admin only");
        _;
    }

    modifier onlyAssetManager() {
        require(assetManagers[msg.sender], "Manager only");
        _;
    }

    modifier onlyAuditorOrAdmin() {
        require(auditors[msg.sender] || msg.sender == admin, "Auditor/Admin only");
        _;
    }

    modifier onlyAdminOrAssetManager() {
        require(assetManagers[msg.sender] || msg.sender == admin, "Admin/Manager only");
        _;
    }

    function grantAssetManager(address _manager) public onlyAdmin {
        require(!assetManagers[_manager], "Already manager");
        assetManagers[_manager] = true;
        emit RoleGranted("ASSET_MANAGER", _manager);
    }

    function revokeAssetManager(address _manager) public onlyAdmin {
        require(_manager != admin, "Cannot revoke admin");
        require(assetManagers[_manager], "Not manager");
        assetManagers[_manager] = false;
        emit RoleRevoked("ASSET_MANAGER", _manager);
    }

    function grantAuditor(address _auditor) public onlyAdmin {
        require(!auditors[_auditor], "Already auditor");
        auditors[_auditor] = true;
        emit RoleGranted("AUDITOR", _auditor);
    }

    function revokeAuditor(address _auditor) public onlyAdmin {
        require(auditors[_auditor], "Not auditor");
        auditors[_auditor] = false;
        emit RoleRevoked("AUDITOR", _auditor);
    }

    function transferAdmin(address _newAdmin) public onlyAdmin {
        require(_newAdmin != admin, "Already admin");

        address oldAdmin = admin;
        assetManagers[oldAdmin] = false;
        auditors[oldAdmin] = false;

        admin = _newAdmin;
        assetManagers[_newAdmin] = true;
        auditors[_newAdmin] = true;

        emit AdminTransferred(oldAdmin, _newAdmin);
    }

    function getUserRole(address _user) public view returns (string memory) {
        if (_user == admin) return "ADMIN";
        if (assetManagers[_user]) return "ASSET_MANAGER";
        if (auditors[_user]) return "AUDITOR";
        return "VIEWER";
    }

    function isAssetManager(address _user) public view returns (bool) {
        return assetManagers[_user];
    }

    function isAuditor(address _user) public view returns (bool) {
        return auditors[_user];
    }

    function isAdmin(address _user) public view returns (bool) {
        return _user == admin;
    }
}
