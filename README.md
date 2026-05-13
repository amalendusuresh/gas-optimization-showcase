<h1 align="center">Gas Optimization Showcase</h1>

<p align="center">
  <b>A practical, measurable tour of 12 Solidity gas optimization techniques.</b><br>
  Every technique is implemented twice — once the naive way, once the optimized way —
  so a Hardhat test can call both and print the exact gas delta.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity" alt="Solidity 0.8.24">
  <img src="https://img.shields.io/badge/Hardhat-2.22-FFF100?logo=ethereum&logoColor=black" alt="Hardhat">
  <img src="https://img.shields.io/badge/Tests-Passing-2EA44F" alt="Tests passing">
  <img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License">
</p>

---

## Why this repo exists

Most "gas tips" lists give you a checklist with no numbers. This repo turns each tip into a runnable A/B test:

- One Solidity contract with **paired functions** — `*_Unoptimized` and `*_Optimized` versions doing the same work.
- A Hardhat test suite that calls both and prints `unopt / opt / saved / %` for every pair.
- A companion Word report (`GasOptimizationReport.docx`) that explains the *why* behind each technique with code snippets and caveats.

If you've ever wondered "is `unchecked` actually worth it?" or "how much does `bytes32` really save over `string`?" — run the tests and find out for your Solidity version, optimizer setting, and input sizes.

---

## Quick start

```bash
git clone https://github.com/<your-username>/gas-optimization-showcase.git
cd gas-optimization-showcase

npm install
npx hardhat compile
npx hardhat test
```

That's it. The test runner prints a table like this:

```
  1. require string vs custom error      unopt=  23847  opt=  23589  saved=    258  (1.08%)
  2. struct packing (4 slots → 1)        unopt=  88412  opt=  46318  saved=  42094  (47.61%)
  3. unchecked loop (n=100)              unopt=  29842  opt=  24917  saved=   4925  (16.50%)
  ...
  ==============================================================================
  TOTAL across 14 measurements:  unopt=XXXXXX  opt=XXXXXX  saved=XXXXX  (XX.X%)
  ==============================================================================
```

> The exact numbers depend on your solc version, optimizer runs, and input sizes — that's the whole point of running it yourself.

---

## Repository layout

```
.
├── contracts/
│   └── GasOptimization.sol          paired unoptimized vs optimized functions
├── test/
│   └── GasOptimization.test.js      measures and prints gas delta for each pair
├── hardhat.config.js                solc 0.8.24, optimizer enabled at 200 runs
├── package.json
├── GasOptimizationReport.docx       written report: techniques, mechanisms, caveats
├── .gitignore
└── README.md                        you are here
```

---

## The 12 techniques

| #  | Technique                         | Mechanism                                          | Typical saving                |
|----|-----------------------------------|----------------------------------------------------|-------------------------------|
| 1  | Custom errors vs `require` strings| 4-byte selector replaces revert string             | ~50 gas/word + bytecode       |
| 2  | Storage packing                   | Pack <32-byte vars into one 32-byte slot           | **20,000 gas / saved slot**   |
| 3  | `unchecked` math in loops         | Skip Solidity 0.8 overflow checks where safe       | 30–40 gas / iteration         |
| 4  | `calldata` vs `memory` params     | Avoid copying calldata → memory                    | ~3 gas / word + expansion     |
| 5  | `++i` vs `i++`                    | No copy of pre-increment value                     | ~5 gas / iteration            |
| 6  | Cache storage in memory           | Replace SLOAD (100g) with MLOAD (3g)               | ~97 gas / read                |
| 7  | `constant` / `immutable`          | Inlined into bytecode — no SLOAD                   | ~2,100 gas (cold)             |
| 8  | Short-circuit ordering            | Evaluate cheap conditions first                    | Skipped SLOADs                |
| 9  | Bitmap vs `mapping(uint => bool)` | 256 flags in one 32-byte slot                      | **~15,000 gas / extra flag**  |
| 10 | `external` vs `public`            | Keeps args in calldata                             | Per-arg copy cost             |
| 11 | `bytes32` vs `string`             | Fixed-size, no length word                         | Multiple SSTOREs avoided      |
| 12 | Inline assembly (Yul)             | Skip ABI / bounds plumbing                         | Varies (~10–80 gas)           |

The biggest wins (bolded) are about **avoiding storage writes**. The smaller ones are about **avoiding copies and redundant work**. The report goes into detail on each.

---

## Example: side-by-side from the contract

**Unoptimized**

```solidity
function sum_Unoptimized(uint256[] calldata arr) external pure returns (uint256 total) {
    for (uint256 i = 0; i < arr.length; i++) {
        total += arr[i];
    }
}
```

**Optimized** — caches `length`, uses `unchecked`, uses pre-increment

```solidity
function sum_Optimized(uint256[] calldata arr) external pure returns (uint256 total) {
    uint256 len = arr.length;
    for (uint256 i; i < len;) {
        unchecked {
            total += arr[i];
            ++i;
        }
    }
}
```

Run the tests and you'll see the difference for `n = 100` items.

---

## What's in the Word report

`GasOptimizationReport.docx` is a polished companion document covering, for each technique:

- **What it is** — plain-English explanation of the mechanism
- **Before / after** — the exact Solidity snippets from this repo
- **Why it saves gas** — the EVM-level reason (SLOAD vs MLOAD, slot layout, etc.)
- **Caveats** — when *not* to use it, what breaks, what to measure

Good for sharing with a team that wants to learn the techniques without reading the test output.

---

## Useful npm scripts

| Command              | What it does                                            |
|----------------------|---------------------------------------------------------|
| `npm run compile`    | `hardhat compile`                                       |
| `npm test`           | `hardhat test` — prints the gas comparison table        |
| `npm run gas`        | Same, with `hardhat-gas-reporter` output enabled        |

---

## Caveats

Gas optimization is a means, not an end. Apply techniques where they actually move the needle — usually hot paths called by every user. Always re-measure after a Solidity version bump or optimizer setting change.

Read the **"Caveats and anti-patterns"** section of the Word report before reaching for inline assembly or `unchecked` in real code.

---

## License

MIT — do whatever you want, no warranty.
