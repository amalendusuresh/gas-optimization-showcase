# Gas Optimization Showcase

A practical, measurable tour of 12 Solidity gas optimization techniques — every technique implemented twice, once the naive way and once optimized, with a Hardhat test suite that calls both versions and prints the exact gas delta for each pair.
Built on Solidity 0.8.24 and the Hardhat toolbox, with side-by-side code, an executable benchmark, and a written report that explains the *why* behind each technique.

## What's Included

* ✅ Single contract (`GasOptimization.sol`) with 12 paired unoptimized/optimized functions
* ✅ Custom errors vs `require` strings — measure the bytecode + revert-path savings
* ✅ Storage packing — pack `uint128 + uint64 + uint32 + bool` into one slot
* ✅ `unchecked { }` math in loops — skip Solidity 0.8 overflow checks where safe
* ✅ `calldata` vs `memory` for read-only array parameters
* ✅ `++i` vs `i++`, pre-increment savings inside tight loops
* ✅ Caching storage reads in memory — replace repeated SLOADs with MLOADs
* ✅ `constant` / `immutable` vs plain storage — inlined into bytecode
* ✅ Short-circuit ordering — cheap stack checks before expensive SLOADs
* ✅ Bitmaps vs `mapping(uint => bool)` — 256 flags per slot
* ✅ `external` (calldata) vs `public` (memory) visibility
* ✅ `bytes32` vs `string` for fixed-length identifiers
* ✅ Inline assembly (Yul) for `keccak256` and length checks
* ✅ Hardhat test suite — calls every pair and prints `unopt / opt / saved / %`
* ✅ Word report (`GasOptimizationReport.docx`) — explains each technique, mechanism, and caveats

## Summary of Techniques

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

The biggest wins (bolded) come from avoiding storage writes. The smaller ones come from avoiding copies and redundant work.

## Files

```
contracts/GasOptimization.sol          paired unoptimized vs optimized functions
test/GasOptimization.test.js           measures gas delta for every pair
hardhat.config.js                      solc 0.8.24, optimizer at 200 runs
package.json
GasOptimizationReport.docx             written report explaining each technique
.gitignore
```

## Setup

```bash
npm install
npx hardhat compile
npx hardhat test
```

The test output prints a row per technique with `unopt`, `opt`, `saved`, and `%` columns, plus a grand total at the end:

```
1. require string vs custom error      unopt=  23847  opt=  23589  saved=    258  (1.08%)
2. struct packing (4 slots → 1)        unopt=  88412  opt=  46318  saved=  42094  (47.61%)
3. unchecked loop (n=100)              unopt=  29842  opt=  24917  saved=   4925  (16.50%)
...
```

Exact numbers depend on your solc version, optimizer runs, and input sizes — that's the point of running it yourself.

## Example

Unoptimized:

```solidity
function sum_Unoptimized(uint256[] calldata arr) external pure returns (uint256 total) {
    for (uint256 i = 0; i < arr.length; i++) {
        total += arr[i];
    }
}
```

Optimized — caches `length`, uses `unchecked`, uses pre-increment:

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

## Caveats

Gas optimization is a means, not an end. Apply techniques where they actually move the needle — usually hot paths called by every user. Always re-measure after a Solidity version bump or optimizer setting change. Read the "Caveats and anti-patterns" section of the Word report before reaching for inline assembly or `unchecked` in real code.

## License

MIT
