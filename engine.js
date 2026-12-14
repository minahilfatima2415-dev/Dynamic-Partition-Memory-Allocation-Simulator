/* =====================================================================
 * Dynamic Partition Memory Allocation Simulator — Memory Engine
 * ---------------------------------------------------------------------
 * This file contains ONLY the memory-management logic (no HTML/CSS).
 * Keeping the logic separate from the user interface means:
 *   1. The algorithms can be tested automatically (see tests/).
 *   2. The visualization always shows the REAL memory state stored here.
 *
 * Memory model
 * ------------
 * Memory is a list of contiguous blocks ordered by address:
 *     { start: <KB address>, size: <KB>, pid: <process id or null> }
 * pid === null  -> the block is FREE (a "hole")
 * pid !== null  -> the block is ALLOCATED to that process
 *
 * The blocks always cover the whole memory exactly once:
 *     block[0].start = 0
 *     block[i].start = block[i-1].start + block[i-1].size
 *     sum of all sizes = total memory capacity
 * ===================================================================== */
(function (global) {
  'use strict';

  /** Information about the four allocation algorithms. */
  const ALGORITHMS = {
    first: {
      key: 'first',
      name: 'First Fit',
      short: 'Allocates the FIRST free block (from address 0) that is large enough.',
    },
    best: {
      key: 'best',
      name: 'Best Fit',
      short: 'Searches ALL free blocks and allocates the SMALLEST block that is large enough.',
    },
    worst: {
      key: 'worst',
      name: 'Worst Fit',
      short: 'Searches ALL free blocks and allocates the LARGEST free block.',
    },
    next: {
      key: 'next',
      name: 'Next Fit',
      short: 'Like First Fit, but continues searching from where the previous Next Fit allocation ended, wrapping around if needed.',
    },
  };

  const MAX_CAPACITY = 1048576; // 1 GB expressed in KB
  const PID_PATTERN = /^[A-Za-z0-9_-]{1,12}$/;

  /** Converts any user input into a positive whole number, or returns an error. */
  function parsePositiveInteger(raw, label, max) {
    const text = String(raw === undefined || raw === null ? '' : raw).trim();
    if (text === '') return { ok: false, error: `${label} is required.` };
    if (!/^\d+$/.test(text)) {
      if (/^-/.test(text)) return { ok: false, error: `${label} cannot be negative.` };
      if (/^\d*\.\d+$/.test(text)) return { ok: false, error: `${label} must be a whole number (no decimals).` };
      return { ok: false, error: `${label} must be a whole number in KB (digits only).` };
    }
    const value = Number(text);
    if (value <= 0) return { ok: false, error: `${label} must be greater than 0 KB.` };
    if (max !== undefined && value > max) {
      return { ok: false, error: `${label} cannot exceed ${max.toLocaleString()} KB.` };
    }
    return { ok: true, value };
  }

  class MemoryManager {
    /**
     * @param {number|string} capacity total memory in KB
     */
    constructor(capacity) {
      const parsed = MemoryManager.validateCapacity(capacity);
      if (!parsed.ok) throw new Error(parsed.error);
      this.total = parsed.value;
      this.reset();
    }

    static validateCapacity(raw) {
      return parsePositiveInteger(raw, 'Memory capacity', MAX_CAPACITY);
    }

    /** Restores the ORIGINAL memory state: one free block covering all memory. */
    reset() {
      this.blocks = [{ start: 0, size: this.total, pid: null }];
      this.processes = []; // in creation order
      this.nextFitPointer = 0; // address where the next Next Fit search begins
      this.successCount = 0;
      this.failureCount = 0;
    }

    /* ------------------------------------------------------------------
     * Processes
     * ------------------------------------------------------------------ */

    getProcess(pid) {
      const key = String(pid || '').trim().toUpperCase();
      return this.processes.find((p) => p.pid.toUpperCase() === key) || null;
    }

    /** Suggests the next unused process ID such as P1, P2, P3 ... */
    suggestPid() {
      let n = 1;
      while (this.getProcess('P' + n)) n++;
      return 'P' + n;
    }

    /** Validates the process form without changing anything. */
    validateProcess(pidRaw, sizeRaw) {
      const pid = String(pidRaw === undefined || pidRaw === null ? '' : pidRaw).trim();
      if (pid === '') return { ok: false, field: 'pid', error: 'Process ID is required.' };
      if (!PID_PATTERN.test(pid)) {
        return {
          ok: false,
          field: 'pid',
          error: 'Process ID may contain only letters, digits, "-" or "_" (max 12 characters).',
        };
      }
      if (this.getProcess(pid)) {
        return { ok: false, field: 'pid', error: `Process ID "${pid}" already exists. Each process needs a unique ID.` };
      }
      const size = parsePositiveInteger(sizeRaw, 'Process size');
      if (!size.ok) return { ok: false, field: 'size', error: size.error };
      if (size.value > this.total) {
        return {
          ok: false,
          field: 'size',
          error: `Process size (${size.value} KB) cannot be larger than total memory (${this.total} KB).`,
        };
      }
      return { ok: true, pid, size: size.value };
    }

    /** Creates a new process in the "waiting" state (not yet in memory). */
    createProcess(pidRaw, sizeRaw) {
      const v = this.validateProcess(pidRaw, sizeRaw);
      if (!v.ok) return v;
      const process = { pid: v.pid, size: v.size, state: 'waiting', start: null, attempts: 0 };
      this.processes.push(process);
      return { ok: true, process };
    }

    /** Deletes a process that is waiting (not allocated). */
    removeProcess(pid) {
      const p = this.getProcess(pid);
      if (!p) return { ok: false, error: `Process "${pid}" does not exist.` };
      if (p.state === 'allocated') {
        return { ok: false, error: `Process "${p.pid}" is in memory. Terminate it instead.` };
      }
      this.processes = this.processes.filter((x) => x !== p);
      return { ok: true, process: p };
    }

    /* ------------------------------------------------------------------
     * Searching for a free block (the four algorithms)
     * ------------------------------------------------------------------ */

    /** Index of the block that contains the given address. */
    blockIndexAt(address) {
      for (let i = 0; i < this.blocks.length; i++) {
        const b = this.blocks[i];
        if (address >= b.start && address < b.start + b.size) return i;
      }
      return 0;
    }

    /**
     * Runs an allocation algorithm WITHOUT changing memory.
     * Returns the chosen block index (or -1) and a step-by-step trace that
     * explains which blocks were examined and why.
     */
    findBlock(size, algorithm) {
      if (!ALGORITHMS[algorithm]) throw new Error('Unknown algorithm: ' + algorithm);
      const blocks = this.blocks;
      const steps = [];
      const describe = (i) => ({
        index: i,
        start: blocks[i].start,
        end: blocks[i].start + blocks[i].size,
        size: blocks[i].size,
        pid: blocks[i].pid,
      });

      // ---------- FIRST FIT & NEXT FIT: stop at the first block that fits ----------
      if (algorithm === 'first' || algorithm === 'next') {
        let startIndex = 0;
        let pointer = 0;
        if (algorithm === 'next') {
          pointer = this.nextFitPointer >= this.total ? 0 : this.nextFitPointer;
          startIndex = this.blockIndexAt(pointer);
        }
        for (let k = 0; k < blocks.length; k++) {
          const i = (startIndex + k) % blocks.length;
          const b = blocks[i];
          const step = describe(i);
          step.wrapped = algorithm === 'next' && k > 0 && i === 0 && startIndex !== 0;
          if (b.pid !== null) {
            step.verdict = 'occupied';
            step.note = `Occupied by ${b.pid} — skipped.`;
          } else if (b.size < size) {
            step.verdict = 'too-small';
            step.note = `Free, but ${b.size} KB < ${size} KB required — too small.`;
          } else {
            step.verdict = 'selected';
            step.note =
              `Free and ${b.size} KB ≥ ${size} KB — this is the first block that fits` +
              (algorithm === 'next' ? ' (searching from the Next Fit pointer).' : '.') +
              ` Leftover: ${b.size - size} KB.`;
            steps.push(step);
            return { index: i, steps, startIndex, pointer };
          }
          steps.push(step);
        }
        return { index: -1, steps, startIndex, pointer };
      }

      // ---------- BEST FIT & WORST FIT: examine every block ----------
      let chosen = -1;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        const step = describe(i);
        if (b.pid !== null) {
          step.verdict = 'occupied';
          step.note = `Occupied by ${b.pid} — skipped.`;
        } else if (b.size < size) {
          step.verdict = 'too-small';
          step.note = `Free, but ${b.size} KB < ${size} KB required — too small.`;
        } else {
          step.verdict = 'candidate';
          const leftover = b.size - size;
          if (chosen === -1) {
            step.note = `Free and fits (leftover ${leftover} KB) — first candidate, becomes current choice.`;
            chosen = i;
          } else {
            const cur = blocks[chosen].size;
            const better = algorithm === 'best' ? b.size < cur : b.size > cur;
            if (better) {
              step.note =
                `Free and fits (leftover ${leftover} KB) — ` +
                (algorithm === 'best' ? `smaller than current choice (${cur} KB)` : `larger than current choice (${cur} KB)`) +
                ', becomes new choice.';
              chosen = i;
            } else {
              step.note =
                `Free and fits (leftover ${leftover} KB) — but ` +
                (algorithm === 'best'
                  ? `not smaller than current choice (${cur} KB)`
                  : `not larger than current choice (${cur} KB)`) +
                ', ignored.';
            }
          }
        }
        steps.push(step);
      }
      if (chosen !== -1) {
        const s = steps[chosen];
        s.verdict = 'selected';
        s.note +=
          algorithm === 'best'
            ? ` ✔ FINAL: smallest block that fits (${s.size} KB).`
            : ` ✔ FINAL: largest free block (${s.size} KB).`;
      }
      return { index: chosen, steps, startIndex: 0, pointer: 0 };
    }

    /* ------------------------------------------------------------------
     * Allocation
     * ------------------------------------------------------------------ */

    allocate(pid, algorithm) {
      const p = this.getProcess(pid);
      if (!ALGORITHMS[algorithm]) return { ok: false, error: 'Please select a valid allocation algorithm.' };
      if (!p) return { ok: false, error: `Process "${pid}" does not exist. Create it first.` };
      if (p.state === 'allocated') {
        return { ok: false, error: `Process ${p.pid} is already allocated at ${p.start} KB. A process can be allocated only once.` };
      }

      const statsBefore = this.getStats();
      const search = this.findBlock(p.size, algorithm);
      p.attempts++;
      const base = {
        pid: p.pid,
        size: p.size,
        algorithm,
        algorithmName: ALGORITHMS[algorithm].name,
        steps: search.steps,
        searchStart: algorithm === 'next' ? search.pointer : 0,
        totalFree: statsBefore.free,
        largestFree: statsBefore.largestFree,
      };

      if (search.index === -1) {
        this.failureCount++;
        const fragmentation = statsBefore.free >= p.size;
        let reason;
        if (statsBefore.free === 0) {
          reason = `Memory is completely full (0 KB free).`;
        } else if (fragmentation) {
          reason =
            `EXTERNAL FRAGMENTATION: ${statsBefore.free} KB is free in total, which is enough for ` +
            `${p.size} KB, but it is split into ${statsBefore.freeBlockCount} non-contiguous blocks. ` +
            `The largest contiguous free block is only ${statsBefore.largestFree} KB.`;
        } else {
          reason = `Not enough free memory: ${p.pid} needs ${p.size} KB but only ${statsBefore.free} KB is free in total.`;
        }
        return Object.assign(base, { ok: false, allocated: false, fragmentation, reason });
      }

      // Split the chosen free block: [process part][leftover free part]
      const i = search.index;
      const hole = this.blocks[i];
      const allocatedBlock = { start: hole.start, size: p.size, pid: p.pid };
      const leftoverSize = hole.size - p.size;
      const replacement = [allocatedBlock];
      let leftover = null;
      if (leftoverSize > 0) {
        leftover = { start: hole.start + p.size, size: leftoverSize, pid: null };
        replacement.push(leftover);
      }
      this.blocks.splice(i, 1, ...replacement);

      p.state = 'allocated';
      p.start = allocatedBlock.start;
      this.successCount++;

      if (algorithm === 'next') {
        const end = allocatedBlock.start + allocatedBlock.size;
        this.nextFitPointer = end >= this.total ? 0 : end;
      }

      return Object.assign(base, {
        ok: true,
        allocated: true,
        blockIndex: i,
        hole: { start: hole.start, size: hole.size },
        block: { start: allocatedBlock.start, end: allocatedBlock.start + allocatedBlock.size, size: allocatedBlock.size },
        leftover: leftover ? { start: leftover.start, end: leftover.start + leftover.size, size: leftover.size } : null,
      });
    }

    /* ------------------------------------------------------------------
     * Deallocation + merging of adjacent free blocks (coalescing)
     * ------------------------------------------------------------------ */

    deallocate(pid) {
      const p = this.getProcess(pid);
      if (!p) return { ok: false, error: `Process "${pid}" does not exist, so it cannot be deallocated.` };
      if (p.state !== 'allocated') {
        return { ok: false, error: `Process ${p.pid} is not in memory, so there is nothing to deallocate.` };
      }
      let i = this.blocks.findIndex((b) => b.pid === p.pid);
      if (i === -1) return { ok: false, error: `Internal error: block of ${p.pid} not found.` };

      const freed = { start: this.blocks[i].start, size: this.blocks[i].size };
      this.blocks[i].pid = null;

      let mergedPrev = null;
      let mergedNext = null;

      // 1. Check the PREVIOUS block
      if (i > 0 && this.blocks[i - 1].pid === null) {
        const prev = this.blocks[i - 1];
        mergedPrev = { start: prev.start, size: prev.size };
        prev.size += this.blocks[i].size;
        this.blocks.splice(i, 1);
        i = i - 1;
      }
      // 2. Check the NEXT block
      if (i < this.blocks.length - 1 && this.blocks[i + 1].pid === null) {
        const next = this.blocks[i + 1];
        mergedNext = { start: next.start, size: next.size };
        this.blocks[i].size += next.size;
        this.blocks.splice(i + 1, 1);
      }

      // Process leaves the system (its ID becomes available again)
      this.processes = this.processes.filter((x) => x !== p);

      const result = this.blocks[i];
      return {
        ok: true,
        pid: p.pid,
        size: p.size,
        freed: { start: freed.start, end: freed.start + freed.size, size: freed.size },
        mergedPrev: mergedPrev ? { start: mergedPrev.start, end: mergedPrev.start + mergedPrev.size, size: mergedPrev.size } : null,
        mergedNext: mergedNext ? { start: mergedNext.start, end: mergedNext.start + mergedNext.size, size: mergedNext.size } : null,
        result: { start: result.start, end: result.start + result.size, size: result.size },
      };
    }

    /* ------------------------------------------------------------------
     * Statistics
     * ------------------------------------------------------------------ */

    getStats() {
      let allocated = 0;
      let free = 0;
      const freeBlocks = [];
      for (const b of this.blocks) {
        if (b.pid === null) {
          free += b.size;
          freeBlocks.push({ start: b.start, end: b.start + b.size, size: b.size });
        } else {
          allocated += b.size;
        }
      }
      const largestFree = freeBlocks.reduce((m, b) => Math.max(m, b.size), 0);
      const smallestFree = freeBlocks.length ? freeBlocks.reduce((m, b) => Math.min(m, b.size), Infinity) : 0;
      // Memory Utilization (%) = (Allocated Memory / Total Memory) × 100
      const utilization = (allocated / this.total) * 100;
      // External fragmentation index: share of free memory NOT in the largest hole
      const fragmentation = free > 0 ? (1 - largestFree / free) * 100 : 0;
      return {
        total: this.total,
        allocated,
        free,
        utilization,
        freeBlockCount: freeBlocks.length,
        freeBlocks,
        largestFree,
        smallestFree,
        fragmentation,
        activeProcesses: this.processes.filter((p) => p.state === 'allocated').length,
        waitingProcesses: this.processes.filter((p) => p.state === 'waiting').length,
        successCount: this.successCount,
        failureCount: this.failureCount,
        nextFitPointer: this.nextFitPointer,
      };
    }

    /**
     * Checks every correctness rule. Returns a list of problems
     * (an empty list means memory is consistent).
     */
    checkIntegrity() {
      const errors = [];
      let expectedStart = 0;
      let sum = 0;
      const seen = new Set();
      this.blocks.forEach((b, i) => {
        if (!Number.isInteger(b.size) || b.size <= 0) errors.push(`Block ${i} has invalid size ${b.size}.`);
        if (b.start !== expectedStart) errors.push(`Block ${i} starts at ${b.start} but should start at ${expectedStart} (gap/overlap).`);
        expectedStart = b.start + b.size;
        sum += b.size;
        if (b.pid !== null) {
          const key = b.pid.toUpperCase();
          if (seen.has(key)) errors.push(`Process ${b.pid} owns more than one block.`);
          seen.add(key);
          const p = this.getProcess(b.pid);
          if (!p) errors.push(`Block ${i} belongs to unknown process ${b.pid}.`);
          else {
            if (p.state !== 'allocated') errors.push(`${b.pid} owns a block but is not marked allocated.`);
            if (p.size !== b.size) errors.push(`${b.pid} requested ${p.size} KB but block is ${b.size} KB.`);
            if (p.start !== b.start) errors.push(`${b.pid} start mismatch.`);
          }
        }
        if (i > 0 && b.pid === null && this.blocks[i - 1].pid === null) {
          errors.push(`Blocks ${i - 1} and ${i} are adjacent free blocks that were not merged.`);
        }
      });
      if (sum !== this.total) errors.push(`Block sizes add up to ${sum} KB instead of ${this.total} KB.`);
      const s = this.getStats();
      if (s.allocated + s.free !== this.total) errors.push('Allocated + free does not equal total memory.');
      this.processes.forEach((p) => {
        if (p.state === 'allocated' && !this.blocks.some((b) => b.pid === p.pid)) {
          errors.push(`${p.pid} is marked allocated but has no block.`);
        }
      });
      if (this.nextFitPointer < 0 || this.nextFitPointer >= this.total) errors.push('Next Fit pointer is outside memory.');
      return errors;
    }

    /** Deep copy (used for the algorithm comparison "what-if" runs). */
    clone() {
      const c = Object.create(MemoryManager.prototype);
      c.total = this.total;
      c.blocks = this.blocks.map((b) => Object.assign({}, b));
      c.processes = this.processes.map((p) => Object.assign({}, p));
      c.nextFitPointer = this.nextFitPointer;
      c.successCount = this.successCount;
      c.failureCount = this.failureCount;
      return c;
    }
  }

  const api = { MemoryManager, ALGORITHMS, MAX_CAPACITY, parsePositiveInteger };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.MemoryEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
