import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";

const MINIMAL_ABI = [
  // Role management functions
  "function admin() view returns (address)",
  "function assetManagers(address) view returns (bool)",
  "function auditors(address) view returns (bool)",
  "function getUserRole(address) view returns (string)",
  "function isAssetManager(address) view returns (bool)",
  "function isAuditor(address) view returns (bool)",
  "function isAdmin(address) view returns (bool)",
  "function grantAssetManager(address)",
  "function revokeAssetManager(address)",
  "function grantAuditor(address)",
  "function revokeAuditor(address)",
  "function transferAdmin(address)",

  // Asset management functions
  "function getAllAssetSerialNumbers() view returns (string[])",
  "function getAsset(string) view returns (string,string,address,uint256,address[],address[],address[],uint8,uint8)",
  "function getFullAssetHistory(string) view returns (address[], address[], address[])",
  "function getAssetCount() view returns (uint256)",
  "function assetExistsCheckPublic(string) view returns (bool)",
  "function createAsset(string,string,uint8,uint8,address)",
  "function updateAssetStatus(string,uint8)",

  // Transfer approval functions
  "function requestTransferOwnership(string,address)",
  "function approveTransfer(string)",
  "function cancelTransferRequest(string)",
  "function getPendingTransfer(string) view returns (string,address,address,address,address,uint256,bool,bool)",
  "function getAllPendingTransferSerials() view returns (string[])",
  "function canApproveTransfer(string,address) view returns (bool)",

  // Events
  "event AssetCreated(string,address,address)",
  "event StatusChanged(string,uint8,address)",
  "event TransferRequested(string,address,address,address)",
  "event TransferApproved(string,address,address,address,address)",
  "event TransferExecuted(string,address,address,address,address)",
  "event OwnershipTransferred(string,address,address,address,address)",
  "event RoleGranted(string,address)",
  "event RoleRevoked(string,address)",
  "event AdminTransferred(address,address)"
];

// Add this helper function at the top of your App component
const getAssetTypeString = (typeValue) => {
  switch(typeValue) {
    case 0: return "PHONE";
    case 1: return "LAPTOP";
    case 2: return "TABLET";
    case 3: return "DESKTOP";
    case 4: return "OTHER";
    default: return "UNKNOWN";
  }
};

const getAssetStatusString = (statusValue) => {
  switch(statusValue) {
    case 0: return "ACTIVE";
    case 1: return "LOST";
    case 2: return "DECOMMISSIONED";
    case 3: return "PENDING_APPROVAL";
    default: return "UNKNOWN";
  }
};

// Try connecting first before showing interface
async function checkContractConnection() {
  try {
    const provider = new ethers.JsonRpcProvider("http://localhost:8545");
    const contractAddress = getContractAddress();
    const code = await provider.getCode(contractAddress);

    if (code === "0x") {
      throw new Error("Contract not deployed at this address. Please deploy the contract first.");
    }

    const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);
    // Try a simple call
    await contract.admin();
    return true;
  } catch (error) {
    console.error("Contract connection failed:", error);
    return false;
  }
}

const getContractAddress = () => {
  return process.env.REACT_APP_CONTRACT_ADDRESS || "0x561C3Ef09C9838F24ae03667862dD7de810c6456";
};

const ASSET_TYPES = [
  { value: 0, label: "PHONE" },
{ value: 1, label: "LAPTOP" },
{ value: 2, label: "TABLET" },
{ value: 3, label: "DESKTOP" },
{ value: 4, label: "OTHER" }
];

const ASSET_STATUSES = [
  { value: 0, label: "ACTIVE" },
{ value: 1, label: "LOST" },
{ value: 2, label: "DECOMMISSIONED" },
{ value: 3, label: "PENDING_APPROVAL" }
];

const ROLE_COLORS = {
  ADMIN: "#f44336",
  ASSET_MANAGER: "#4caf50",
  AUDITOR: "#ff9800",
  VIEWER: "#757575"
};

function App() {
  const [serial, setSerial] = useState("");
  const [name, setName] = useState("");
  const [assetType, setAssetType] = useState(0);
  const [assetStatus, setAssetStatus] = useState(0);
  const [initialOwner, setInitialOwner] = useState("");
  const [asset, setAsset] = useState(null);
  const [allAssets, setAllAssets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusUpdateMap, setStatusUpdateMap] = useState({});

  const [wallets, setWallets] = useState([]);
  const [selectedWallet, setSelectedWallet] = useState(null);
  const [selectedAccountDetails, setSelectedAccountDetails] = useState(null);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [showLoginAccountModal, setShowLoginAccountModal] = useState(false);
  const [loginAccountDetails, setLoginAccountDetails] = useState(null);

  const [userRole, setUserRole] = useState("");
  const [fullHistory, setFullHistory] = useState([]);
  const [historyCreators, setHistoryCreators] = useState([]);
  const [historyApprovers, setHistoryApprovers] = useState([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [error, setError] = useState("");
  const [contractAddress, setContractAddress] = useState(getContractAddress());
  const [contractConnected, setContractConnected] = useState(false);
  const [isLoadingWallets, setIsLoadingWallets] = useState(true);
  const [allAvailableWallets, setAllAvailableWallets] = useState([]);
  const [transferLoading, setTransferLoading] = useState(false);

  // NEW: Approval workflow states
  const [pendingTransfers, setPendingTransfers] = useState([]);
  const [showPendingTransfers, setShowPendingTransfers] = useState(false);
  const [showRequestTransferModal, setShowRequestTransferModal] = useState(false);
  const [transferRequestData, setTransferRequestData] = useState({ serialNumber: "", newOwner: "" });

  // Check contract connection and load wallets on mount
  useEffect(() => {
    const init = async () => {
      const connected = await checkContractConnection();
      setContractConnected(connected);

      if (!connected) {
        setError("Contract not connected. Please deploy AssetManagement.sol first.");
        setIsLoadingWallets(false);
      } else {
        await fetchWallets();
        // Check if user was previously logged in
        const lastAccount = localStorage.getItem('assetMgmt_lastAccount');
        if (lastAccount && wallets.length > 0) {
          const wallet = wallets.find(w => w.address === lastAccount);
          if (wallet) {
            setSelectedWallet(wallet.index);
            setIsLoggedIn(true);
            checkUserRole(wallet.address);
          }
        }
      }
    };
    init();
  }, []);

  // Debug: Check contract functions
  useEffect(() => {
    const checkContractFunctions = async () => {
      if (contractConnected && contractAddress) {
        try {
          const provider = new ethers.JsonRpcProvider("http://localhost:8545");
          const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);

          console.log("Contract address:", contractAddress);
          console.log("Contract object:", contract);

          // Check if functions exist
          console.log("getAllAssetSerialNumbers exists:", typeof contract.getAllAssetSerialNumbers);
          console.log("getAsset exists:", typeof contract.getAsset);

          // Try a simple call
          const adminAddr = await contract.admin();
          console.log("Admin address:", adminAddr);

          // Try getting asset count
          const count = await contract.getAssetCount();
          console.log("Asset count:", count.toString());
        } catch (error) {
          console.error("Contract debug error:", error);
        }
      }
    };

    if (isLoggedIn) {
      checkContractFunctions();
    }
  }, [contractConnected, contractAddress, isLoggedIn]);

  const validateAddress = (address) => {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  };

  const fetchWallets = useCallback(async () => {
    try {
      setIsLoadingWallets(true);
      setError("");
      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const accounts = await provider.listAccounts();

      const walletList = await Promise.all(
        accounts.map(async (account, index) => {
          try {
            const balance = await provider.getBalance(account.address);
            let role = "VIEWER";

            if (contractConnected) {
              try {
                const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);
                role = await contract.getUserRole(account.address);
              } catch {
                role = "VIEWER";
              }
            }

            return {
              address: account.address,
              index: index,
              balance: parseFloat(ethers.formatEther(balance)).toFixed(4) + " ETH",
                     role: role
            };
          } catch (err) {
            console.error(`Error fetching wallet ${index}:`, err);
            return {
              address: account.address,
              index: index,
              balance: "0 ETH",
              role: "ERROR",
              error: true
            };
          }
        })
      );

      setWallets(walletList);
      setAllAvailableWallets(walletList);
      setIsLoadingWallets(false);
    } catch (error) {
      console.error("Error fetching wallets:", error);
      setError("Failed to connect to blockchain. Make sure Ganache is running.");
      setIsLoadingWallets(false);
    }
  }, [contractAddress, contractConnected]);

  const connectContract = useCallback(async () => {
    try {
      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const signer = await provider.getSigner(selectedWallet);
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, signer);
      return contract;
    } catch (error) {
      throw new Error(`Failed to connect to contract: ${error.message}`);
    }
  }, [selectedWallet, contractAddress]);

  const handleLogin = async (walletIndex) => {
    const wallet = wallets.find(w => w.index === walletIndex);
    if (!wallet) return;

    setSelectedWallet(walletIndex);
    setIsLoggedIn(true);

    localStorage.setItem('assetMgmt_lastAccount', wallet.address);

    await checkUserRole(wallet.address);
    await loadPendingTransfers();
  };

  const handleLogout = () => {
    setSelectedWallet(null);
    setIsLoggedIn(false);
    setUserRole("");
    setAsset(null);
    setAllAssets([]);
    setInitialOwner("");
    setPendingTransfers([]);
    localStorage.removeItem('assetMgmt_lastAccount');
  };

  const checkUserRole = useCallback(async (address = null) => {
    try {
      if (!contractConnected) return;

      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);
      const currentAddress = address || wallets[selectedWallet]?.address;

      if (currentAddress) {
        const role = await contract.getUserRole(currentAddress);
        setUserRole(role);
      }
    } catch (error) {
      console.error("Error checking role:", error);
      setUserRole("VIEWER");
    }
  }, [selectedWallet, wallets, contractAddress, contractConnected]);

  // NEW: Load pending transfers
  const loadPendingTransfers = async () => {
    try {
      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);
      const serials = await contract.getAllPendingTransferSerials();

      const transfers = [];
      for (const serial of serials) {
        try {
          const [
            serialNumber,
            from,
            to,
            requester,
            approver,
            requestTime,
            approveTime,
            approved,
            executed
          ] = await contract.getPendingTransfer(serial);

          if (!executed) {
            transfers.push({
              serialNumber,
              from,
              to,
              requester,
              approver,
              requestTime: Number(requestTime),
                           approveTime: Number(approveTime),
                           approved,
                           executed
            });
          }
        } catch (err) {
          console.error(`Error loading transfer ${serial}:`, err);
        }
      }

      setPendingTransfers(transfers);
    } catch (error) {
      console.error("Error loading pending transfers:", error);
    }
  };

  const viewLoginAccountDetails = async (walletIndex) => {
    try {
      if (!contractConnected) {
        alert("Contract not deployed. Please deploy AssetManagement.sol first.");
        return;
      }

      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const account = await provider.getSigner(walletIndex);
      const address = await account.getAddress();
      const balance = await provider.getBalance(address);
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);

      try {
        const adminAddress = await contract.admin();

        const [role, isManager, isAuditor] = await Promise.all([
          contract.getUserRole(address),
                                                               contract.isAssetManager(address),
                                                               contract.isAuditor(address)
        ]);

        setLoginAccountDetails({
          index: walletIndex,
          address: address,
          balance: parseFloat(ethers.formatEther(balance)).toFixed(4) + " ETH",
                               role: role,
                               isManager: isManager,
                               isAuditor: isAuditor,
                               isAdmin: address.toLowerCase() === adminAddress.toLowerCase()
        });
        setShowLoginAccountModal(true);
      } catch (contractError) {
        alert("Contract function error. Make sure you're using the correct contract address and ABI.");
        console.error("Contract call failed:", contractError);
      }
    } catch (error) {
      alert("Error loading account details: " + error.message);
    }
  };

  const viewAccountDetails = async (walletIndex) => {
    try {
      if (!contractConnected) {
        alert("Contract not deployed. Please deploy AssetManagement.sol first.");
        return;
      }

      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const account = await provider.getSigner(walletIndex);
      const address = await account.getAddress();
      const balance = await provider.getBalance(address);
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);

      try {
        const adminAddress = await contract.admin();

        const [role, isManager, isAuditor] = await Promise.all([
          contract.getUserRole(address),
                                                               contract.isAssetManager(address),
                                                               contract.isAuditor(address)
        ]);

        setSelectedAccountDetails({
          index: walletIndex,
          address: address,
          balance: parseFloat(ethers.formatEther(balance)).toFixed(4) + " ETH",
                                  role: role,
                                  isManager: isManager,
                                  isAuditor: isAuditor,
                                  isAdmin: address.toLowerCase() === adminAddress.toLowerCase()
        });
        setShowAccountModal(true);
      } catch (contractError) {
        alert("Contract function error. Make sure you're using the correct contract address and ABI.");
        console.error("Contract call failed:", contractError);
      }
    } catch (error) {
      alert("Error loading account details: " + error.message);
    }
  };

  const viewFullHistory = async (serialNumber) => {
    try {
      const contract = await connectContract();
      const [owners, creators, approvers] = await contract.getFullAssetHistory(serialNumber);
      setFullHistory(owners);
      setHistoryCreators(creators);
      setHistoryApprovers(approvers);
      setShowHistoryModal(true);
    } catch (error) {
      alert("Error: Only Auditors or Admins can view full history");
    }
  };

  const createAsset = async () => {
    try {
      setError("");
      const trimmedSerial = serial.trim();
      const trimmedName = name.trim();

      if (!trimmedSerial || !trimmedName) {
        alert("Please enter both serial number and name");
        return;
      }

      if (!initialOwner) {
        alert("Please select an initial owner");
        return;
      }

      const contract = await connectContract();
      const tx = await contract.createAsset(trimmedSerial, trimmedName, assetType, assetStatus, initialOwner);
      await tx.wait();
      alert("Asset registered successfully!");

      setSerial("");
      setName("");
      setAssetType(0);
      setAssetStatus(0);
      setInitialOwner("");
      getAllAssets();
    } catch (error) {
      if (error.message.includes("Only asset manager")) {
        alert("Error: Only Asset Managers can register assets");
      } else if (error.message.includes("Asset already exists")) {
        alert("Error: Asset with this serial already exists");
      } else if (error.message.includes("New assets must be ACTIVE")) {
        alert("Error: New assets must be created as ACTIVE");
      } else {
        alert("Error: " + error.message);
      }
    }
  };

  const getAsset = async (serialToGet = null) => {
    try {
      setError("");
      const serialNumber = serialToGet || serial;

      if (!serialNumber) {
        alert("Please enter a serial number");
        return;
      }

      const contract = await connectContract();
      console.log("Fetching asset:", serialNumber);

      const data = await contract.getAsset(serialNumber);
      console.log("Asset data received:", data);

      if (!data || data.length < 9) {
        throw new Error("Invalid asset data received from contract");
      }

      // Use helper functions
      const typeString = getAssetTypeString(Number(data[7]));
      const statusString = getAssetStatusString(Number(data[8]));

      setAsset({
        serialNumber: data[0],
        name: data[1],
        currentOwner: data[2],
        createdAt: Number(data[3]),
               ownershipHistory: data[4],
               historyCreators: data[5],
               historyApprovers: data[6],
               assetType: typeString,
               status: statusString,
               statusValue: Number(data[8]),
               assetTypeValue: Number(data[7])
      });

      if (!serialToGet) {
        alert("Asset retrieved successfully");
      }
    } catch (error) {
      console.error("Error fetching asset:", error);
      alert("Error fetching asset: " + error.message);
    }
  };

  const getAllAssets = async () => {
    try {
      setLoading(true);
      setError("");
      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const contract = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);

      const serialNumbers = await contract.getAllAssetSerialNumbers();
      console.log("Found", serialNumbers.length, "assets");

      const assetsList = [];
      for (const serialNum of serialNumbers) {
        try {
          const data = await contract.getAsset(serialNum);

          // Use helper functions
          const typeString = getAssetTypeString(Number(data[7]));
          const statusString = getAssetStatusString(Number(data[8]));

          assetsList.push({
            serialNumber: data[0],
            name: data[1],
            currentOwner: data[2],
            createdAt: Number(data[3]),
                          ownershipHistory: data[4],
                          historyCreators: data[5],
                          historyApprovers: data[6],
                          assetType: typeString,
                          status: statusString,
                          statusValue: Number(data[8]),
                          assetTypeValue: Number(data[7])
          });
        } catch (err) {
          console.error(`Error fetching asset ${serialNum}:`, err);
        }
      }

      setAllAssets(assetsList);
    } catch (error) {
      console.error("Error loading assets:", error);
      setError("Error loading assets: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  // NEW: Request transfer (instead of immediate transfer)
  const requestTransfer = async (serialNumber) => {
    if (transferLoading) return;

    setTransferLoading(true);

    try {
      // Get the asset first to check current owner and status
      const contractView = new ethers.Contract(contractAddress, MINIMAL_ABI, new ethers.JsonRpcProvider("http://localhost:8545"));
      const data = await contractView.getAsset(serialNumber);
      const currentOwner = data[2];
      const assetStatusValue = Number(data[8]);

      // Check if asset is ACTIVE
      if (assetStatusValue !== 0) { // 0 = ACTIVE
        alert("Error: Only ACTIVE assets can be transferred");
        setTransferLoading(false);
        return;
      }

      // Check if user can request transfer
      const canRequest = userRole === "ADMIN" || userRole === "ASSET_MANAGER";

      if (!canRequest) {
        alert("Error: Only Admins and Asset Managers can request transfers");
        setTransferLoading(false);
        return;
      }

      // Filter available wallets (excluding current owner to prevent self-transfer)
      const availableWallets = allAvailableWallets.filter(wallet =>
      wallet.address.toLowerCase() !== currentOwner?.toLowerCase()
      );

      if (availableWallets.length === 0) {
        alert("No other wallets available for transfer.");
        setTransferLoading(false);
        return;
      }

      const walletOptions = availableWallets.map(wallet =>
      `${wallet.index + 1}. ${wallet.address.slice(0, 10)}... (${wallet.role})`
      ).join('\n');

      const selection = prompt(
        `Select new owner for asset ${serialNumber}:\n\n${walletOptions}\n\nEnter wallet number (1-${availableWallets.length}):`
      );

      if (!selection) {
        alert("Transfer request cancelled");
        setTransferLoading(false);
        return;
      }

      const walletNumber = parseInt(selection);
      if (isNaN(walletNumber) || walletNumber < 1 || walletNumber > availableWallets.length) {
        alert("Invalid selection. Please enter a valid wallet number.");
        setTransferLoading(false);
        return;
      }

      const selectedTransferWallet = availableWallets[walletNumber - 1];
      const newOwner = selectedTransferWallet.address;

      console.log("Transfer request details:", {
        serialNumber,
        from: currentOwner,
        to: newOwner,
        requestedBy: wallets[selectedWallet]?.address,
        userRole
      });

      try {
        const contract = await connectContract();
        console.log("Connected contract, requesting transfer...");

        // Estimate gas first
        const gasEstimate = await contract.requestTransferOwnership.estimateGas(serialNumber, newOwner);
        console.log("Gas estimate:", gasEstimate.toString());

        // Send transaction with proper gas limit
        const tx = await contract.requestTransferOwnership(serialNumber, newOwner, {
          gasLimit: gasEstimate * 2n // Double the estimate for safety
        });

        console.log("Transaction sent:", tx.hash);
        alert(`Transfer request submitted! Waiting for another Admin/Manager to approve...`);

        const receipt = await tx.wait();
        console.log("Transaction confirmed:", receipt);

        alert(`Transfer request created successfully! Another Admin or Asset Manager must approve it.`);

        // Refresh data
        getAsset(serialNumber);
        getAllAssets();
        loadPendingTransfers();
      } catch (txError) {
        console.error("Transaction error:", txError);

        if (txError.message.includes("Only admin or asset manager")) {
          alert("Error: Only Admins or Asset Managers can request transfers");
        } else if (txError.message.includes("Cannot transfer non-active asset")) {
          alert("Error: Only ACTIVE assets can be transferred");
        } else if (txError.message.includes("Transfer already pending")) {
          alert("Error: There is already a pending transfer request for this asset");
        } else if (txError.message.includes("Asset not found")) {
          alert("Error: Asset not found");
        } else if (txError.message.includes("Invalid address: zero address")) {
          alert("Error: Invalid recipient address");
        } else {
          alert("Transfer Request Error: " + txError.message);
        }
      }
    } catch (error) {
      console.error("Transfer request process error:", error);
      alert("Error: " + error.message);
    } finally {
      setTransferLoading(false);
    }
  };

  // NEW: Approve transfer request
  const approveTransfer = async (serialNumber) => {
    try {
      const currentUserAddress = wallets[selectedWallet]?.address;

      // Check if user can approve
      const provider = new ethers.JsonRpcProvider("http://localhost:8545");
      const contractView = new ethers.Contract(contractAddress, MINIMAL_ABI, provider);

      // Get pending transfer
      const pendingTransfer = pendingTransfers.find(t => t.serialNumber === serialNumber);
      if (!pendingTransfer) {
        alert("No pending transfer found");
        return;
      }

      // Check if user is the requester
      if (pendingTransfer.requester.toLowerCase() === currentUserAddress.toLowerCase()) {
        alert("Error: You cannot approve your own transfer request");
        return;
      }

      // Check if user has transfer rights
      if (!canTransfer) {
        alert("Error: Only Admins and Asset Managers can approve transfers");
        return;
      }

      const contract = await connectContract();
      console.log("Approving transfer for:", serialNumber);

      const tx = await contract.approveTransfer(serialNumber);
      await tx.wait();

      alert("Transfer approved successfully! Asset has been transferred.");

      // Refresh data
      getAsset(serialNumber);
      getAllAssets();
      loadPendingTransfers();
    } catch (error) {
      console.error("Approval error:", error);

      if (error.message.includes("Cannot approve your own request")) {
        alert("Error: You cannot approve your own transfer request");
      } else if (error.message.includes("Not authorized")) {
        alert("Error: Only Admins and Asset Managers can approve transfers");
      } else if (error.message.includes("Already executed")) {
        alert("Error: This transfer has already been executed");
      } else {
        alert("Error: " + error.message);
      }
    }
  };

  // NEW: Cancel transfer request
  const cancelTransferRequest = async (serialNumber) => {
    if (!confirm("Are you sure you want to cancel this transfer request?")) return;

    try {
      const contract = await connectContract();
      console.log("Cancelling transfer request for:", serialNumber);

      const tx = await contract.cancelTransferRequest(serialNumber);
      await tx.wait();

      alert("Transfer request cancelled successfully!");

      // Refresh data
      getAsset(serialNumber);
      getAllAssets();
      loadPendingTransfers();
    } catch (error) {
      console.error("Cancel error:", error);
      alert("Error: " + error.message);
    }
  };

  const updateStatus = async (serialNumber, currentStatus) => {
    const newStatus = statusUpdateMap[serialNumber] || 0;

    try {
      const contract = await connectContract();
      const tx = await contract.updateAssetStatus(serialNumber, newStatus);
      await tx.wait();
      alert(`Status updated successfully!`);

      getAsset(serialNumber);
      getAllAssets();
    } catch (error) {
      alert("Error: " + error.message);
    }
  };

  const handleStatusChange = (serialNumber, value) => {
    setStatusUpdateMap(prev => ({
      ...prev,
      [serialNumber]: parseInt(value)
    }));
  };

  useEffect(() => {
    if (wallets.length > 0 && contractConnected && isLoggedIn && selectedWallet !== null) {
      checkUserRole();
      loadPendingTransfers();
    }
  }, [selectedWallet, wallets, checkUserRole, isLoggedIn, contractConnected]);

  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.key === 'Escape') {
        setShowAccountModal(false);
        setShowHistoryModal(false);
        setShowLoginAccountModal(false);
        setShowPendingTransfers(false);
        setShowRequestTransferModal(false);
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, []);

  const canCreate = userRole === "ADMIN" || userRole === "ASSET_MANAGER";
  const canAudit = userRole === "AUDITOR" || userRole === "ADMIN";
  const isAdmin = userRole === "ADMIN";
  const canTransfer = userRole === "ADMIN" || userRole === "ASSET_MANAGER";

  if (!contractConnected) {
    return (
      <div style={{
        padding: "50px",
        textAlign: "center",
        background: "linear-gradient(135deg, #1a237e 0%, #283593 100%)",
            minHeight: "100vh",
            color: "white"
      }}>
      <h1 style={{ color: "white", marginBottom: "30px" }}>Blockchain Asset Management</h1>
      <div style={{
        backgroundColor: "rgba(255, 255, 255, 0.1)",
            padding: "40px",
            borderRadius: "15px",
            maxWidth: "600px",
            margin: "0 auto",
            backdropFilter: "blur(10px)"
      }}>
      <h2 style={{ color: "#ff9800", marginBottom: "20px" }}>Contract Not Deployed</h2>
      <p style={{ marginBottom: "20px", fontSize: "16px" }}>
      The AssetManagement contract is not deployed at address:
      </p>
      <div style={{
        backgroundColor: "rgba(0, 0, 0, 0.3)",
            padding: "15px",
            borderRadius: "8px",
            fontFamily: "monospace",
            marginBottom: "20px",
            wordBreak: "break-all"
      }}>
      {contractAddress}
      </div>
      <p style={{ marginBottom: "30px" }}>
      Please deploy the AssetManagement.sol contract to your local blockchain first.
      </p>
      <div style={{ textAlign: "left", marginBottom: "30px" }}>
      <h3 style={{ color: "#4caf50" }}>Deployment Steps:</h3>
      <ol style={{ paddingLeft: "20px" }}>
      <li>Compile AssetManagement.sol in Remix or Truffle</li>
      <li>Deploy to local network (Ganache)</li>
      <li>Copy the deployed contract address</li>
      <li>Update the contract address in App.js or use environment variable</li>
      </ol>
      </div>
      <button
      onClick={() => window.location.reload()}
      style={{
        padding: "12px 30px",
        backgroundColor: "#2196f3",
        color: "white",
        border: "none",
        borderRadius: "8px",
        cursor: "pointer",
        fontSize: "16px",
        fontWeight: "bold"
      }}
      >
      Retry Connection
      </button>
      </div>
      </div>
    );
  }

  // ========== LOGIN PAGE ==========
  if (!isLoggedIn) {
    return (
      <div style={{
        padding: "20px",
        maxWidth: "800px",
        margin: "0 auto",
        background: "linear-gradient(135deg, #1a237e 0%, #283593 25%, #303f9f 50%, #3949ab 75%, #3f51b5 100%)",
            minHeight: "100vh",
            color: "white",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center"
      }}>
      <div style={{
        backgroundColor: "rgba(255, 255, 255, 0.1)",
            padding: "40px",
            borderRadius: "15px",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(255, 255, 255, 0.2)"
      }}>
      <div style={{ textAlign: "center", marginBottom: "30px" }}>
      <h1 style={{ color: "white", fontSize: "36px", fontWeight: "700", marginBottom: "10px" }}>
      Blockchain Asset Management
      </h1>
      <p style={{ color: "#bbdefb", fontSize: "16px" }}>
      Select a wallet to login and manage your assets
      </p>
      </div>

      {error && (
        <div style={{
          backgroundColor: "rgba(244, 67, 54, 0.2)",
                 padding: "15px",
                 borderRadius: "10px",
                 marginBottom: "20px",
                 border: "1px solid #f44336",
                 color: "#ffcdd2"
        }}>
        ⚠️ {error}
        </div>
      )}

      <div style={{
        backgroundColor: "rgba(255, 255, 255, 0.05)",
            padding: "20px",
            borderRadius: "10px",
            marginBottom: "30px"
      }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
      <h2 style={{ color: "white", fontSize: "20px", margin: 0 }}>Available Wallets</h2>
      <button
      onClick={fetchWallets}
      disabled={isLoadingWallets}
      style={{
        padding: "8px 15px",
        backgroundColor: "#673ab7",
        color: "white",
        border: "none",
        borderRadius: "6px",
        cursor: "pointer",
        fontSize: "14px",
        opacity: isLoadingWallets ? 0.6 : 1
      }}
      >
      {isLoadingWallets ? "Loading..." : "Refresh"}
      </button>
      </div>

      {isLoadingWallets ? (
        <div style={{ textAlign: "center", padding: "30px" }}>
        <div style={{ color: "#bbdefb" }}>Loading available wallets...</div>
        </div>
      ) : wallets.length === 0 ? (
        <div style={{ textAlign: "center", padding: "30px", color: "#ffcdd2" }}>
        No wallets found. Make sure Ganache is running.
        </div>
      ) : (
        <div style={{ maxHeight: "400px", overflowY: "auto" }}>
        {wallets.map((wallet) => (
          <div
          key={wallet.index}
          onClick={() => handleLogin(wallet.index)}
          style={{
            padding: "15px",
            marginBottom: "10px",
            backgroundColor: "rgba(255, 255, 255, 0.1)",
                                  border: "1px solid rgba(255, 255, 255, 0.2)",
                                  borderRadius: "8px",
                                  cursor: "pointer",
                                  transition: "all 0.2s"
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(33, 150, 243, 0.2)";
            e.currentTarget.style.borderColor = "#2196f3";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.1)";
            e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.2)";
          }}
          >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", marginBottom: "5px" }}>
          <div style={{
            width: "40px",
            height: "40px",
            borderRadius: "50%",
            backgroundColor: "#2196f3",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "16px",
            fontWeight: "bold",
            color: "white",
            marginRight: "15px"
          }}>
          {wallet.index + 1}
          </div>
          <div>
          <div style={{ fontSize: "16px", fontWeight: "bold", color: "white" }}>
          Account {wallet.index + 1}
          </div>
          <div style={{ fontSize: "12px", color: "#bbdefb", fontFamily: "monospace" }}>
          {wallet.address.slice(0, 10)}...{wallet.address.slice(-8)}
          </div>
          </div>
          </div>
          </div>
          </div>

          <div style={{ marginTop: "10px", display: "flex", justifyContent: "space-between" }}>
          <div style={{ fontSize: "12px", color: "#e0e0e0" }}>
          Click to login as this account
          </div>
          <button
          onClick={(e) => {
            e.stopPropagation();
            viewLoginAccountDetails(wallet.index);
          }}
          style={{
            padding: "5px 10px",
            backgroundColor: "rgba(255, 255, 255, 0.1)",
                                  color: "#bbdefb",
                                  border: "1px solid rgba(255, 255, 255, 0.3)",
                                  borderRadius: "4px",
                                  cursor: "pointer",
                                  fontSize: "11px"
          }}
          >
          View Details
          </button>
          </div>
          </div>
        ))}
        </div>
      )}
      </div>

      <div style={{ textAlign: "center", color: "#bbdefb", fontSize: "12px", marginTop: "20px" }}>
      <p>Running on local Ganache blockchain • Contract: {contractAddress.slice(0, 10)}...</p>
      </div>
      </div>

      {/* Login Account Details Modal */}
      {showLoginAccountModal && loginAccountDetails && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0, 0, 0, 0.7)",
                                                        display: "flex",
                                                        justifyContent: "center",
                                                        alignItems: "center",
                                                        zIndex: 1000,
                                                        backdropFilter: "blur(5px)"
        }}>
        <div style={{
          backgroundColor: "rgba(26, 35, 126, 0.95)",
                                                        padding: "30px",
                                                        borderRadius: "15px",
                                                        maxWidth: "500px",
                                                        width: "90%",
                                                        border: "2px solid rgba(255, 255, 255, 0.3)",
                                                        backdropFilter: "blur(10px)"
        }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <h2 style={{ color: "white", margin: 0 }}>Account Details</h2>
        <button
        onClick={() => setShowLoginAccountModal(false)}
        style={{
          background: "none",
          border: "none",
          color: "white",
          fontSize: "24px",
          cursor: "pointer"
        }}
        >
        ×
        </button>
        </div>

        <div style={{ marginBottom: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "15px" }}>
        <div style={{
          width: "50px",
          height: "50px",
          borderRadius: "50%",
          backgroundColor: "#2196f3",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "20px",
          fontWeight: "bold",
          color: "white"
        }}>
        {loginAccountDetails.index + 1}
        </div>
        <div>
        <div style={{ fontSize: "18px", fontWeight: "bold", color: "white" }}>
        Account {loginAccountDetails.index + 1}
        </div>
        </div>
        </div>

        <div style={{ backgroundColor: "rgba(255, 255, 255, 0.1)", padding: "15px", borderRadius: "10px" }}>
        <div style={{ marginBottom: "15px" }}>
        <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Wallet Address</div>
        <div style={{
          fontFamily: "monospace",
          fontSize: "14px",
          color: "white",
          backgroundColor: "rgba(0, 0, 0, 0.3)",
                                                        padding: "10px",
                                                        borderRadius: "6px",
                                                        wordBreak: "break-all"
        }}>
        {loginAccountDetails.address}
        </div>
        </div>

        <div style={{ marginBottom: "15px" }}>
        <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Permissions</div>
        <div style={{ display: "flex", gap: "10px" }}>
        <div style={{
          padding: "8px 12px",
          backgroundColor: loginAccountDetails.isAdmin ? "rgba(244, 67, 54, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                        borderRadius: "6px",
                                                        fontSize: "12px",
                                                        color: "white",
                                                        flex: 1
        }}>
        Admin: {loginAccountDetails.isAdmin ? "✓" : "✗"}
        </div>
        <div style={{
          padding: "8px 12px",
          backgroundColor: loginAccountDetails.isManager ? "rgba(76, 175, 80, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                        borderRadius: "6px",
                                                        fontSize: "12px",
                                                        color: "white",
                                                        flex: 1
        }}>
        Manager: {loginAccountDetails.isManager ? "✓" : "✗"}
        </div>
        <div style={{
          padding: "8px 12px",
          backgroundColor: loginAccountDetails.isAuditor ? "rgba(255, 152, 0, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                        borderRadius: "6px",
                                                        fontSize: "12px",
                                                        color: "white",
                                                        flex: 1
        }}>
        Auditor: {loginAccountDetails.isAuditor ? "✓" : "✗"}
        </div>
        </div>
        </div>
        </div>
        </div>

        <div style={{ display: "flex", gap: "10px" }}>
        <button
        onClick={() => {
          navigator.clipboard.writeText(loginAccountDetails.address);
          alert("Address copied to clipboard!");
        }}
        style={{
          padding: "12px 20px",
          backgroundColor: "#2196f3",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Copy Address
        </button>
        <button
        onClick={() => {
          handleLogin(loginAccountDetails.index);
          setShowLoginAccountModal(false);
        }}
        style={{
          padding: "12px 20px",
          backgroundColor: "#4caf50",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Login to This Account
        </button>
        <button
        onClick={() => setShowLoginAccountModal(false)}
        style={{
          padding: "12px 20px",
          backgroundColor: "rgba(255, 255, 255, 0.2)",
                                                        color: "white",
                                                        border: "none",
                                                        borderRadius: "6px",
                                                        cursor: "pointer",
                                                        flex: 1
        }}
        >
        Close
        </button>
        </div>
        </div>
        </div>
      )}
      </div>
    );
  }

  // ========== MAIN APP (LOGGED IN) ==========
  return (
    <div style={{
      padding: "20px",
      maxWidth: "1200px",
      margin: "0 auto",
      background: "linear-gradient(135deg, #1a237e 0%, #283593 25%, #303f9f 50%, #3949ab 75%, #3f51b5 100%)",
          minHeight: "100vh",
          color: "white"
    }}>
    {/* Header with User Info */}
    <div style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "30px",
      paddingBottom: "15px",
      borderBottom: "1px solid rgba(255, 255, 255, 0.2)"
    }}>
    <div>
    <h1 style={{
      color: "white",
      fontSize: "28px",
      fontWeight: "700",
      marginBottom: "5px"
    }}>
    Blockchain Asset Management
    </h1>
    <div style={{ fontSize: "14px", color: "#bbdefb" }}>
    Contract: {contractAddress.slice(0, 10)}...
    </div>
    </div>

    <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
    <div style={{
      display: "flex",
      alignItems: "center",
      gap: "10px",
      padding: "10px 15px",
      backgroundColor: "rgba(255, 255, 255, 0.1)",
          borderRadius: "10px",
          backdropFilter: "blur(10px)"
    }}>
    <div style={{
      width: "40px",
      height: "40px",
      borderRadius: "50%",
      backgroundColor: ROLE_COLORS[userRole] || "#757575",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "16px",
      fontWeight: "bold",
      color: "white"
    }}>
    {selectedWallet + 1}
    </div>
    <div>
    <div style={{ fontSize: "14px", color: "#bbdefb" }}>Logged in as</div>
    <div style={{ fontSize: "16px", fontWeight: "bold", color: "white" }}>
    Account {selectedWallet + 1} • {wallets[selectedWallet]?.address?.slice(0, 8)}...
    </div>
    </div>
    <div style={{
      padding: "6px 12px",
      backgroundColor: ROLE_COLORS[userRole] || "#757575",
      color: "white",
      borderRadius: "20px",
      fontWeight: "bold",
      fontSize: "14px"
    }}>
    {userRole || "Loading..."}
    </div>
    </div>

    <div style={{ display: "flex", gap: "10px" }}>
    {/* NEW: Pending Transfers Button */}
    {canTransfer && pendingTransfers.length > 0 && (
      <button
      onClick={() => setShowPendingTransfers(true)}
      style={{
        padding: "10px 15px",
        backgroundColor: "#ff9800",
        color: "white",
        border: "none",
        borderRadius: "6px",
        cursor: "pointer",
        fontWeight: "bold",
        display: "flex",
        alignItems: "center",
        gap: "8px"
      }}
      >
      <span>Pending Approvals</span>
      <span style={{
        backgroundColor: "#f44336",
        color: "white",
        borderRadius: "50%",
        width: "20px",
        height: "20px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "12px",
        fontWeight: "bold"
      }}>
      {pendingTransfers.length}
      </span>
      </button>
    )}
    <button
    onClick={() => viewAccountDetails(selectedWallet)}
    style={{
      padding: "10px 15px",
      backgroundColor: "#2196f3",
      color: "white",
      border: "none",
      borderRadius: "6px",
      cursor: "pointer",
      fontWeight: "bold"
    }}
    >
    Account Details
    </button>
    <button
    onClick={handleLogout}
    style={{
      padding: "10px 15px",
      backgroundColor: "rgba(244, 67, 54, 0.8)",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          fontWeight: "bold"
    }}
    >
    Logout
    </button>
    </div>
    </div>
    </div>

    {error && (
      <div style={{
        backgroundColor: "rgba(244, 67, 54, 0.2)",
               padding: "15px",
               borderRadius: "10px",
               marginBottom: "20px",
               border: "1px solid #f44336",
               color: "#ffcdd2"
      }}>
      ⚠️ {error}
      </div>
    )}

    {/* Register New Asset Section */}
    <div style={{
      backgroundColor: "rgba(255, 255, 255, 0.1)",
          padding: "20px",
          borderRadius: "10px",
          marginBottom: "20px",
          backdropFilter: "blur(10px)",
          border: "1px solid rgba(255, 255, 255, 0.2)",
          opacity: canCreate ? 1 : 0.6
    }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
    <h3 style={{ color: "white", fontSize: "18px" }}>Register New Asset</h3>
    {!canCreate && (
      <div style={{
        padding: "5px 10px",
        backgroundColor: "rgba(244, 67, 54, 0.3)",
                    color: "#ffcdd2",
                    borderRadius: "4px",
                    fontSize: "12px",
                    fontWeight: "bold"
      }}>
      Requires Asset Manager role
      </div>
    )}
    </div>
    <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "15px" }}>
    <input
    placeholder="Serial Number"
    value={serial}
    onChange={(e) => setSerial(e.target.value)}
    disabled={!canCreate}
    style={{
      padding: "10px",
      flex: "1",
      minWidth: "200px",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white",
          opacity: canCreate ? 1 : 0.5
    }}
    />
    <input
    placeholder="Asset Name"
    value={name}
    onChange={(e) => setName(e.target.value)}
    disabled={!canCreate}
    style={{
      padding: "10px",
      flex: "1",
      minWidth: "200px",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white",
          opacity: canCreate ? 1 : 0.5
    }}
    />
    <select
    value={assetType}
    onChange={(e) => setAssetType(parseInt(e.target.value))}
    disabled={!canCreate}
    style={{
      padding: "10px",
      flex: "1",
      minWidth: "200px",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white",
          opacity: canCreate ? 1 : 0.5
    }}
    >
    {ASSET_TYPES.map((type) => (
      <option key={type.value} value={type.value} style={{ backgroundColor: "#1a237e", color: "white" }}>
      {type.label}
      </option>
    ))}
    </select>
    <select
    value={assetStatus}
    onChange={(e) => setAssetStatus(parseInt(e.target.value))}
    disabled={!canCreate}
    style={{
      padding: "10px",
      flex: "1",
      minWidth: "200px",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white",
          opacity: canCreate ? 1 : 0.5
    }}
    >
    {ASSET_STATUSES.map((status) => (
      <option key={status.value} value={status.value} style={{ backgroundColor: "#1a237e", color: "white" }}>
      {status.label}
      </option>
    ))}
    </select>
    <select
    value={initialOwner}
    onChange={(e) => setInitialOwner(e.target.value)}
    disabled={!canCreate}
    style={{
      padding: "10px",
      flex: "1",
      minWidth: "200px",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white",
          opacity: canCreate ? 1 : 0.5
    }}
    >
    <option value="" style={{ backgroundColor: "#1a237e", color: "white" }}>
    Select Initial Owner
    </option>
    {wallets.map((wallet) => (
      <option
      key={wallet.address}
      value={wallet.address}
      style={{ backgroundColor: "#1a237e", color: "white" }}
      >
      Account {wallet.index + 1} - {wallet.address.slice(0, 10)}...
      </option>
    ))}
    </select>
    </div>

    <button
    onClick={createAsset}
    disabled={!canCreate || !initialOwner}
    style={{
      padding: "10px 25px",
      backgroundColor: (canCreate && initialOwner) ? "#2196f3" : "#757575",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: (canCreate && initialOwner) ? "pointer" : "not-allowed",
          fontWeight: "bold",
          opacity: (canCreate && initialOwner) ? 1 : 0.6
    }}
    >
    {(canCreate && initialOwner) ? "Register Asset" : !initialOwner ? "Select Owner First" : "Requires Asset Manager Role"}
    </button>
    </div>

    {/* View Asset Section */}
    <div style={{
      backgroundColor: "rgba(255, 255, 255, 0.1)",
          padding: "20px",
          borderRadius: "10px",
          marginBottom: "20px",
          backdropFilter: "blur(10px)",
          border: "1px solid rgba(255, 255, 255, 0.2)"
    }}>
    <h3 style={{ color: "white", marginBottom: "15px", fontSize: "18px" }}>View Asset</h3>
    <div style={{ display: "flex", gap: "12px", marginBottom: "15px" }}>
    <input
    placeholder="Enter Serial Number"
    value={serial}
    onChange={(e) => setSerial(e.target.value)}
    style={{
      padding: "10px",
      flex: "1",
      borderRadius: "6px",
      border: "1px solid rgba(255, 255, 255, 0.3)",
          backgroundColor: "rgba(255, 255, 255, 0.1)",
          color: "white"
    }}
    />
    <button
    onClick={() => getAsset()}
    style={{
      padding: "10px 20px",
      backgroundColor: "#4caf50",
      color: "white",
      border: "none",
      borderRadius: "6px",
      cursor: "pointer",
      fontWeight: "bold"
    }}
    >
    View Asset
    </button>
    <button
    onClick={getAllAssets}
    disabled={loading}
    style={{
      padding: "10px 20px",
      backgroundColor: "#ff9800",
      color: "white",
      border: "none",
      borderRadius: "6px",
      cursor: loading ? "not-allowed" : "pointer",
      opacity: loading ? 0.6 : 1,
      fontWeight: "bold"
    }}
    >
    {loading ? "Loading..." : "List All Assets"}
    </button>
    </div>
    </div>

    {/* Asset Details Display */}
    {asset && (
      <div style={{
        marginBottom: "20px",
        padding: "20px",
        border: "1px solid rgba(76, 175, 80, 0.5)",
               borderRadius: "10px",
               backgroundColor: "rgba(76, 175, 80, 0.1)",
               backdropFilter: "blur(10px)"
      }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
      <h3 style={{ color: "white", fontSize: "18px" }}>Asset Details: {asset.serialNumber}</h3>
      <div style={{ display: "flex", gap: "10px" }}>
      {canAudit && (
        <button
        onClick={() => viewFullHistory(asset.serialNumber)}
        style={{
          padding: "8px 15px",
          backgroundColor: "#9c27b0",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          fontWeight: "bold",
          fontSize: "13px"
        }}
        >
        View Full History
        </button>
      )}

      {/* Status Label */}
      <div style={{
        padding: "8px 15px",
        borderRadius: "6px",
        backgroundColor:
        asset.status === "ACTIVE" ? "rgba(76, 175, 80, 0.3)" :
        asset.status === "LOST" ? "rgba(244, 67, 54, 0.3)" :
        asset.status === "DECOMMISSIONED" ? "rgba(158, 158, 158, 0.3)" :
        "rgba(255, 152, 0, 0.3)", // PENDING_APPROVAL
               color: "white",
               fontWeight: "bold",
               fontSize: "13px",
               border: `1px solid ${
                 asset.status === "ACTIVE" ? "#4caf50" :
                 asset.status === "LOST" ? "#f44336" :
                 asset.status === "DECOMMISSIONED" ? "#9e9e9e" :
                 "#ff9800" // PENDING_APPROVAL
               }`
      }}>
      Status: {asset.status}
      </div>

      <div style={{ display: "flex", gap: "5px", alignItems: "center" }}>
      <select
      value={statusUpdateMap[asset.serialNumber] || asset.statusValue}
      onChange={(e) => handleStatusChange(asset.serialNumber, e.target.value)}
      disabled={asset.status === "PENDING_APPROVAL"}
      style={{
        padding: "8px",
        borderRadius: "6px",
        border: "1px solid rgba(255, 255, 255, 0.3)",
               backgroundColor: "rgba(255, 255, 255, 0.1)",
               color: "white",
               opacity: asset.status === "PENDING_APPROVAL" ? 0.5 : 1
      }}
      >
      <option value={0} style={{ backgroundColor: "#1a237e", color: "white" }}>ACTIVE</option>
      <option value={1} style={{ backgroundColor: "#1a237e", color: "white" }}>LOST</option>
      <option value={2} style={{ backgroundColor: "#1a237e", color: "white" }}>DECOMMISSIONED</option>
      </select>
      <button
      onClick={() => updateStatus(asset.serialNumber, asset.statusValue)}
      disabled={!canCreate || asset.status === "PENDING_APPROVAL"}
      style={{
        padding: "8px 15px",
        backgroundColor: (canCreate && asset.status !== "PENDING_APPROVAL") ? "#9c27b0" : "#757575",
               color: "white",
               border: "none",
               borderRadius: "6px",
               cursor: (canCreate && asset.status !== "PENDING_APPROVAL") ? "pointer" : "not-allowed",
               fontWeight: "bold",
               fontSize: "13px"
      }}
      >
      Update Status
      </button>
      </div>

      {/* TRANSFER BUTTON - Always show for active assets */}
      {asset.status === "ACTIVE" && canTransfer && (
        <button
        onClick={() => requestTransfer(asset.serialNumber)}
        disabled={transferLoading}
        style={{
          padding: "8px 15px",
          backgroundColor: transferLoading ? "#757575" : "#ff9800",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: transferLoading ? "not-allowed" : "pointer",
          fontWeight: "bold",
          fontSize: "13px"
        }}
        >
        {transferLoading ? "Processing..." : "Request Transfer"}
        </button>
      )}

      {/* APPROVE BUTTON - Show for pending transfers if user can approve */}
      {asset.status === "PENDING_APPROVAL" && (() => {
        const currentUserAddress = wallets[selectedWallet]?.address;
        const pendingTransfer = pendingTransfers.find(t => t.serialNumber === asset.serialNumber);

        if (!pendingTransfer) return null;

        const isRequester = pendingTransfer.requester.toLowerCase() === currentUserAddress.toLowerCase();

        // Check if current user can approve (not the requester and has rights)
        const canApprove = canTransfer && !isRequester;

        if (isRequester) {
          return (
            <button
            onClick={() => cancelTransferRequest(asset.serialNumber)}
            style={{
              padding: "8px 15px",
              backgroundColor: "#f44336",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: "13px"
            }}
            >
            Cancel Request
            </button>
          );
        }

        if (canApprove) {
          return (
            <button
            onClick={() => approveTransfer(asset.serialNumber)}
            style={{
              padding: "8px 15px",
              backgroundColor: "#4caf50",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: "13px"
            }}
            >
            Approve Transfer
            </button>
          );
        }

        return null;
      })()}
      </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "15px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px" }}>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Serial Number</p>
      <p style={{ fontWeight: "bold", fontSize: "14px", color: "white" }}>{asset.serialNumber}</p>
      </div>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Asset Name</p>
      <p style={{ fontWeight: "bold", fontSize: "14px", color: "white" }}>{asset.name}</p>
      </div>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Asset Type</p>
      <p style={{ fontWeight: "bold", fontSize: "14px", color: "white" }}>{asset.assetType}</p>
      </div>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Created At</p>
      <p style={{ fontWeight: "bold", fontSize: "14px", color: "white" }}>
      {new Date(asset.createdAt * 1000).toLocaleString()}
      </p>
      </div>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Current Owner</p>
      <div style={{
        padding: "6px 12px",
        backgroundColor: "rgba(76, 175, 80, 0.2)",
               borderRadius: "6px",
               fontFamily: "monospace",
               fontSize: "13px",
               color: "#e8f5e9"
      }}>
      {asset.currentOwner}
      </div>
      </div>
      <div>
      <p style={{ marginBottom: "6px", color: "#e0e0e0", fontSize: "13px" }}>Ownership History</p>
      <p style={{ fontWeight: "bold", fontSize: "14px", color: "white" }}>
      {asset.ownershipHistory.length} transfers
      </p>
      </div>
      </div>

      {/* Show pending transfer info if applicable */}
      {asset.status === "PENDING_APPROVAL" && (() => {
        const pendingTransfer = pendingTransfers.find(t => t.serialNumber === asset.serialNumber);
        if (pendingTransfer) {
          const requesterRole = wallets.find(w => w.address.toLowerCase() === pendingTransfer.requester.toLowerCase())?.role || "Unknown";
          const newOwnerRole = wallets.find(w => w.address.toLowerCase() === pendingTransfer.to.toLowerCase())?.role || "Unknown";

          return (
            <div style={{
              padding: "15px",
              backgroundColor: "rgba(255, 152, 0, 0.1)",
                  borderRadius: "8px",
                  border: "1px solid rgba(255, 152, 0, 0.3)"
            }}>
            <h4 style={{ color: "#ff9800", marginBottom: "10px", fontSize: "14px" }}>
            ⏳ Pending Transfer Approval
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
            <div>
            <p style={{ marginBottom: "4px", color: "#ffcc80", fontSize: "12px" }}>Requested By</p>
            <p style={{ fontWeight: "bold", fontSize: "13px", color: "white" }}>
            {requesterRole} ({pendingTransfer.requester.slice(0, 10)}...)
            </p>
            </div>
            <div>
            <p style={{ marginBottom: "4px", color: "#ffcc80", fontSize: "12px" }}>Transfer To</p>
            <p style={{ fontWeight: "bold", fontSize: "13px", color: "white" }}>
            {newOwnerRole} ({pendingTransfer.to.slice(0, 10)}...)
            </p>
            </div>
            <div>
            <p style={{ marginBottom: "4px", color: "#ffcc80", fontSize: "12px" }}>Requested</p>
            <p style={{ fontWeight: "bold", fontSize: "13px", color: "white" }}>
            {new Date(pendingTransfer.requestTime * 1000).toLocaleString()}
            </p>
            </div>
            <div>
            <p style={{ marginBottom: "4px", color: "#ffcc80", fontSize: "12px" }}>Status</p>
            <p style={{ fontWeight: "bold", fontSize: "13px", color: pendingTransfer.approved ? "#4caf50" : "#ff9800" }}>
            {pendingTransfer.approved ? "✅ Approved - Waiting execution" : "⏳ Waiting for approval"}
            </p>
            </div>
            </div>

            {/* Approval instructions */}
            <div style={{
              marginTop: "10px",
              padding: "10px",
              backgroundColor: "rgba(33, 150, 243, 0.1)",
                  borderRadius: "6px",
                  borderLeft: "3px solid #2196f3"
            }}>
            <p style={{ fontSize: "12px", color: "#bbdefb" }}>
            <strong>Approval Rules:</strong> Any Admin or Asset Manager (except the requester) can approve this transfer.
            {(() => {
              const currentUserAddress = wallets[selectedWallet]?.address;
              const isRequester = pendingTransfer.requester.toLowerCase() === currentUserAddress.toLowerCase();

              if (isRequester) {
                return " You requested this transfer. Another Admin/Manager must approve it.";
              } else if (canTransfer) {
                return " You can approve this transfer.";
              } else {
                return " You don't have permission to approve transfers.";
              }
            })()}
            </p>
            </div>
            </div>
          );
        }
        return null;
      })()}
      </div>
      </div>
    )}

    {/* All Assets Table */}
    {allAssets.length > 0 && (
      <div style={{ marginTop: "20px" }}>
      <h3 style={{ color: "white", marginBottom: "15px", fontSize: "18px" }}>All Assets ({allAssets.length})</h3>
      <div style={{ overflowX: "auto" }}>
      <table style={{
        width: "100%",
        borderCollapse: "collapse",
        border: "1px solid rgba(255, 255, 255, 0.2)",
                              borderRadius: "8px"
      }}>
      <thead>
      <tr style={{ backgroundColor: "rgba(33, 150, 243, 0.8)", color: "white" }}>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Serial</th>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Name</th>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Type</th>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Status</th>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Owner</th>
      <th style={{ padding: "12px", border: "1px solid rgba(255, 255, 255, 0.3)", textAlign: "left" }}>Actions</th>
      </tr>
      </thead>
      <tbody>
      {allAssets.map((assetItem, index) => (
        <tr
        key={index}
        style={{
          border: "1px solid rgba(255, 255, 255, 0.1)",
                                            backgroundColor: index % 2 === 0 ? "rgba(255, 255, 255, 0.05)" : "rgba(255, 255, 255, 0.1)"
        }}
        >
        <td style={{ padding: "10px", border: "1px solid rgba(255, 255, 255, 0.1)", color: "white", cursor: "pointer" }}
        onClick={() => getAsset(assetItem.serialNumber)}>
        {assetItem.serialNumber}
        </td>
        <td style={{ padding: "10px", border: "1px solid rgba(255, 255, 255, 0.1)", color: "white" }}>{assetItem.name}</td>
        <td style={{ padding: "10px", border: "1px solid rgba(255, 255, 255, 0.1)" }}>
        <span style={{
          padding: "4px 8px",
          borderRadius: "6px",
          backgroundColor: "rgba(255, 255, 255, 0.2)",
                                            color: "white",
                                            fontSize: "12px",
                                            fontWeight: "bold"
        }}>
        {assetItem.assetType} {/* This should now show correct type */}
        </span>
        </td>
        <td style={{ padding: "10px", border: "1px solid rgba(255, 255, 255, 0.1)" }}>
        <span style={{
          padding: "4px 10px",
          borderRadius: "20px",
          backgroundColor:
          assetItem.status === "ACTIVE" ? "rgba(76, 175, 80, 0.3)" :
          assetItem.status === "LOST" ? "rgba(244, 67, 54, 0.3)" :
          assetItem.status === "DECOMMISSIONED" ? "rgba(158, 158, 158, 0.3)" :
          "rgba(255, 152, 0, 0.3)",
                                            color: "white",
                                            fontSize: "12px",
                                            fontWeight: "bold",
                                            border: `1px solid ${
                                              assetItem.status === "ACTIVE" ? "#4caf50" :
                                              assetItem.status === "LOST" ? "#f44336" :
                                              assetItem.status === "DECOMMISSIONED" ? "#9e9e9e" :
                                              "#ff9800"
                                            }`
        }}>
        {assetItem.status}
        </span>
        </td>
        <td style={{
          padding: "10px",
          border: "1px solid rgba(255, 255, 255, 0.1)",
                                            fontFamily: "monospace",
                                            fontSize: "12px",
                                            color: "#bbdefb"
        }}>
        {assetItem.currentOwner}
        </td>
        <td style={{ padding: "10px", border: "1px solid rgba(255, 255, 255, 0.1)" }}>
        <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
        {canAudit && (
          <button
          onClick={() => viewFullHistory(assetItem.serialNumber)}
          style={{
            padding: "5px 10px",
            backgroundColor: "#9c27b0",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
            fontSize: "11px"
          }}
          >
          History
          </button>
        )}
        <button
        onClick={() => getAsset(assetItem.serialNumber)}
        style={{
          padding: "5px 10px",
          backgroundColor: "#2196f3",
          color: "white",
          border: "none",
          borderRadius: "4px",
          cursor: "pointer",
          fontSize: "11px"
        }}
        >
        View
        </button>
        {canCreate && assetItem.status !== "PENDING_APPROVAL" && (
          <div style={{ display: "flex", gap: "2px" }}>
          <select
          value={statusUpdateMap[assetItem.serialNumber] || assetItem.statusValue}
          onChange={(e) => handleStatusChange(assetItem.serialNumber, e.target.value)}
          disabled={assetItem.status === "PENDING_APPROVAL"}
          style={{
            padding: "5px",
            borderRadius: "4px",
            border: "1px solid rgba(255, 255, 255, 0.3)",
                                                                  backgroundColor: "rgba(255, 255, 255, 0.1)",
                                                                  color: "white",
                                                                  fontSize: "11px",
                                                                  width: "80px",
                                                                  opacity: assetItem.status === "PENDING_APPROVAL" ? 0.5 : 1
          }}
          >
          {ASSET_STATUSES.map((status) => (
            <option key={status.value} value={status.value}>
            {status.label}
            </option>
          ))}
          </select>
          <button
          onClick={() => updateStatus(assetItem.serialNumber, assetItem.statusValue)}
          disabled={assetItem.status === "PENDING_APPROVAL"}
          style={{
            padding: "5px 10px",
            backgroundColor: assetItem.status === "PENDING_APPROVAL" ? "#757575" : "#9c27b0",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: assetItem.status === "PENDING_APPROVAL" ? "not-allowed" : "pointer",
            fontSize: "11px"
          }}
          >
          Update
          </button>
          </div>
        )}
        {canTransfer && assetItem.status === "ACTIVE" && (
          <button
          onClick={() => requestTransfer(assetItem.serialNumber)}
          disabled={transferLoading}
          style={{
            padding: "5px 10px",
            backgroundColor: transferLoading ? "#757575" : "#ff9800",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: transferLoading ? "not-allowed" : "pointer",
            fontSize: "11px"
          }}
          >
          {transferLoading ? "Processing..." : "Request"}
          </button>
        )}
        {assetItem.status === "PENDING_APPROVAL" && (() => {
          const currentUserAddress = wallets[selectedWallet]?.address;
          const pendingTransfer = pendingTransfers.find(t => t.serialNumber === assetItem.serialNumber);

          if (!pendingTransfer) return null;

          const isRequester = pendingTransfer.requester.toLowerCase() === currentUserAddress.toLowerCase();
          const canApprove = canTransfer && !isRequester;

          if (isRequester) {
            return (
              <button
              onClick={() => cancelTransferRequest(assetItem.serialNumber)}
              style={{
                padding: "5px 10px",
                backgroundColor: "#f44336",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "11px"
              }}
              >
              Cancel
              </button>
            );
          }

          if (canApprove) {
            return (
              <button
              onClick={() => approveTransfer(assetItem.serialNumber)}
              style={{
                padding: "5px 10px",
                backgroundColor: "#4caf50",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "11px"
              }}
              >
              Approve
              </button>
            );
          }

          return (
            <span style={{
              padding: "5px 10px",
              backgroundColor: "#ff9800",
              color: "white",
              borderRadius: "4px",
              fontSize: "11px"
            }}>
            Pending
            </span>
          );
        })()}
        </div>
        </td>
        </tr>
      ))}
      </tbody>
      </table>
      </div>
      </div>
    )}

    {/* Pending Transfers Modal */}
    {showPendingTransfers && (
      <div style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.7)",
                              display: "flex",
                              justifyContent: "center",
                              alignItems: "center",
                              zIndex: 1000,
                              backdropFilter: "blur(5px)"
      }}>
      <div style={{
        backgroundColor: "rgba(26, 35, 126, 0.95)",
                              padding: "30px",
                              borderRadius: "15px",
                              maxWidth: "800px",
                              width: "90%",
                              maxHeight: "80vh",
                              overflowY: "auto",
                              border: "2px solid rgba(255, 255, 255, 0.3)",
                              backdropFilter: "blur(10px)"
      }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
      <h2 style={{ color: "white", margin: 0 }}>Pending Transfer Approvals</h2>
      <button
      onClick={() => setShowPendingTransfers(false)}
      style={{
        background: "none",
        border: "none",
        color: "white",
        fontSize: "24px",
        cursor: "pointer"
      }}
      >
      ×
      </button>
      </div>

      {pendingTransfers.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px", color: "#bbdefb" }}>
        No pending transfer requests
        </div>
      ) : (
        <div style={{ maxHeight: "500px", overflowY: "auto" }}>
        {pendingTransfers.map((transfer, index) => {
          const currentUserAddress = wallets[selectedWallet]?.address;
          const isRequester = transfer.requester.toLowerCase() === currentUserAddress.toLowerCase();
          const canApprove = canTransfer && !isRequester;

          return (
            <div
            key={index}
            style={{
              padding: "20px",
              marginBottom: "15px",
              backgroundColor: "rgba(255, 255, 255, 0.1)",
                  borderRadius: "10px",
                  border: "1px solid rgba(255, 255, 255, 0.2)"
            }}
            >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "15px" }}>
            <div>
            <h3 style={{ color: "white", fontSize: "16px", marginBottom: "5px" }}>Asset: {transfer.serialNumber}</h3>
            <div style={{ fontSize: "14px", color: "#bbdefb" }}>
            Requested {new Date(transfer.requestTime * 1000).toLocaleString()}
            </div>
            </div>
            <div style={{
              padding: "6px 12px",
              backgroundColor: transfer.approved ? "rgba(76, 175, 80, 0.3)" : "rgba(255, 152, 0, 0.3)",
                  color: "white",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "bold"
            }}>
            {transfer.approved ? "Approved" : "Pending"}
            </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "15px", marginBottom: "15px" }}>
            <div>
            <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Current Owner</div>
            <div style={{
              padding: "8px",
              backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: "6px",
                  fontFamily: "monospace",
                  fontSize: "13px",
                  color: "white"
            }}>
            {transfer.from.slice(0, 10)}... ({wallets.find(w => w.address.toLowerCase() === transfer.from.toLowerCase())?.role || "Unknown"})
            </div>
            </div>
            <div>
            <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>New Owner</div>
            <div style={{
              padding: "8px",
              backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: "6px",
                  fontFamily: "monospace",
                  fontSize: "13px",
                  color: "white"
            }}>
            {transfer.to.slice(0, 10)}... ({wallets.find(w => w.address.toLowerCase() === transfer.to.toLowerCase())?.role || "Unknown"})
            </div>
            </div>
            <div>
            <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Requested By</div>
            <div style={{
              padding: "8px",
              backgroundColor: "rgba(255, 255, 255, 0.05)",
                  borderRadius: "6px",
                  fontSize: "13px",
                  color: "white",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px"
            }}>
            <div style={{
              width: "24px",
              height: "24px",
              borderRadius: "50%",
              backgroundColor: ROLE_COLORS[wallets.find(w => w.address.toLowerCase() === transfer.requester.toLowerCase())?.role] || "#757575",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "12px",
                  fontWeight: "bold",
                  color: "white"
            }}>
            {wallets.findIndex(w => w.address.toLowerCase() === transfer.requester.toLowerCase()) + 1}
            </div>
            <span>{wallets.find(w => w.address.toLowerCase() === transfer.requester.toLowerCase())?.role || "Unknown"}</span>
            </div>
            </div>
            <div>
            <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Status</div>
            <div style={{
              padding: "8px",
              backgroundColor: isRequester ? "rgba(33, 150, 243, 0.1)" :
              canApprove ? "rgba(76, 175, 80, 0.1)" :
              "rgba(255, 255, 255, 0.05)",
                  borderRadius: "6px",
                  fontSize: "13px",
                  color: isRequester ? "#2196f3" :
                  canApprove ? "#4caf50" :
                  "white",
                  fontWeight: "bold"
            }}>
            {isRequester ? "You requested this" :
              canApprove ? "You can approve this" :
              "Awaiting approval"}
              </div>
              </div>
              </div>

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
              <button
              onClick={() => getAsset(transfer.serialNumber)}
              style={{
                padding: "8px 15px",
                backgroundColor: "#2196f3",
                color: "white",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                fontSize: "13px"
              }}
              >
              View Asset
              </button>

              {isRequester && (
                <button
                onClick={() => {
                  cancelTransferRequest(transfer.serialNumber);
                  setShowPendingTransfers(false);
                }}
                style={{
                  padding: "8px 15px",
                  backgroundColor: "#f44336",
                  color: "white",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "13px"
                }}
                >
                Cancel Request
                </button>
              )}

              {canApprove && (
                <button
                onClick={() => {
                  approveTransfer(transfer.serialNumber);
                  setShowPendingTransfers(false);
                }}
                style={{
                  padding: "8px 15px",
                  backgroundColor: "#4caf50",
                  color: "white",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "13px"
                }}
                >
                Approve Transfer
                </button>
              )}
              </div>
              </div>
          );
        })}
        </div>
      )}

      <button
      onClick={() => setShowPendingTransfers(false)}
      style={{
        padding: "12px 20px",
        backgroundColor: "rgba(255, 255, 255, 0.2)",
                              color: "white",
                              border: "none",
                              borderRadius: "6px",
                              cursor: "pointer",
                              width: "100%",
                              marginTop: "20px"
      }}
      >
      Close
      </button>
      </div>
      </div>
    )}

    {/* Full History Modal with Approvers */}
    {showHistoryModal && (
      <div style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.7)",
                          display: "flex",
                          justifyContent: "center",
                          alignItems: "center",
                          zIndex: 1000,
                          backdropFilter: "blur(5px)"
      }}>
      <div style={{
        backgroundColor: "rgba(26, 35, 126, 0.95)",
                          padding: "30px",
                          borderRadius: "15px",
                          maxWidth: "800px",
                          width: "90%",
                          maxHeight: "80vh",
                          overflowY: "auto",
                          border: "2px solid rgba(255, 255, 255, 0.3)",
                          backdropFilter: "blur(10px)"
      }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
      <h2 style={{ color: "white", margin: 0 }}>Full Ownership History with Approvers</h2>
      <button
      onClick={() => setShowHistoryModal(false)}
      style={{
        background: "none",
        border: "none",
        color: "white",
        fontSize: "24px",
        cursor: "pointer"
      }}
      >
      ×
      </button>
      </div>

      <div style={{ marginBottom: "20px" }}>
      <div style={{ fontSize: "14px", color: "#bbdefb", marginBottom: "10px" }}>
      Asset: {asset?.serialNumber} • Total Owners: {fullHistory.length}
      </div>

      <div style={{
        maxHeight: "400px",
        overflowY: "auto",
        border: "1px solid rgba(255, 255, 255, 0.2)",
                          borderRadius: "8px",
                          padding: "10px"
      }}>
      {fullHistory.map((owner, index) => (
        <div
        key={index}
        style={{
          padding: "12px",
          marginBottom: "10px",
          backgroundColor: index === fullHistory.length - 1 ? "rgba(76, 175, 80, 0.2)" : "rgba(255, 255, 255, 0.05)",
                                          borderRadius: "6px",
                                          borderLeft: `4px solid ${index === fullHistory.length - 1 ? "#4caf50" : "#2196f3"}`
        }}
        >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "5px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <div style={{
          width: "30px",
          height: "30px",
          borderRadius: "50%",
          backgroundColor: index === fullHistory.length - 1 ? "#4caf50" : "#2196f3",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "14px",
          fontWeight: "bold",
          color: "white"
        }}>
        {index + 1}
        </div>
        <div>
        <div style={{ fontSize: "14px", fontWeight: "bold", color: "white" }}>
        Owner #{index + 1}
        </div>
        <div style={{
          padding: "2px 8px",
          backgroundColor: index === fullHistory.length - 1 ? "rgba(76, 175, 80, 0.3)" : "rgba(33, 150, 243, 0.3)",
                                          borderRadius: "4px",
                                          fontSize: "11px",
                                          color: "white",
                                          display: "inline-block"
        }}>
        {index === fullHistory.length - 1 ? "Current Owner" : "Previous Owner"}
        </div>
        </div>
        </div>
        {historyCreators[index] && (
          <div style={{
            fontSize: "12px",
            color: "#ff9800",
            backgroundColor: "rgba(255, 152, 0, 0.2)",
                                    padding: "4px 8px",
                                    borderRadius: "4px",
                                    fontFamily: "monospace"
          }}>
          Created by: {historyCreators[index].slice(0, 10)}...
          </div>
        )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", marginTop: "8px" }}>
        <div>
        <div style={{ fontSize: "12px", color: "#bbdefb", marginBottom: "4px" }}>Owner Address</div>
        <div style={{
          fontFamily: "monospace",
          fontSize: "13px",
          color: "#e0e0e0",
          padding: "8px",
          backgroundColor: "rgba(0, 0, 0, 0.3)",
                                          borderRadius: "4px",
                                          wordBreak: "break-all"
        }}>
        {owner}
        </div>
        </div>
        {historyCreators[index] && (
          <div>
          <div style={{ fontSize: "12px", color: "#bbdefb", marginBottom: "4px" }}>Creator/Requester</div>
          <div style={{
            fontFamily: "monospace",
            fontSize: "13px",
            color: "#ff9800",
            padding: "8px",
            backgroundColor: "rgba(255, 152, 0, 0.1)",
                                    borderRadius: "4px",
                                    wordBreak: "break-all",
                                    border: "1px solid rgba(255, 152, 0, 0.3)"
          }}>
          {historyCreators[index]}
          </div>
          </div>
        )}
        {historyApprovers[index] && historyApprovers[index] !== "0x0000000000000000000000000000000000000000" && (
          <div>
          <div style={{ fontSize: "12px", color: "#bbdefb", marginBottom: "4px" }}>Approver</div>
          <div style={{
            fontFamily: "monospace",
            fontSize: "13px",
            color: "#4caf50",
            padding: "8px",
            backgroundColor: "rgba(76, 175, 80, 0.1)",
                                                                                                                 borderRadius: "4px",
                                                                                                                 wordBreak: "break-all",
                                                                                                                 border: "1px solid rgba(76, 175, 80, 0.3)"
          }}>
          {historyApprovers[index]}
          </div>
          </div>
        )}
        </div>
        {index === 0 && historyCreators[index] && (
          <div style={{
            marginTop: "10px",
            padding: "8px",
            backgroundColor: "rgba(156, 39, 176, 0.2)",
                                                   borderRadius: "4px",
                                                   borderLeft: "3px solid #9c27b0"
          }}>
          <div style={{ fontSize: "12px", color: "#e1bee7" }}>
          <strong>Note:</strong> First owner was created by Asset Manager {historyCreators[index].slice(0, 10)}...
          </div>
          </div>
        )}
        {index > 0 && historyCreators[index] && (
          <div style={{
            marginTop: "10px",
            padding: "8px",
            backgroundColor: "rgba(33, 150, 243, 0.1)",
                                                 borderRadius: "4px",
                                                 borderLeft: "3px solid #2196f3"
          }}>
          <div style={{ fontSize: "12px", color: "#bbdefb" }}>
          <strong>Transfer:</strong>
          {historyApprovers[index] && historyApprovers[index] !== "0x0000000000000000000000000000000000000000" ? (
            <>
            Requested by {historyCreators[index].slice(0, 10)}..., Approved by {historyApprovers[index].slice(0, 10)}...
            </>
          ) : (
            <>
            Transferred by {historyCreators[index].slice(0, 10)}... (before approval system)
            </>
          )}
          </div>
          </div>
        )}
        </div>
      ))}
      </div>
      </div>

      <button
      onClick={() => setShowHistoryModal(false)}
      style={{
        padding: "12px 20px",
        backgroundColor: "rgba(255, 255, 255, 0.2)",
                          color: "white",
                          border: "none",
                          borderRadius: "6px",
                          cursor: "pointer",
                          width: "100%"
      }}
      >
      Close History
      </button>
      </div>
      </div>
    )}

    {/* Account Details Modal */}
    {showAccountModal && selectedAccountDetails && (
      <div style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.7)",
                                                    display: "flex",
                                                    justifyContent: "center",
                                                    alignItems: "center",
                                                    zIndex: 1000,
                                                    backdropFilter: "blur(5px)"
      }}>
      <div style={{
        backgroundColor: "rgba(26, 35, 126, 0.95)",
                                                    padding: "30px",
                                                    borderRadius: "15px",
                                                    maxWidth: "500px",
                                                    width: "90%",
                                                    border: "2px solid rgba(255, 255, 255, 0.3)",
                                                    backdropFilter: "blur(10px)"
      }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
      <h2 style={{ color: "white", margin: 0 }}>Account Details</h2>
      <button
      onClick={() => setShowAccountModal(false)}
      style={{
        background: "none",
        border: "none",
        color: "white",
        fontSize: "24px",
        cursor: "pointer"
      }}
      >
      ×
      </button>
      </div>

      <div style={{ marginBottom: "20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "15px" }}>
      <div style={{
        width: "50px",
        height: "50px",
        borderRadius: "50%",
        backgroundColor: ROLE_COLORS[selectedAccountDetails.role] || "#757575",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "20px",
        fontWeight: "bold",
        color: "white"
      }}>
      {selectedAccountDetails.index + 1}
      </div>
      <div>
      <div style={{ fontSize: "18px", fontWeight: "bold", color: "white" }}>
      Account {selectedAccountDetails.index + 1}
      </div>
      <div style={{
        padding: "4px 12px",
        backgroundColor: ROLE_COLORS[selectedAccountDetails.role] || "#757575",
        borderRadius: "20px",
        fontSize: "12px",
        color: "white",
        display: "inline-block",
        marginTop: "5px"
      }}>
      {selectedAccountDetails.role}
      </div>
      </div>
      </div>

      <div style={{ backgroundColor: "rgba(255, 255, 255, 0.1)", padding: "15px", borderRadius: "10px" }}>
      <div style={{ marginBottom: "15px" }}>
      <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Wallet Address</div>
      <div style={{
        fontFamily: "monospace",
        fontSize: "14px",
        color: "white",
        backgroundColor: "rgba(0, 0, 0, 0.3)",
                                                    padding: "10px",
                                                    borderRadius: "6px",
                                                    wordBreak: "break-all"
      }}>
      {selectedAccountDetails.address}
      </div>
      </div>

      <div style={{ marginBottom: "15px" }}>
      <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Balance</div>
      <div style={{
        fontSize: "24px",
        fontWeight: "bold",
        color: "#4caf50",
        padding: "10px",
        backgroundColor: "rgba(76, 175, 80, 0.2)",
                                                    borderRadius: "6px",
                                                    textAlign: "center"
      }}>
      {selectedAccountDetails.balance}
      </div>
      </div>

      <div style={{ marginBottom: "15px" }}>
      <div style={{ fontSize: "13px", color: "#bbdefb", marginBottom: "5px" }}>Permissions</div>
      <div style={{ display: "flex", gap: "10px" }}>
      <div style={{
        padding: "8px 12px",
        backgroundColor: selectedAccountDetails.isAdmin ? "rgba(244, 67, 54, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                    borderRadius: "6px",
                                                    fontSize: "12px",
                                                    color: "white",
                                                    flex: 1
      }}>
      Admin: {selectedAccountDetails.isAdmin ? "✓" : "✗"}
      </div>
      <div style={{
        padding: "8px 12px",
        backgroundColor: selectedAccountDetails.isManager ? "rgba(76, 175, 80, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                    borderRadius: "6px",
                                                    fontSize: "12px",
                                                    color: "white",
                                                    flex: 1
      }}>
      Manager: {selectedAccountDetails.isManager ? "✓" : "✗"}
      </div>
      <div style={{
        padding: "8px 12px",
        backgroundColor: selectedAccountDetails.isAuditor ? "rgba(255, 152, 0, 0.3)" : "rgba(255, 255, 255, 0.1)",
                                                    borderRadius: "6px",
                                                    fontSize: "12px",
                                                    color: "white",
                                                    flex: 1
      }}>
      Auditor: {selectedAccountDetails.isAuditor ? "✓" : "✗"}
      </div>
      </div>
      </div>
      </div>
      </div>

      {/* Admin Role Management Section */}
      {isAdmin && (
        <div style={{
          backgroundColor: "rgba(255, 255, 255, 0.1)",
                   padding: "15px",
                   borderRadius: "10px",
                   marginBottom: "20px",
                   border: "1px solid rgba(244, 67, 54, 0.5)"
        }}>
        <h3 style={{ color: "#f44336", fontSize: "16px", marginBottom: "15px" }}>Admin Role Management</h3>

        <div style={{ marginBottom: "15px" }}>
        <div style={{ fontSize: "14px", color: "#ffcdd2", marginBottom: "8px" }}>Manage User Roles</div>
        <input
        type="text"
        placeholder="Enter wallet address to manage"
        id="walletToManage"
        style={{
          width: "100%",
          padding: "10px",
          borderRadius: "6px",
          border: "1px solid rgba(255, 255, 255, 0.3)",
                   backgroundColor: "rgba(255, 255, 255, 0.1)",
                   color: "white",
                   marginBottom: "10px",
                   boxSizing: "border-box"
        }}
        />
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
        <button
        onClick={async () => {
          const input = document.getElementById('walletToManage');
          const address = input?.value.trim();

          if (!address || !validateAddress(address)) {
            alert("Please enter a valid Ethereum address");
            return;
          }

          try {
            const contract = await connectContract();
            const tx = await contract.grantAssetManager(address);
            await tx.wait();
            alert(`Asset Manager role granted to ${address.slice(0, 10)}...`);
            input.value = "";
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        style={{
          padding: "10px 15px",
          backgroundColor: "#4caf50",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Grant Manager
        </button>

        <button
        onClick={async () => {
          const input = document.getElementById('walletToManage');
          const address = input?.value.trim();

          if (!address || !validateAddress(address)) {
            alert("Please enter a valid Ethereum address");
            return;
          }

          try {
            const contract = await connectContract();
            const tx = await contract.grantAuditor(address);
            await tx.wait();
            alert(`Auditor role granted to ${address.slice(0, 10)}...`);
            input.value = "";
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        style={{
          padding: "10px 15px",
          backgroundColor: "#ff9800",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Grant Auditor
        </button>
        </div>

        <div style={{ display: "flex", gap: "10px" }}>
        <button
        onClick={async () => {
          const input = document.getElementById('walletToManage');
          const address = input?.value.trim();

          if (!address || !validateAddress(address)) {
            alert("Please enter a valid Ethereum address");
            return;
          }

          try {
            const contract = await connectContract();
            const tx = await contract.revokeAssetManager(address);
            await tx.wait();
            alert(`Asset Manager role revoked from ${address.slice(0, 10)}...`);
            input.value = "";
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        style={{
          padding: "10px 15px",
          backgroundColor: "#f44336",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Revoke Manager
        </button>

        <button
        onClick={async () => {
          const input = document.getElementById('walletToManage');
          const address = input?.value.trim();

          if (!address || !validateAddress(address)) {
            alert("Please enter a valid Ethereum address");
            return;
          }

          try {
            const contract = await connectContract();
            const tx = await contract.revokeAuditor(address);
            await tx.wait();
            alert(`Auditor role revoked from ${address.slice(0, 10)}...`);
            input.value = "";
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        style={{
          padding: "10px 15px",
          backgroundColor: "#ff5722",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: "pointer",
          flex: 1,
          fontWeight: "bold"
        }}
        >
        Revoke Auditor
        </button>
        </div>
        </div>

        <div style={{
          fontSize: "12px",
          color: "#ffcdd2",
          padding: "10px",
          backgroundColor: "rgba(0, 0, 0, 0.3)",
                   borderRadius: "6px"
        }}>
        <div style={{ marginBottom: "5px" }}><strong>Role Permissions:</strong></div>
        <div>• <span style={{ color: "#4caf50" }}>Asset Manager</span>: Can create, update, and request transfers</div>
        <div>• <span style={{ color: "#ff9800" }}>Auditor</span>: Can view full ownership history including creators and approvers</div>
        <div>• <span style={{ color: "#f44336" }}>Admin</span>: Can manage roles and view full history with creators/approvers</div>
        <div>• <span style={{ color: "#757575" }}>Viewer</span>: Can view assets only</div>
        <div style={{ marginTop: "5px", color: "#90caf9" }}>
        <strong>Transfer Workflow:</strong> Any Admin/Manager can request transfer → Another Admin/Manager must approve → Asset transfers
        </div>
        </div>
        </div>
      )}

      {/* Role Management for other accounts (when admin views non-admin accounts) */}
      {isAdmin && !selectedAccountDetails.isAdmin && (
        <div style={{
          backgroundColor: "rgba(255, 255, 255, 0.1)",
                                                      padding: "15px",
                                                      borderRadius: "10px",
                                                      marginBottom: "20px",
                                                      border: "1px solid rgba(255, 255, 255, 0.2)"
        }}>
        <h3 style={{ color: "white", fontSize: "16px", marginBottom: "15px" }}>Manage This Account's Roles</h3>

        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
        <button
        onClick={async () => {
          try {
            const contract = await connectContract();
            const tx = await contract.grantAssetManager(selectedAccountDetails.address);
            await tx.wait();
            alert("Asset Manager role granted!");
            fetchWallets();
            viewAccountDetails(selectedAccountDetails.index);
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        disabled={selectedAccountDetails.isManager}
        style={{
          padding: "10px 15px",
          backgroundColor: selectedAccountDetails.isManager ? "#757575" : "#4caf50",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: selectedAccountDetails.isManager ? "not-allowed" : "pointer",
          flex: 1,
          fontWeight: "bold",
          opacity: selectedAccountDetails.isManager ? 0.6 : 1
        }}
        >
        {selectedAccountDetails.isManager ? "✓ Manager" : "Grant Manager"}
        </button>

        <button
        onClick={async () => {
          try {
            const contract = await connectContract();
            const tx = await contract.grantAuditor(selectedAccountDetails.address);
            await tx.wait();
            alert("Auditor role granted!");
            fetchWallets();
            viewAccountDetails(selectedAccountDetails.index);
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        disabled={selectedAccountDetails.isAuditor}
        style={{
          padding: "10px 15px",
          backgroundColor: selectedAccountDetails.isAuditor ? "#757575" : "#ff9800",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: selectedAccountDetails.isAuditor ? "not-allowed" : "pointer",
          flex: 1,
          fontWeight: "bold",
          opacity: selectedAccountDetails.isAuditor ? 0.6 : 1
        }}
        >
        {selectedAccountDetails.isAuditor ? "✓ Auditor" : "Grant Auditor"}
        </button>
        </div>

        <div style={{ display: "flex", gap: "10px" }}>
        <button
        onClick={async () => {
          try {
            const contract = await connectContract();
            const tx = await contract.revokeAssetManager(selectedAccountDetails.address);
            await tx.wait();
            alert("Asset Manager role revoked!");
            fetchWallets();
            viewAccountDetails(selectedAccountDetails.index);
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        disabled={!selectedAccountDetails.isManager}
        style={{
          padding: "10px 15px",
          backgroundColor: selectedAccountDetails.isManager ? "#f44336" : "#757575",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: selectedAccountDetails.isManager ? "pointer" : "not-allowed",
          flex: 1,
          opacity: selectedAccountDetails.isManager ? 1 : 0.6
        }}
        >
        Revoke Manager
        </button>

        <button
        onClick={async () => {
          try {
            const contract = await connectContract();
            const tx = await contract.revokeAuditor(selectedAccountDetails.address);
            await tx.wait();
            alert("Auditor role revoked!");
            fetchWallets();
            viewAccountDetails(selectedAccountDetails.index);
          } catch (error) {
            alert("Error: " + error.message);
          }
        }}
        disabled={!selectedAccountDetails.isAuditor}
        style={{
          padding: "10px 15px",
          backgroundColor: selectedAccountDetails.isAuditor ? "#ff9800" : "#757575",
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: selectedAccountDetails.isAuditor ? "pointer" : "not-allowed",
          flex: 1,
          opacity: selectedAccountDetails.isAuditor ? 1 : 0.6
        }}
        >
        Revoke Auditor
        </button>
        </div>
        </div>
      )}

      <div style={{ display: "flex", gap: "10px" }}>
      <button
      onClick={() => {
        navigator.clipboard.writeText(selectedAccountDetails.address);
        alert("Address copied to clipboard!");
      }}
      style={{
        padding: "12px 20px",
        backgroundColor: "#2196f3",
        color: "white",
        border: "none",
        borderRadius: "6px",
        cursor: "pointer",
        flex: 1,
        fontWeight: "bold"
      }}
      >
      Copy Address
      </button>
      <button
      onClick={() => {
        setSelectedWallet(selectedAccountDetails.index);
        setShowAccountModal(false);
      }}
      style={{
        padding: "12px 20px",
        backgroundColor: "#4caf50",
        color: "white",
        border: "none",
        borderRadius: "6px",
        cursor: "pointer",
        flex: 1
      }}
      >
      Switch to This Account
      </button>
      <button
      onClick={() => setShowAccountModal(false)}
      style={{
        padding: "12px 20px",
        backgroundColor: "rgba(255, 255, 255, 0.2)",
                                                    color: "white",
                                                    border: "none",
                                                    borderRadius: "6px",
                                                    cursor: "pointer",
                                                    flex: 1
      }}
      >
      Close
      </button>
      </div>
      </div>
      </div>
    )}
    </div>
  );
}

export default App;
