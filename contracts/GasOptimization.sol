// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title GasOptimization
 * @notice Side-by-side showcase of common Solidity gas optimization techniques.
 *         Every technique exposes two functions: a `*_Unoptimized` version and
 *         an `*_Optimized` version that do the SAME work, so the included
 *         Hardhat test can measure the gas delta empirically.
 *
 * Techniques covered:
 *   1.  Custom errors vs. require strings
 *   2.  Storage packing (struct slot layout)
 *   3.  Unchecked arithmetic in loops
 *   4.  Calldata vs. memory for read-only array params
 *   5.  Pre-increment (++i) vs. post-increment (i++)
 *   6.  Caching storage reads in memory
 *   7.  Constant / immutable vs. plain storage
 *   8.  Short-circuit ordering (cheap checks first)
 *   9.  Bitmaps vs. mapping(uint => bool)
 *  10.  External vs. public visibility (calldata path)
 *  11.  Bytes32 vs. string for fixed-length identifiers
 *  12.  Inline assembly (hash + length checks)
 */
contract GasOptimization {
    // ---------------------------------------------------------------------
    // 1. CUSTOM ERRORS vs REQUIRE STRINGS
    // ---------------------------------------------------------------------
    // require("...") embeds the revert string in the bytecode and pays for it
    // on every revert (~50 gas/word). Custom errors only emit a 4-byte selector.

    error NotAuthorized(address caller);

    address public owner;

    function setOwner(address _o) external { owner = _o; }

    function onlyOwner_Unoptimized() external view returns (bool) {
        require(msg.sender == owner, "GasOptimization: caller is not the owner");
        return true;
    }

    function onlyOwner_Optimized() external view returns (bool) {
        if (msg.sender != owner) revert NotAuthorized(msg.sender);
        return true;
    }

    // ---------------------------------------------------------------------
    // 2. STORAGE PACKING
    // ---------------------------------------------------------------------
    // The EVM reads/writes storage in 32-byte slots. Variables that fit in
    // <32 bytes can share a slot if declared consecutively. Each new slot
    // touched costs 20,000 gas (cold) / 2,900 gas (warm) on write.

    struct UnpackedUser {
        uint256 id;        // slot 0
        uint256 balance;   // slot 1
        uint256 createdAt; // slot 2  (only needs uint64)
        uint256 isActive;  // slot 3  (only needs bool)
    } // 4 slots

    struct PackedUser {
        uint128 balance;   // slot 0 (lo 16 bytes)
        uint64  createdAt; // slot 0 (next 8 bytes)
        uint32  id;        // slot 0 (next 4 bytes)
        bool    isActive;  // slot 0 (next 1 byte)
    } // 1 slot — 29 bytes used out of 32

    UnpackedUser public unpackedUser;
    PackedUser   public packedUser;

    function writeUser_Unoptimized(
        uint256 id,
        uint256 balance,
        uint256 createdAt,
        bool isActive
    ) external {
        unpackedUser = UnpackedUser(id, balance, createdAt, isActive ? 1 : 0);
    }

    function writeUser_Optimized(
        uint32 id,
        uint128 balance,
        uint64 createdAt,
        bool isActive
    ) external {
        packedUser = PackedUser(balance, createdAt, id, isActive);
    }

    // ---------------------------------------------------------------------
    // 3. UNCHECKED ARITHMETIC IN LOOPS
    // ---------------------------------------------------------------------
    // Solidity 0.8+ inserts overflow checks on every + - *. Inside loops
    // where overflow is impossible (e.g., i < array.length), `unchecked`
    // saves ~30-40 gas per iteration.

    function sum_Unoptimized(uint256[] calldata arr) external pure returns (uint256 total) {
        for (uint256 i = 0; i < arr.length; i++) {
            total += arr[i];
        }
    }

    function sum_Optimized(uint256[] calldata arr) external pure returns (uint256 total) {
        uint256 len = arr.length; // cache length (technique #6 applied)
        for (uint256 i; i < len;) {
            unchecked {
                total += arr[i];
                ++i;
            }
        }
    }

    // ---------------------------------------------------------------------
    // 4. CALLDATA vs MEMORY for read-only params
    // ---------------------------------------------------------------------
    // `memory` copies calldata into RAM (costs ~3 gas/word + expansion).
    // `calldata` reads directly. Use calldata whenever the array isn't
    // mutated inside the function.

    function processArray_Unoptimized(uint256[] memory arr) external pure returns (uint256) {
        uint256 acc;
        for (uint256 i = 0; i < arr.length; i++) acc += arr[i];
        return acc;
    }

    function processArray_Optimized(uint256[] calldata arr) external pure returns (uint256) {
        uint256 acc;
        uint256 len = arr.length;
        for (uint256 i; i < len;) {
            unchecked { acc += arr[i]; ++i; }
        }
        return acc;
    }

    // ---------------------------------------------------------------------
    // 5. ++i vs i++
    // ---------------------------------------------------------------------
    // Post-increment must keep a copy of the original value on the stack
    // (3 gas DUP + 2 gas POP). Pre-increment doesn't. Tiny per-iteration,
    // measurable across long loops.

    function increment_PostInc(uint256 n) external pure returns (uint256 count) {
        for (uint256 i = 0; i < n; i++) {
            count++;
        }
    }

    function increment_PreInc(uint256 n) external pure returns (uint256 count) {
        for (uint256 i; i < n;) {
            ++count;
            unchecked { ++i; }
        }
    }

    // ---------------------------------------------------------------------
    // 6. CACHE STORAGE READS IN MEMORY
    // ---------------------------------------------------------------------
    // Every SLOAD of the same slot inside the same tx still costs 100 gas
    // (warm). Reading once into a stack/memory var is 3 gas per subsequent
    // use — huge in hot loops.

    uint256[] public values;

    function setValues(uint256[] calldata _v) external {
        delete values;
        for (uint256 i; i < _v.length; ++i) values.push(_v[i]);
    }

    function sumValues_Unoptimized() external view returns (uint256 total) {
        for (uint256 i = 0; i < values.length; i++) { // SLOAD values.length each iter
            total += values[i];                       // SLOAD slot per index
        }
    }

    function sumValues_Optimized() external view returns (uint256 total) {
        uint256[] memory cached = values; // single big SLOAD into memory
        uint256 len = cached.length;
        for (uint256 i; i < len;) {
            unchecked { total += cached[i]; ++i; }
        }
    }

    // ---------------------------------------------------------------------
    // 7. CONSTANT / IMMUTABLE vs STORAGE
    // ---------------------------------------------------------------------
    // `constant` is inlined at compile time → 0 SLOAD.
    // `immutable` is written once in the constructor and inlined into runtime
    //  bytecode → 0 SLOAD.
    // Regular storage = 2,100 gas (cold) / 100 gas (warm) on every read.

    uint256 public storedFee = 100;                       // SLOAD on each read
    uint256 public constant CONST_FEE = 100;              // free
    uint256 public immutable IMMUTABLE_FEE;               // free

    constructor() {
        IMMUTABLE_FEE = 100;
    }

    function readFee_Unoptimized() external view returns (uint256) { return storedFee; }
    function readFee_Constant()    external pure returns (uint256) { return CONST_FEE; }
    function readFee_Immutable()   external view returns (uint256) { return IMMUTABLE_FEE; }

    // ---------------------------------------------------------------------
    // 8. SHORT-CIRCUIT ORDERING
    // ---------------------------------------------------------------------
    // `&&` stops at the first false; `||` stops at the first true.
    // Put the cheaper / more-likely-failing condition first so the
    // expensive one is skipped on the common path.

    mapping(address => uint256) public registry;

    function check_Unoptimized(address user, uint256 threshold) external view returns (bool) {
        // Expensive SLOAD evaluated first even if `threshold == 0` would skip it
        return registry[user] > threshold && threshold > 0;
    }

    function check_Optimized(address user, uint256 threshold) external view returns (bool) {
        // Cheap stack comparison first; SLOAD only runs if threshold > 0
        return threshold > 0 && registry[user] > threshold;
    }

    // ---------------------------------------------------------------------
    // 9. BITMAPS vs mapping(uint => bool)
    // ---------------------------------------------------------------------
    // mapping(uint => bool) burns one whole 32-byte slot per flag (20,000 gas
    // on the cold first write). A uint256 bitmap stores 256 flags in one slot.

    mapping(uint256 => bool) public claimedMap;
    mapping(uint256 => uint256) private claimedBitmap; // index/256 → 256-bit word

    function claim_Unoptimized(uint256 id) external { claimedMap[id] = true; }

    function claim_Optimized(uint256 id) external {
        uint256 wordIndex = id >> 8;          // id / 256
        uint256 bitIndex  = id & 0xff;        // id % 256
        claimedBitmap[wordIndex] |= (1 << bitIndex);
    }

    function isClaimed_Optimized(uint256 id) external view returns (bool) {
        return (claimedBitmap[id >> 8] & (1 << (id & 0xff))) != 0;
    }

    // ---------------------------------------------------------------------
    // 10. EXTERNAL vs PUBLIC visibility
    // ---------------------------------------------------------------------
    // `public` functions must copy array/struct args from calldata to memory
    // so internal Solidity callers can use them. `external` keeps them in
    // calldata. For functions only meant to be called from outside, prefer
    // `external`.

    function pingPublic(uint256[] memory arr) public pure returns (uint256) {
        return arr.length;
    }

    function pingExternal(uint256[] calldata arr) external pure returns (uint256) {
        return arr.length;
    }

    // ---------------------------------------------------------------------
    // 11. BYTES32 vs STRING for short identifiers
    // ---------------------------------------------------------------------
    // string is dynamic — length word + data words + bounds checks. If the
    // identifier is <= 32 bytes (ticker symbols, role names, short codes),
    // bytes32 is one stack slot and costs far less.

    string  public nameString;
    bytes32 public nameBytes32;

    function setName_String(string calldata s)   external { nameString  = s; }
    function setName_Bytes32(bytes32 b)          external { nameBytes32 = b; }

    // ---------------------------------------------------------------------
    // 12. INLINE ASSEMBLY (Yul) for cheap primitives
    // ---------------------------------------------------------------------
    // The compiler is good, but in tight cases inline assembly skips
    // bounds checks and ABI plumbing. Use sparingly and only when
    // you've measured a real win.

    function hashPair_Unoptimized(uint256 a, uint256 b) external pure returns (bytes32 h) {
        h = keccak256(abi.encodePacked(a, b));
    }

    function hashPair_Optimized(uint256 a, uint256 b) external pure returns (bytes32 h) {
        assembly {
            let m := mload(0x40)   // scratch memory pointer
            mstore(m, a)
            mstore(add(m, 0x20), b)
            h := keccak256(m, 0x40)
        }
    }

    // Empty-string check: `bytes(s).length == 0` decodes string into memory.
    // Assembly reads the calldata length word directly.

    function isEmpty_Unoptimized(string calldata s) external pure returns (bool) {
        return bytes(s).length == 0;
    }

    function isEmpty_Optimized(string calldata s) external pure returns (bool empty) {
        assembly {
            empty := iszero(s.length)
        }
    }
}
