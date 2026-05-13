/** @type import('hardhat/config').HardhatUserConfig */
require("@nomicfoundation/hardhat-toolbox");

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      // Allow inline assembly without warnings as errors
      viaIR: false,
    },
  },
  gasReporter: {
    enabled: true,
    currency: "USD",
    // Set a coinmarketcap key to convert gas → USD; leave unset for plain gas units.
    // coinmarketcap: process.env.CMC_API_KEY,
    showMethodSig: true,
    excludeContracts: [],
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};
