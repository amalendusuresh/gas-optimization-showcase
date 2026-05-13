// Generates GasOptimizationReport.docx using docx-js.
// Run with:  node build_report.js
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  HeadingLevel, AlignmentType, BorderStyle, WidthType, ShadingType,
  LevelFormat, PageNumber, Footer, Header, PageBreak, TableOfContents,
  Bookmark, InternalHyperlink,
} = require("docx");

// ---------- styling helpers ----------
const ARIAL = "Arial";
const MONO  = "Consolas";

function P(text, opts = {}) {
  return new Paragraph({
    ...opts,
    children: [new TextRun({ text, font: ARIAL, size: 22, ...(opts.run || {}) })],
  });
}
function H1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 360, after: 200 },
    children: [new TextRun({ text, font: ARIAL, size: 32, bold: true })],
  });
}
function H2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 140 },
    children: [new TextRun({ text, font: ARIAL, size: 26, bold: true })],
  });
}
function H3(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 200, after: 100 },
    children: [new TextRun({ text, font: ARIAL, size: 23, bold: true })],
  });
}
function Body(text) {
  return new Paragraph({
    spacing: { after: 120 },
    children: [new TextRun({ text, font: ARIAL, size: 22 })],
  });
}
function Bullet(text) {
  return new Paragraph({
    numbering: { reference: "bullets", level: 0 },
    spacing: { after: 80 },
    children: [new TextRun({ text, font: ARIAL, size: 22 })],
  });
}
function Code(block) {
  // Render each line as its own paragraph in mono font with light grey shading.
  const lines = block.replace(/\t/g, "    ").split("\n");
  return lines.map((line, idx) =>
    new Paragraph({
      spacing: { before: idx === 0 ? 80 : 0, after: idx === lines.length - 1 ? 160 : 0 },
      shading: { type: ShadingType.CLEAR, fill: "F2F2F2", color: "auto" },
      indent: { left: 200 },
      children: [new TextRun({ text: line || " ", font: MONO, size: 18 })],
    })
  );
}

// ---------- table helpers ----------
const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" };
const allBorders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

function headerCell(text, w) {
  return new TableCell({
    borders: allBorders,
    width: { size: w, type: WidthType.DXA },
    shading: { fill: "1F4E79", type: ShadingType.CLEAR, color: "auto" },
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({
      children: [new TextRun({ text, font: ARIAL, size: 22, bold: true, color: "FFFFFF" })],
    })],
  });
}
function cell(text, w, mono = false) {
  return new TableCell({
    borders: allBorders,
    width: { size: w, type: WidthType.DXA },
    margins: { top: 70, bottom: 70, left: 120, right: 120 },
    children: [new Paragraph({
      children: [new TextRun({ text, font: mono ? MONO : ARIAL, size: 20 })],
    })],
  });
}

// Summary table at the top
function summaryTable() {
  const widths = [560, 3200, 3200, 2400]; // sums to 9360 DXA (US Letter content width)
  const tableWidth = widths.reduce((a, b) => a + b, 0);
  const rows = [];

  rows.push(new TableRow({
    tableHeader: true,
    children: [
      headerCell("#", widths[0]),
      headerCell("Technique", widths[1]),
      headerCell("Mechanism", widths[2]),
      headerCell("Typical saving", widths[3]),
    ],
  }));

  const data = [
    ["1",  "Custom errors vs require strings",  "Replaces revert string with 4-byte selector",   "~50 gas/word + bytecode"],
    ["2",  "Storage packing",                   "Pack <32-byte vars into one 32-byte slot",      "20,000 gas / saved slot"],
    ["3",  "unchecked math in loops",           "Skip Solidity 0.8 overflow checks where safe",  "30–40 gas / iteration"],
    ["4",  "calldata vs memory params",         "Avoid copying calldata → memory",               "~3 gas / word + expansion"],
    ["5",  "++i vs i++",                        "No copy of pre-increment value",                "~5 gas / iteration"],
    ["6",  "Cache storage in memory",           "Replace SLOAD (100g) with MLOAD (3g)",          "~97 gas / read"],
    ["7",  "constant / immutable",              "Inlined into bytecode, no SLOAD",               "~2,100 gas (cold)"],
    ["8",  "Short-circuit ordering",            "Evaluate cheap conditions first",               "SLOAD avoided"],
    ["9",  "Bitmap vs mapping<bool>",           "256 flags in one 32-byte slot",                 "~15,000 gas / extra flag"],
    ["10", "external vs public",                "Keeps args in calldata",                        "Per-arg copy cost"],
    ["11", "bytes32 vs string",                 "Fixed-size, no length word",                    "Multiple SSTOREs avoided"],
    ["12", "Inline assembly (Yul)",             "Skip ABI / bounds plumbing",                    "Varies (~10–80 gas)"],
  ];

  for (const r of data) {
    rows.push(new TableRow({
      children: [
        cell(r[0], widths[0]),
        cell(r[1], widths[1]),
        cell(r[2], widths[2]),
        cell(r[3], widths[3]),
      ],
    }));
  }

  return new Table({
    width: { size: tableWidth, type: WidthType.DXA },
    columnWidths: widths,
    rows,
  });
}

// ---------- technique section helper ----------
function section(num, title, intro, before, after, takeaways) {
  const children = [];
  children.push(H2(`${num}. ${title}`));
  children.push(Body(intro));
  if (before) {
    children.push(H3("Unoptimized"));
    children.push(...Code(before));
  }
  if (after) {
    children.push(H3("Optimized"));
    children.push(...Code(after));
  }
  if (takeaways && takeaways.length) {
    children.push(H3("Why it saves gas"));
    for (const t of takeaways) children.push(Bullet(t));
  }
  return children;
}

// ---------- document ----------
const doc = new Document({
  creator: "Claude",
  title: "Solidity Gas Optimization Techniques",

  styles: {
    default: { document: { run: { font: ARIAL, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 32, bold: true, font: ARIAL, color: "1F4E79" },
        paragraph: { spacing: { before: 360, after: 200 }, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 26, bold: true, font: ARIAL, color: "1F4E79" },
        paragraph: { spacing: { before: 280, after: 140 }, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 23, bold: true, font: ARIAL, color: "2E75B6" },
        paragraph: { spacing: { before: 200, after: 100 }, outlineLevel: 2 } },
    ],
  },

  numbering: {
    config: [{
      reference: "bullets",
      levels: [{
        level: 0, format: LevelFormat.BULLET, text: "•",
        alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720, hanging: 360 } } },
      }],
    }],
  },

  sections: [{
    properties: {
      page: {
        size: { width: 12240, height: 15840 },                  // US Letter
        margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
      },
    },
    footers: {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({ text: "Page ", font: ARIAL, size: 18, color: "808080" }),
            new TextRun({ children: [PageNumber.CURRENT], font: ARIAL, size: 18, color: "808080" }),
          ],
        })],
      }),
    },
    children: [
      // ---- Title page ----
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 2000, after: 200 },
        children: [new TextRun({ text: "Solidity Gas Optimization", font: ARIAL, size: 48, bold: true, color: "1F4E79" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 1200 },
        children: [new TextRun({ text: "Techniques, Mechanisms, and Measured Savings", font: ARIAL, size: 28, color: "595959" })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [new TextRun({ text: "A companion report to GasOptimization.sol", font: ARIAL, size: 22, italics: true })],
      }),
      new Paragraph({ children: [new PageBreak()] }),

      // ---- Introduction ----
      H1("Introduction"),
      Body(
        "Every operation on the Ethereum Virtual Machine (EVM) consumes gas, and storage writes dominate the bill — a cold SSTORE costs 20,000 gas, a warm one 2,900, while a stack operation is 3. Most user-facing gas savings therefore come from one of three places: avoiding storage writes, avoiding storage reads, or avoiding copies between calldata, memory, and storage."
      ),
      Body(
        "This report walks through twelve techniques the companion contract GasOptimization.sol demonstrates side-by-side. Each technique is paired so the included Hardhat test can measure the actual savings on your machine."
      ),

      H2("How to read the savings"),
      Body(
        "Gas numbers vary by Solidity version, optimizer runs, and input size. The figures quoted here are typical on solc 0.8.24 with the optimizer enabled at 200 runs. Run npx hardhat test against the included contract to see the exact numbers for your environment."
      ),

      // ---- Summary table ----
      H1("Summary of techniques"),
      summaryTable(),
      new Paragraph({ children: [new PageBreak()] }),

      // ---- Sections ----
      H1("Techniques in depth"),

      ...section(
        "1", "Custom errors vs require strings",
        "Solidity 0.8.4 introduced custom errors, which encode revert data as a 4-byte selector plus ABI-encoded arguments. Compared with a require(condition, \"message\") that ships the message string in the runtime bytecode and pays for memory expansion on every revert, custom errors cut both deployment and revert cost.",
        `require(msg.sender == owner, "GasOptimization: caller is not the owner");`,
        `error NotAuthorized(address caller);
...
if (msg.sender != owner) revert NotAuthorized(msg.sender);`,
        [
          "Removes the revert string from runtime bytecode — smaller deploy cost.",
          "Revert path emits 4 bytes of selector instead of N words of string.",
          "Lets you attach typed parameters (debugging is actually better, not worse).",
        ],
      ),

      ...section(
        "2", "Storage packing",
        "The EVM reads and writes storage in 32-byte (256-bit) slots. Variables declared next to each other are packed into the same slot if their combined size fits. Reordering a struct so that small types sit together can collapse four slots into one, eliminating three cold SSTOREs (60,000 gas) on the first write.",
        `struct UnpackedUser {
    uint256 id;        // slot 0
    uint256 balance;   // slot 1
    uint256 createdAt; // slot 2  (only needs uint64)
    uint256 isActive;  // slot 3  (only needs bool)
}`,
        `struct PackedUser {
    uint128 balance;   // slot 0 (16 bytes)
    uint64  createdAt; // slot 0 (8 bytes)
    uint32  id;        // slot 0 (4 bytes)
    bool    isActive;  // slot 0 (1 byte)
}`,
        [
          "Order matters: Solidity packs sequentially top-to-bottom.",
          "Reading a packed slot still needs a shift+mask, which costs a handful of gas — but the SSTORE win dominates.",
          "Pack hot fields (those updated together) into the same slot; split fields that change independently to avoid extra SSTOREs.",
        ],
      ),

      ...section(
        "3", "unchecked arithmetic in loops",
        "From Solidity 0.8 onward, every + - * inserts an overflow check. Inside loops where overflow is impossible — for example, incrementing i while i < arr.length — wrapping the increment in unchecked { } skips the check and saves roughly 30–40 gas per iteration.",
        `for (uint256 i = 0; i < arr.length; i++) {
    total += arr[i];
}`,
        `uint256 len = arr.length;
for (uint256 i; i < len;) {
    unchecked {
        total += arr[i];
        ++i;
    }
}`,
        [
          "Only use unchecked when you can prove overflow is impossible.",
          "Pair with loop-length caching for a compound saving.",
          "On long loops (n=100+) the savings stack up quickly.",
        ],
      ),

      ...section(
        "4", "calldata vs memory parameters",
        "Function parameters declared as memory are copied from calldata into RAM, paying ~3 gas per word plus memory expansion. If the function never mutates the array, calldata reads it directly. Switching memory → calldata is a one-keyword change that scales with array size.",
        `function processArray_Unoptimized(uint256[] memory arr) external pure returns (uint256) { ... }`,
        `function processArray_Optimized(uint256[] calldata arr) external pure returns (uint256) { ... }`,
        [
          "Available only on external functions (calldata isn't reachable from internal callers).",
          "Required if you want to push the array straight into another external call without copying.",
          "If you need to mutate the array, you must copy to memory anyway — pick the cheaper of (a) one explicit copy or (b) memory parameter.",
        ],
      ),

      ...section(
        "5", "++i vs i++",
        "Post-increment must preserve the original value on the stack (DUP + POP costs ~5 gas) so the caller can use the old value. Pre-increment doesn't. Inside a loop body that doesn't use the increment expression's value, ++i is strictly cheaper.",
        `for (uint256 i = 0; i < n; i++) { count++; }`,
        `for (uint256 i; i < n;) {
    ++count;
    unchecked { ++i; }
}`,
        [
          "Per-iteration saving is tiny — visible only on long loops.",
          "Often combined with unchecked for the same i to remove both overhead sources.",
        ],
      ),

      ...section(
        "6", "Cache storage reads in memory",
        "Each SLOAD costs 2,100 gas cold and 100 gas warm. Reading the same storage variable in a loop (length, mappings, etc.) repeats that cost. Copying it into a local variable once converts subsequent reads into 3-gas MLOADs.",
        `for (uint256 i = 0; i < values.length; i++) { // SLOAD every iter
    total += values[i];                       // SLOAD per index
}`,
        `uint256[] memory cached = values;             // one SLOAD batch
uint256 len = cached.length;
for (uint256 i; i < len;) {
    unchecked { total += cached[i]; ++i; }
}`,
        [
          "Be careful copying very large arrays into memory — memory expansion can dwarf the SLOAD savings.",
          "For single fields, just stash into a stack variable.",
          "Inside nested loops, cache the inner-loop bound outside.",
        ],
      ),

      ...section(
        "7", "constant and immutable",
        "constant values are inlined into bytecode at compile time. immutable values are written once during the constructor and inlined into the runtime bytecode at deploy time. Both eliminate SLOAD entirely. Use constant when the value is fixed at compile time (e.g., a math constant), immutable when it's known at deploy time (e.g., the deployer address, a fee parameter).",
        `uint256 public storedFee = 100; // 2,100 / 100 gas per read`,
        `uint256 public constant CONST_FEE = 100;     // 0 gas
uint256 public immutable IMMUTABLE_FEE;       // 0 gas
constructor() { IMMUTABLE_FEE = 100; }`,
        [
          "constant: compile-time literals only (no function calls).",
          "immutable: any value computable in the constructor.",
          "Both are inlined into runtime bytecode, so changing them requires a redeploy.",
        ],
      ),

      ...section(
        "8", "Short-circuit ordering",
        "Solidity evaluates && and || left-to-right and stops as soon as the answer is known. Putting a cheap stack check before an expensive SLOAD can skip the SLOAD on the common path.",
        `// SLOAD happens even when threshold == 0 would short-circuit
return registry[user] > threshold && threshold > 0;`,
        `// Cheap check first; SLOAD only runs if threshold > 0
return threshold > 0 && registry[user] > threshold;`,
        [
          "Order conditions from cheapest to most expensive.",
          "Put the most-likely-failing condition first for && (and most-likely-true for ||).",
          "Works for require too: require(cheap && expensive, ...)",
        ],
      ),

      ...section(
        "9", "Bitmap vs mapping(uint => bool)",
        "Each entry in mapping(uint => bool) occupies its own 32-byte slot — every first-write costs 20,000 gas. A uint256 bitmap stores 256 flags in a single slot, so flags 2..256 in the same word cost only the warm 5,000-gas SSTORE.",
        `mapping(uint256 => bool) public claimedMap;
function claim(uint256 id) external { claimedMap[id] = true; }`,
        `mapping(uint256 => uint256) private claimedBitmap;
function claim(uint256 id) external {
    uint256 wordIndex = id >> 8;     // id / 256
    uint256 bitIndex  = id & 0xff;   // id % 256
    claimedBitmap[wordIndex] |= (1 << bitIndex);
}`,
        [
          "Best when IDs cluster (e.g., NFT mint indices, airdrop claim slots).",
          "Sparse IDs scattered across the uint256 space erase the saving.",
          "OpenZeppelin's BitMaps library packages this pattern.",
        ],
      ),

      ...section(
        "10", "external vs public visibility",
        "A public function with an array/struct parameter is callable both internally and externally. To support the internal call, the compiler copies the argument to memory. external can read straight from calldata. If the function is only ever called from outside the contract, prefer external.",
        `function pingPublic(uint256[] memory arr) public pure returns (uint256) { return arr.length; }`,
        `function pingExternal(uint256[] calldata arr) external pure returns (uint256) { return arr.length; }`,
        [
          "Saving scales with parameter size — a uint256 doesn't matter much; a 100-element array does.",
          "If you need both internal and external access, expose an internal helper that the external wrapper calls.",
        ],
      ),

      ...section(
        "11", "bytes32 vs string for short identifiers",
        "string is a dynamic type: storage layout is one slot for the length and additional slots for the data. For identifiers <= 32 bytes (token tickers, role tags, status codes), bytes32 is a single fixed slot and avoids the length-word read on every access.",
        `string public nameString;
function setName(string calldata s) external { nameString = s; }`,
        `bytes32 public nameBytes32;
function setName(bytes32 b) external { nameBytes32 = b; }`,
        [
          "Comparable to string only when length never exceeds 32 bytes.",
          "Use bytes32 for AccessControl role identifiers (this is what OpenZeppelin's library does).",
          "Trade-off: bytes32 is harder to debug in block explorers without a helper.",
        ],
      ),

      ...section(
        "12", "Inline assembly (Yul)",
        "When a Solidity feature has overhead that you can prove is unnecessary — bounds checks, ABI plumbing, memory pointer juggling — inline assembly lets you write the minimal bytecode by hand. Use sparingly, document carefully, and always measure.",
        `function hashPair_Unoptimized(uint256 a, uint256 b) external pure returns (bytes32 h) {
    h = keccak256(abi.encodePacked(a, b));
}`,
        `function hashPair_Optimized(uint256 a, uint256 b) external pure returns (bytes32 h) {
    assembly {
        let m := mload(0x40)
        mstore(m, a)
        mstore(add(m, 0x20), b)
        h := keccak256(m, 0x40)
    }
}`,
        [
          "abi.encodePacked allocates a dynamic bytes array; the Yul version reuses the scratch memory pointer.",
          "Assembly skips Solidity's safety nets — write tests first, optimize second.",
          "Easy wins: length checks (iszero(s.length)), simple bitwise ops, common keccak patterns.",
        ],
      ),

      // ---- Caveats ----
      new Paragraph({ children: [new PageBreak()] }),
      H1("Caveats and anti-patterns"),
      Body(
        "Gas optimization is a means to an end, not the end itself. The following caveats are worth keeping in mind before reaching for any technique in this report."
      ),
      Bullet("Readability matters. Code with unchecked everywhere and inline assembly is harder to audit and easier to break. Apply optimizations where they actually move the needle — usually in hot paths called by every user."),
      Bullet("Measure, do not guess. The optimizer evolves, EVM hard forks change opcode costs, and small refactors can flip the winner. Always re-run gas tests after a Solidity version bump."),
      Bullet("Beware of micro-optimizations. Saving 5 gas per call on a function that runs once per upgrade is not worth the maintenance burden."),
      Bullet("Storage packing is fragile. Adding a new field to a struct in production can move the layout and break storage compatibility in upgradeable contracts. Plan slot layout up front."),
      Bullet("unchecked is a foot-gun. Use it only with a written justification of why overflow cannot occur in that specific block."),
      Bullet("Inline assembly bypasses ALL safety nets, including the free memory pointer convention. If you allocate scratch memory in Yul, restore the pointer or use mload(0x40) windows that the compiler also uses."),

      H1("Next steps"),
      Body("Open contracts/GasOptimization.sol and the matching test/GasOptimization.test.js. Run npx hardhat test to see the savings on your machine. Each test prints a row with unopt, opt, saved, and percentage columns, plus a grand total at the end."),
      Body("Once the numbers are visible, the natural extension is to apply the techniques to a real contract — a token, vault, or marketplace — and re-run the gas reporter to see end-to-end transaction costs drop."),
    ],
  }],
});

const outPath = path.join(__dirname, "GasOptimizationReport.docx");
Packer.toBuffer(doc).then(buf => {
  fs.writeFileSync(outPath, buf);
  console.log(`Wrote ${outPath} (${buf.length} bytes)`);
});
