const hre = require("hardhat");

async function main() {
  console.log("Starting deployment...");

  // Deploy TransferApproval contract (which includes AssetRegistry and RoleManagement through inheritance)
  const TransferApproval = await hre.ethers.getContractFactory("TransferApproval");
  const transferApproval = await TransferApproval.deploy();

  await transferApproval.waitForDeployment();

  const address = await transferApproval.getAddress();
  console.log("TransferApproval contract deployed to:", address);

  // Verify the contract on Etherscan (optional)
  // await hre.run("verify:verify", {
  //   address: address,
  //   constructorArguments: [],
  // });

  console.log("Deployment completed successfully!");
  console.log("Contract Address:", address);
  console.log("Please update your App.js with this contract address");
}

main()
.then(() => process.exit(0))
.catch((error) => {
  console.error("Deployment failed:", error);
  process.exit(1);
});
