# Gas Optimization Showcase

A single Solidity contract that demonstrates 12 gas-saving techniques side-by-side, plus a Hardhat test suite that **measures the actual savings** on each pair.

## Files

```
contracts/GasOptimization.sol          # paired unoptimized vs optimized functions
test/GasOptimization.test.js           # measures gas delta for every pair
hardhat.config.js
package.json
GasOptimizationReport.docx             # written report explaining each technique
```

## Setup

```bash
npm install
npx hardhat compile
npx hardhat test
```

The test output prints a row per technique with `unopt`, `opt`, `saved`, and `%` columns, plus a grand total at the end.

## Techniques covered

1. Custom errors vs `require` strings
2. Storage packing (struct slot layout)
3. `unchecked { … }` in loops
4. `calldata` vs `memory` for read-only array params
5. `++i` vs `i++`
6. Caching storage reads in memory
7. `constant` / `immutable` vs storage
8. Short-circuit ordering of conditions
9. Bitmaps vs `mapping(uint => bool)`
10. `external` (calldata) vs `public` (memory) visibility
11. `bytes32` vs `string` for short identifiers
12. Inline assembly for primitives (`keccak256`, length checks)

The Word report goes deeper on the *why* behind each one.
