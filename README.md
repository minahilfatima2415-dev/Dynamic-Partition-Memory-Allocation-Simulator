# Dynamic Partition Memory Allocation Simulator

**Course:** Operating Systems  **Department:** Software Engineering  **University:** University of Lahore
**Submitted to:** Hina Idrees

| Group Member   | SAP ID   |
|----------------|----------|
| Noor Fatima    | 70182042 |
| Minahil Fatima | 70180807 |
| Qandeel Akram  | 70180401 |

---

## 1. Introduction

Memory management is one of the most important jobs of an operating system. When many programs
(processes) run at the same time, the OS must decide **where in RAM** each process will be stored,
and it must take that memory back when the process finishes.

In **dynamic partitioning**, memory is not divided into fixed pieces in advance. Instead, each
process receives a partition of **exactly the size it asks for**, created at the moment the process
is loaded. When the process terminates, its partition becomes a free block (a "hole") again.

Over time, memory becomes a mix of used blocks and free holes. The OS needs a rule — an
**allocation algorithm** — to decide which hole a new process should go into. This project is an
interactive web application that simulates this whole process and shows it visually.

## 2. Objectives

1. Implement the four classic allocation algorithms: **First Fit, Best Fit, Worst Fit and Next Fit**.
2. Let users initialize memory, create processes, allocate memory and deallocate (terminate) processes.
3. Show memory as a **live visual map** with different colours for allocated and free blocks.
4. Demonstrate **external fragmentation** and the **merging of adjacent free blocks**.
5. Show memory statistics, including **Memory Utilization (%) = (Allocated Memory / Total Memory) × 100**.
6. Make theoretical OS concepts easy to understand through practical visualization.

## 3. Technologies Used

| Technology / Tool  | Purpose                                                    |
|--------------------|------------------------------------------------------------|
| HTML5              | Structure of the simulator (`index.html`)                  |
| CSS3               | Professional dark-navy dashboard design (`style.css`)      |
| JavaScript (plain) | Algorithms (`engine.js`) and user interface (`script.js`)  |
| Visual Studio Code | Writing and managing the code                              |
| Google Chrome      | Running and testing the application                        |

No frameworks, no database, no internet connection, no API keys. Everything runs locally in the browser.

## 4. Project Files

```
Dynamic-Partition-Memory-Allocation-Simulator/
├── index.html              ← the web page (open this in Chrome)
├── style.css               ← all design / colours / layout / animations
├── engine.js               ← the memory manager: 4 algorithms, allocation, deallocation, merging, statistics
├── script.js               ← connects the page to the engine: buttons, forms, visualization, log
├── README.md               ← this document
└── tests/
    ├── engine.test.js      ← 53 automated tests of the memory engine
    └── test-runner.html    ← open in Chrome to see the test results visually
```

**Why two JavaScript files?** `engine.js` contains only the memory logic (the "operating system" part).
`script.js` contains only the user interface. Keeping them separate means the algorithms can be
tested automatically, and the screen always shows the real memory state stored in the engine —
nothing on the memory map is hard-coded.

## 5. Features

- **Memory initialization** with validation (whole number, 1 – 1,048,576 KB) and quick-value buttons.
- **Process creation** with unique IDs (duplicates rejected, case-insensitive) and size validation.
- **Four allocation algorithms**, selectable through cards.
- **Allocation** with a clear success/failure message and the exact address range assigned.
- **Step-by-step explanation** of every block examined and why a block was chosen or rejected.
- **"How the block was split"** bar showing the process part and the remaining free part.
- **Deallocation** (terminate) with automatic **merging of adjacent free blocks** and a visual merge explanation.
- **Interactive memory map**: proportional blocks, process colours, sizes, start/end addresses,
  hover tooltips, click-to-terminate, "New / Remaining / Released" tags and the **Next Fit pointer**.
- **Memory Block Table**, **Active Processes table** and **Free Memory Blocks** list.
- **Statistics dashboard**: total, allocated, free, utilization (with formula), number and sizes of free
  blocks, active processes, last allocation status, success/failure counts, fragmentation percentage.
- **External fragmentation analysis**: gauge, plain-English explanation and list of processes currently
  blocked by fragmentation.
- **Algorithm comparison**: comparison table, "what-if" preview for any size, and a side-by-side
  run of all waiting processes with each algorithm (real memory is not changed).
- **Five sample scenarios**: Getting Started, Classic Textbook Example, External Fragmentation,
  Merging Free Blocks, Next Fit Wrap-Around.
- **Activity history** with timestamps and filters.
- **Toast notifications**, **confirmation dialogs** (reset, terminate, re-initialize), an **empty state**,
  a **welcome guide**, a **user guide/glossary** and **tooltips**.
- **Responsive design** for desktop, tablet and mobile.

## 6. How the Four Algorithms Work

Imagine memory currently has these free holes (in address order): **100, 500, 200, 300, 600 KB**,
and a process needs **212 KB**.

| Algorithm | Rule | Hole chosen for 212 KB | Leftover |
|-----------|------|------------------------|----------|
| **First Fit** | Start at address 0, take the **first** hole that is big enough. Stop searching there. | 500 KB (100 is too small) | 288 KB |
| **Best Fit** | Look at **all** holes, take the **smallest** one that is big enough. | 300 KB | 88 KB |
| **Worst Fit** | Look at **all** holes, take the **largest** one. | 600 KB | 388 KB |
| **Next Fit** | Like First Fit, but start searching **where the previous Next Fit allocation ended**. If the end of memory is reached, **wrap around** to address 0. | Depends on pointer | — |

**Next Fit pointer details:**
- After a Next Fit allocation, the pointer moves to the end of the newly allocated block.
- If that is exactly the end of memory, the pointer goes back to 0.
- Each block is examined at most once per search, so the search always ends.
- Only Next Fit allocations move the pointer (First/Best/Worst Fit do not).
- The orange line on the memory map shows the pointer position.

**When a process is placed in a hole**, the hole is split into two parts: the process (exactly
the requested size) and a smaller free hole with the remaining memory. If the sizes are equal, no
hole remains.

**When a process terminates**, its block becomes free. The simulator then checks the
**previous** block and the **next** block. If either is free, they are merged into one larger free block.

## 7. How to Run the Project in Visual Studio Code

1. Unzip the folder `Dynamic-Partition-Memory-Allocation-Simulator`.
2. Open **Visual Studio Code** → **File → Open Folder…** → select the folder.
3. **Option A (simplest):** in the Explorer, right-click `index.html` → **Reveal in File Explorer**,
   then double-click `index.html`. It opens in your default browser. If that browser isn't
   Chrome, right-click → **Open with → Google Chrome**.
4. **Option B (Live Server):** install the **Live Server** extension in VS Code (Extensions panel →
   search "Live Server" → Install). Then right-click `index.html` → **Open with Live Server**.
   The page reloads automatically whenever you save a file.

No installation, internet or database is needed.

## 8. How to Use the Simulator

### Initialize memory
1. Go to **Memory Setup** (left menu).
2. Type a capacity such as `1000` (KB) or click a quick value, then press **Initialize Memory**.
3. The memory map shows one big green free block from 0 KB to 1000 KB.
   Invalid entries (empty, letters, negative numbers, decimals, 0) show a red message.

### Create processes
1. Go to **Processes**.
2. The Process ID is filled in automatically (P1, P2 …); type the memory required, e.g. `200`.
3. Press **Add Process**. The process appears in the table with status **Waiting**.
   Duplicate IDs and invalid sizes (0, negative, larger than total memory) are rejected.

### Allocate memory
1. Go to **Allocate / Release**.
2. Click an algorithm card (First, Best, Worst or Next Fit).
3. Choose a waiting process and press **Allocate Memory** (or click **Allocate** in the process table).
4. The result panel shows **success or failure**, the **exact address range**, how the hole was
   split, and the **list of every block examined, with the reason for each decision**.

### Deallocate memory (terminate a process)
1. In **Terminate Process**, choose an allocated process and press **Terminate & Release Memory**.
   (You can also click a coloured block on the memory map, or a Terminate button in a table.)
2. The result panel shows the released block, whether the previous/next blocks were free,
   and the merged free block that results.

### Observe fragmentation
1. Click **Load fragmentation demo** in the **Fragmentation** section (or load the
   "External Fragmentation" scenario).
2. Memory has 400 KB free, but as two separate 200 KB holes. Try to allocate **P6 (300 KB)** — it
   **fails with every algorithm**, and the reason says *EXTERNAL FRAGMENTATION*.
3. Terminate **P3**. The three blocks merge into one 600 KB hole. Allocate P6 again — it succeeds.

### Reset
Press **Reset** (top bar or Memory Setup) and confirm. Memory returns to its original state:
one free block of the same capacity, no processes, and the Next Fit pointer at 0.

## 9. How to Test the Application

### Automated tests (53 tests)
- **In Chrome:** open `tests/test-runner.html`. It shows a green "53 / 53 tests passed" summary
  with every test listed.
- **In the VS Code terminal** (if Node.js is installed): `node tests/engine.test.js`

The tests cover: initialization and validation, duplicate and invalid processes, all four
algorithms separately (including the classic textbook example), Next Fit pointer and wrap-around,
successful and failed allocations, deallocation, merging with the previous block, the next block
and both, reuse of released memory, external fragmentation, utilization calculation, reset, and
a random **stress test of 6,000 operations** that checks after every step that:
no blocks overlap, no gaps exist, allocated + free = total, every process has exactly the size
it requested, and no two free blocks are left unmerged.

### Interface tests that were run
The user interface was also tested in Google Chrome with 70 automated checks (real button
clicks and form submissions), and every check passed. They covered the empty state, invalid
inputs, every algorithm, terminating processes, all merge cases, every scenario, the comparison
tools, reset with confirm/cancel, the activity-log filters and the mobile layout. No JavaScript
errors appeared.

### Manual test checklist (for the demonstration)

| # | Test | Steps | Expected result |
|---|------|-------|-----------------|
| 1 | Successful allocation | Init 1000, create P1=200, allocate (First Fit) | P1 at 0 – 200 KB, utilization 20% |
| 2 | Failed allocation | Init 500, create A=400 & allocate; create B=200 & allocate | B fails: "Not enough free memory" |
| 3 | Different sizes | Create 120, 330, 50 KB processes and allocate | Placed one after another: 0–120, 120–450, 450–500 |
| 4 | Multiple allocations | Load "Getting Started", allocate P1–P4 | 4 coloured blocks, free 74 KB |
| 5 | Deallocation | Terminate P2 | P2's block becomes green "Free" |
| 6 | Reuse released memory | Create P5=300, First Fit | P5 placed in P2's old hole |
| 7 | External fragmentation | Load fragmentation demo, allocate P6 | Fails although 400 KB is free |
| 8 | Merging | Load "Merging Free Blocks", terminate P2 | One 600 KB free block |
| 9 | Utilization | Allocate 250 + 125 KB of 1000 | Utilization 37.5% |
| 10 | Duplicate ID | Create P1 twice | Error: "Process ID "P1" already exists" |
| 11 | Invalid input | Capacity "abc" / size "-5" | Red error message, nothing created |
| 12 | Reset | Press Reset → Yes | One free block, no processes |
| 13 | Next Fit wrap-around | Load "Next Fit Wrap-Around", allocate P1 then P2 | P1 at 800 KB; P2 wraps to 0 KB |

## 10. Explanation in Simple Language (for the demonstration)

> Think of RAM as a long **parking street**. Each car (process) needs a space exactly as long as
> the car. When a car leaves, it leaves an empty gap. New cars must fit **completely** into a single
> gap — a car cannot be cut in half and parked in two gaps.
>
> - **First Fit** parks in the first gap from the start of the street that is long enough.
> - **Best Fit** checks every gap and parks in the one that is the *tightest* fit.
> - **Worst Fit** checks every gap and parks in the *longest* gap.
> - **Next Fit** remembers where it parked the last car and continues looking from there.
>
> If there are many small gaps, a long car may not fit anywhere **even though the total empty
> space is enough**. That is **external fragmentation**. When a car leaves next to an empty gap,
> the two gaps join into one bigger gap — that is **merging (coalescing)**.

### Suggested demo flow (about 5 minutes)
1. Show the empty state and initialize **1000 KB**. Point out the statistics cards.
2. Create P1=200, P2=300, P3=100 and allocate them with **First Fit**. Show the memory map and the
   step-by-step explanation.
3. Terminate **P2** → show the free hole. Create P4=250, switch to **Best Fit**, allocate → it reuses the hole.
4. Load **Classic Textbook Example** → **Compare Algorithms → Run comparison**: Best Fit places all 4
   processes, while First Fit and Worst Fit fail P4.
5. Load **External Fragmentation** → P6 fails → explain the gauge → terminate P3 → P6 succeeds (merging).
6. Load **Next Fit Wrap-Around** → show the orange pointer moving and the wrap-around message.
7. Show the **Activity History** and finish with **Reset**.

## 11. Viva Preparation — Likely Questions & Answers

**Q1. What is dynamic partitioning?**
Memory is divided into variable-sized partitions created at run time. Each partition is exactly
the size that a process requests.

**Q2. Difference between fixed and dynamic partitioning?**
Fixed partitioning divides memory into pre-set partitions, which causes *internal* fragmentation
(unused space inside a partition). Dynamic partitioning avoids internal fragmentation but can
cause *external* fragmentation.

**Q3. What is external fragmentation?**
Free memory exists in total, but it is split into non-contiguous holes that are each too small for
the request. Our "External Fragmentation" scenario shows 400 KB free as two 200 KB holes, and a
300 KB process fails.

**Q4. What is internal fragmentation? Does your simulator have it?**
Wasted space *inside* an allocated block. No. Our simulator gives each process exactly the size it
requests, so there is no internal fragmentation.

**Q5. How do you reduce external fragmentation?**
By merging (coalescing) adjacent free blocks when a process terminates, which our simulator does
automatically. Other methods are compaction (moving processes together) and paging/segmentation.

**Q6. Which algorithm is best?**
None is best in every case. Best Fit usually wastes the least space but is slower (it checks all
blocks) and leaves tiny holes. First Fit is simple and fast, and in practice it performs well.
Worst Fit keeps leftovers large but quickly destroys big holes. Next Fit spreads allocations
evenly across memory.

**Q7. Which algorithms search the whole list?**
Best Fit and Worst Fit always examine every block. First Fit and Next Fit stop at the first fit.

**Q8. How does Next Fit remember its position?**
The engine stores `nextFitPointer`, the address where the last Next Fit allocation ended. The next
search begins at the block containing that address and wraps around to address 0 if needed.

**Q9. How is utilization calculated?**
Memory Utilization (%) = (Allocated Memory ÷ Total Memory) × 100. Example: 375 KB of 1000 KB = 37.5%.

**Q10. How is the fragmentation percentage calculated?**
(1 − Largest Free Block ÷ Total Free Memory) × 100. 0% means all free memory is in one piece.
50% in the demo means half of the free memory is outside the largest hole.

**Q11. How do you make sure memory is never allocated twice or overlapping?**
Memory is stored as an ordered list of blocks that always covers addresses 0 to the total with no
gaps. A function `checkIntegrity()` verifies after every operation that blocks are contiguous,
sizes add up to the total, each process owns exactly one block of exactly its size, and no two
free blocks sit next to each other. A stress test of 6,000 random operations confirms this.

**Q12. What happens when allocation fails?**
The process stays in the **Waiting** state. The simulator explains why: memory full, not enough
total memory, or external fragmentation. The failure is logged and counted in the statistics.

**Q13. Why did you use plain HTML, CSS and JavaScript?**
That is what our proposal specified. It runs in any browser without installation and keeps the
focus on the algorithms rather than on frameworks.

## 12. Conclusion

The simulator turns abstract memory-management theory into something students can see and test.
It implements all four allocation algorithms correctly. It visualizes allocation and
deallocation, demonstrates external fragmentation and the merging of free blocks, and reports
accurate statistics, as described in the project proposal.
