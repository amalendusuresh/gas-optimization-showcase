// SPDX-License-Identifier: MIT
// Hardhat test that calls every unoptimized/optimized pair on
// GasOptimization.sol and prints the gas delta.
//
// Run:  npx hardhat test

const { expect } = require("chai");
const { ethers } = require("hardhat");

// ---------- helpers ----------
async function gasUsed(txPromise) {
  const tx = await txPromise;
  const receipt = await tx.wait();
  return Number(receipt.gasUsed);
}

// estimateGas works for both view and state-changing fns and gives us a
// number we can compare without actually mining a transaction.
async function gasEstimate(contract, fnName, args = []) {
  return Number(await contract[fnName].estimateGas(...args));
}

function pct(unopt, opt) {
  if (unopt === 0) return "0.00";
  return (((unopt - opt) / unopt) * 100).toFixed(2);
}

function row(label, unopt, opt) {
  const saved = unopt - opt;
  const p = pct(unopt, opt);
  console.log(
    `  ${label.padEnd(38)} ` +
    `unopt=${String(unopt).padStart(7)}  ` +
    `opt=${String(opt).padStart(7)}  ` +
    `saved=${String(saved).padStart(7)}  ` +
    `(${p}%)`
  );
  return { label, unopt, opt, saved, pct: Number(p) };
}

// ---------- tests ----------
describe("GasOptimization — measured savings", function () {
  let c, owner, other;
  const results = [];

  before(async function () {
    [owner, other] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("GasOptimization");
    c = await Factory.deploy();
    await c.waitForDeployment();
    await c.setOwner(owner.address);
    console.log(""); // spacing
  });

  after(function () {
    // Pretty totals
    const totalUnopt = results.reduce((s, r) => s + r.unopt, 0);
    const totalOpt   = results.reduce((s, r) => s + r.opt,   0);
    console.log("\n  " + "=".repeat(78));
    console.log(
      `  TOTAL across ${results.length} techniques: ` +
      `unopt=${totalUnopt}  opt=${totalOpt}  saved=${totalUnopt - totalOpt} ` +
      `(${pct(totalUnopt, totalOpt)}%)`
    );
    console.log("  " + "=".repeat(78) + "\n");
  });

  it("1. custom errors vs require strings", async function () {
    // Force a revert path to expose the string cost — measure via estimateGas
    // on a calling EOA that is NOT the owner. Use try/catch around the call
    // to fetch the gas-used estimate on revert by encoding manually.
    // Simpler: measure the success path (owner caller) where the require
    // string still bloats bytecode/runtime checks.
    const u = await gasEstimate(c.connect(owner), "onlyOwner_Unoptimized");
    const o = await gasEstimate(c.connect(owner), "onlyOwner_Optimized");
    results.push(row("1. require string vs custom error", u, o));
    // Custom error path should be <= require path
    expect(o).to.be.lte(u);
  });

  it("2. storage packing (struct)", async function () {
    const u = await gasUsed(
      c.writeUser_Unoptimized(1, 1000n, 1700000000n, true)
    );
    const o = await gasUsed(
      c.writeUser_Optimized(1, 1000n, 1700000000n, true)
    );
    results.push(row("2. struct packing (4 slots → 1)", u, o));
    expect(o).to.be.lt(u);
  });

  it("3. unchecked math in loop", async function () {
    const arr = Array.from({ length: 100 }, (_, i) => BigInt(i));
    const u = await gasEstimate(c, "sum_Unoptimized", [arr]);
    const o = await gasEstimate(c, "sum_Optimized",   [arr]);
    results.push(row("3. unchecked loop (n=100)", u, o));
    expect(o).to.be.lt(u);
  });

  it("4. calldata vs memory params", async function () {
    const arr = Array.from({ length: 100 }, (_, i) => BigInt(i));
    const u = await gasEstimate(c, "processArray_Unoptimized", [arr]);
    const o = await gasEstimate(c, "processArray_Optimized",   [arr]);
    results.push(row("4. calldata vs memory (n=100)", u, o));
    expect(o).to.be.lt(u);
  });

  it("5. ++i vs i++", async function () {
    const u = await gasEstimate(c, "increment_PostInc", [200]);
    const o = await gasEstimate(c, "increment_PreInc",  [200]);
    results.push(row("5. ++i vs i++ (n=200)", u, o));
    expect(o).to.be.lt(u);
  });

  it("6. cache storage array in memory", async function () {
    const arr = Array.from({ length: 50 }, (_, i) => BigInt(i + 1));
    await (await c.setValues(arr)).wait();
    const u = await gasEstimate(c, "sumValues_Unoptimized");
    const o = await gasEstimate(c, "sumValues_Optimized");
    results.push(row("6. cache storage array (n=50)", u, o));
    expect(o).to.be.lt(u);
  });

  it("7. constant / immutable vs storage", async function () {
    const u = await gasEstimate(c, "readFee_Unoptimized");
    const cst = await gasEstimate(c, "readFee_Constant");
    const imm = await gasEstimate(c, "readFee_Immutable");
    results.push(row("7a. storage vs constant", u, cst));
    results.push(row("7b. storage vs immutable", u, imm));
    expect(cst).to.be.lt(u);
    expect(imm).to.be.lt(u);
  });

  it("8. short-circuit ordering", async function () {
    // threshold = 0 → optimized version skips the SLOAD entirely
    const u = await gasEstimate(c, "check_Unoptimized", [other.address, 0]);
    const o = await gasEstimate(c, "check_Optimized",   [other.address, 0]);
    results.push(row("8. short-circuit ordering", u, o));
    expect(o).to.be.lte(u);
  });

  it("9. bitmap vs mapping<bool>", async function () {
    // First write to a fresh id in each
    const u = await gasUsed(c.claim_Unoptimized(0));
    const o = await gasUsed(c.claim_Optimized(0));
    results.push(row("9. bitmap vs mapping<bool> (1st write)", u, o));
    // For the first write into either, both pay 20k cold SSTORE.
    // The bitmap pays off on the 2nd..256th flag in the same word.
    // Show that with a second write into the same bitmap word:
    const u2 = await gasUsed(c.claim_Unoptimized(1));        // new slot, cold 20k
    const o2 = await gasUsed(c.claim_Optimized(1));          // same word, warm 5k
    results.push(row("9b. bitmap 2nd flag in word", u2, o2));
    expect(o2).to.be.lt(u2);
  });

  it("10. external (calldata) vs public (memory)", async function () {
    const arr = Array.from({ length: 50 }, (_, i) => BigInt(i));
    const u = await gasEstimate(c, "pingPublic",   [arr]);
    const o = await gasEstimate(c, "pingExternal", [arr]);
    results.push(row("10. public+memory vs external+calldata", u, o));
    expect(o).to.be.lte(u);
  });

  it("11. string vs bytes32 identifier", async function () {
    const name = "MYTOKEN";
    const u = await gasUsed(c.setName_String(name));
    const b = ethers.encodeBytes32String(name);
    const o = await gasUsed(c.setName_Bytes32(b));
    results.push(row("11. string vs bytes32", u, o));
    expect(o).to.be.lt(u);
  });

  it("12. inline assembly: hashPair", async function () {
    const u = await gasEstimate(c, "hashPair_Unoptimized", [123, 456]);
    const o = await gasEstimate(c, "hashPair_Optimized",   [123, 456]);
    results.push(row("12a. asm keccak vs abi.encodePacked", u, o));
    expect(o).to.be.lte(u);
  });

  it("12. inline assembly: isEmpty", async function () {
    const u = await gasEstimate(c, "isEmpty_Unoptimized", ["hello"]);
    const o = await gasEstimate(c, "isEmpty_Optimized",   ["hello"]);
    results.push(row("12b. asm length check", u, o));
    expect(o).to.be.lte(u);
  });
});
