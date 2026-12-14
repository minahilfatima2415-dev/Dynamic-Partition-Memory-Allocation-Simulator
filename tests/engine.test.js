/* =====================================================================
 * Automated tests for the memory engine.
 * Run in a terminal:   node tests/engine.test.js
 * Or open tests/test-runner.html in Google Chrome.
 * ===================================================================== */
(function (global) {
  'use strict';
  const engine = typeof module !== 'undefined' && module.exports ? require('../engine.js') : global.MemoryEngine;
  const { MemoryManager } = engine;

  const results = [];
  let currentGroup = '';

  function group(name) { currentGroup = name; }
  function test(name, fn) {
    try {
      fn();
      results.push({ group: currentGroup, name, ok: true });
    } catch (e) {
      results.push({ group: currentGroup, name, ok: false, error: e.message });
    }
  }
  function eq(actual, expected, msg) {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) throw new Error(`${msg || 'Values differ'} — expected ${b}, got ${a}`);
  }
  function ok(cond, msg) { if (!cond) throw new Error(msg || 'Assertion failed'); }
  function intact(m) {
    const errs = m.checkIntegrity();
    if (errs.length) throw new Error('Integrity: ' + errs.join(' | '));
  }
  /** Compact text form of memory: e.g. "P1:100 _:50 P2:200" */
  function layout(m) { return m.blocks.map((b) => (b.pid || '_') + ':' + b.size).join(' '); }

  /** Builds holes of the given sizes separated by 50 KB "OS" blocks (classic textbook layout). */
  function textbookMemory() {
    // Holes: 100, 500, 200, 300, 600 separated by allocated 50 KB blocks
    const m = new MemoryManager(1900);
    const parts = [['H1', 100], ['S1', 50], ['H2', 500], ['S2', 50], ['H3', 200], ['S3', 50], ['H4', 300], ['S4', 50], ['H5', 600]];
    parts.forEach(([id, sz]) => { m.createProcess(id, sz); m.allocate(id, 'first'); });
    ['H1', 'H2', 'H3', 'H4', 'H5'].forEach((id) => m.deallocate(id));
    intact(m);
    eq(layout(m), '_:100 S1:50 _:500 S2:50 _:200 S3:50 _:300 S4:50 _:600', 'textbook layout');
    return m;
  }

  /* ------------------------------------------------------------------ */
  group('1. Memory initialization & validation');
  test('initializes one free block covering all memory', () => {
    const m = new MemoryManager(1024);
    eq(layout(m), '_:1024');
    eq(m.getStats().free, 1024);
    intact(m);
  });
  test('accepts numeric strings with spaces', () => { eq(new MemoryManager(' 512 ').total, 512); });
  ['', '0', '-100', 'abc', '12.5', '1e3', '2000000'].forEach((bad) => {
    test(`rejects invalid capacity "${bad}"`, () => {
      eq(MemoryManager.validateCapacity(bad).ok, false);
      let threw = false;
      try { new MemoryManager(bad); } catch (e) { threw = true; }
      ok(threw, 'constructor should throw');
    });
  });

  /* ------------------------------------------------------------------ */
  group('2. Process creation, duplicate IDs, invalid input');
  test('creates a waiting process', () => {
    const m = new MemoryManager(1000);
    const r = m.createProcess('P1', '200');
    ok(r.ok); eq(r.process.state, 'waiting'); eq(r.process.size, 200);
  });
  test('rejects duplicate process ID (case-insensitive)', () => {
    const m = new MemoryManager(1000);
    m.createProcess('P1', 100);
    eq(m.createProcess('P1', 50).ok, false);
    eq(m.createProcess('p1', 50).ok, false);
    eq(m.processes.length, 1);
  });
  [['', 10], ['P 1', 10], ['P@1', 10], ['ABCDEFGHIJKLM', 10], ['P1', ''], ['P1', 0], ['P1', -5], ['P1', 'x'], ['P1', 2.5], ['P1', 1001]].forEach(([pid, size]) => {
    test(`rejects invalid process ("${pid}", ${size})`, () => {
      const m = new MemoryManager(1000);
      eq(m.createProcess(pid, size).ok, false);
      eq(m.processes.length, 0);
    });
  });
  test('process size equal to total memory is allowed', () => {
    const m = new MemoryManager(1000);
    ok(m.createProcess('BIG', 1000).ok);
    ok(m.allocate('BIG', 'first').ok);
    eq(m.getStats().utilization, 100);
    intact(m);
  });
  test('suggests next free PID', () => {
    const m = new MemoryManager(1000);
    m.createProcess('P1', 10); m.createProcess('P2', 10);
    eq(m.suggestPid(), 'P3');
  });

  /* ------------------------------------------------------------------ */
  group('3. First Fit');
  test('textbook: 212→500, 417→600, 112→288 leftover, 426 fails', () => {
    const m = textbookMemory();
    [['A', 212], ['B', 417], ['C', 112], ['D', 426]].forEach(([id, s]) => m.createProcess(id, s));
    eq(m.allocate('A', 'first').hole.size, 500);
    eq(m.allocate('B', 'first').hole.size, 600);
    eq(m.allocate('C', 'first').hole.size, 288);
    const d = m.allocate('D', 'first');
    eq(d.ok, false); eq(d.fragmentation, true, 'should be fragmentation (total free is enough)');
    intact(m);
  });
  test('chooses lowest address even when a better block exists later', () => {
    const m = textbookMemory();
    m.createProcess('X', 90);
    eq(m.allocate('X', 'first').block.start, 0);
    intact(m);
  });
  test('trace stops at first fitting block', () => {
    const m = textbookMemory();
    m.createProcess('X', 150);
    const r = m.allocate('X', 'first');
    eq(r.steps.map((s) => s.verdict), ['too-small', 'occupied', 'selected']);
  });

  /* ------------------------------------------------------------------ */
  group('4. Best Fit');
  test('textbook: 212→300, 417→500, 112→200, 426→600 (all succeed)', () => {
    const m = textbookMemory();
    [['A', 212], ['B', 417], ['C', 112], ['D', 426]].forEach(([id, s]) => m.createProcess(id, s));
    eq(m.allocate('A', 'best').hole.size, 300);
    eq(m.allocate('B', 'best').hole.size, 500);
    eq(m.allocate('C', 'best').hole.size, 200);
    eq(m.allocate('D', 'best').hole.size, 600);
    intact(m);
  });
  test('exact fit leaves no leftover block', () => {
    const m = textbookMemory();
    m.createProcess('E', 200);
    const r = m.allocate('E', 'best');
    eq(r.hole.size, 200); eq(r.leftover, null);
    intact(m);
  });
  test('examines every block', () => {
    const m = textbookMemory();
    m.createProcess('E', 250);
    eq(m.allocate('E', 'best').steps.length, 9);
  });
  test('tie goes to lowest address', () => {
    const m = new MemoryManager(500);
    ['A', 'B', 'C', 'D'].forEach((id, i) => { m.createProcess(id, [100, 50, 100, 250][i]); m.allocate(id, 'first'); });
    m.deallocate('A'); m.deallocate('C');
    m.createProcess('X', 80);
    eq(m.allocate('X', 'best').block.start, 0);
  });

  /* ------------------------------------------------------------------ */
  group('5. Worst Fit');
  test('textbook: 212→600, 417→500, 112→388, 426 fails', () => {
    const m = textbookMemory();
    [['A', 212], ['B', 417], ['C', 112], ['D', 426]].forEach(([id, s]) => m.createProcess(id, s));
    eq(m.allocate('A', 'worst').hole.size, 600);
    eq(m.allocate('B', 'worst').hole.size, 500);
    eq(m.allocate('C', 'worst').hole.size, 388);
    eq(m.allocate('D', 'worst').ok, false);
    intact(m);
  });

  /* ------------------------------------------------------------------ */
  group('6. Next Fit (pointer + wrap-around)');
  test('continues from previous allocation, not from address 0', () => {
    const m = new MemoryManager(1000);
    ['A', 'B'].forEach((id) => { m.createProcess(id, 100); m.allocate(id, 'next'); });
    eq(m.nextFitPointer, 200);
    m.deallocate('A'); // hole at 0..100
    m.createProcess('C', 50);
    const r = m.allocate('C', 'next');
    eq(r.block.start, 200, 'Next Fit must not go back to the hole at 0');
    eq(m.nextFitPointer, 250);
    // First Fit, by contrast, would take address 0
    m.createProcess('D', 50);
    eq(m.allocate('D', 'first').block.start, 0);
    eq(m.nextFitPointer, 250, 'First Fit must not move the Next Fit pointer');
    intact(m);
  });
  test('wraps around to the beginning when the end is too small', () => {
    const m = new MemoryManager(1000);
    [['A', 300], ['B', 200], ['C', 300]].forEach(([id, s]) => { m.createProcess(id, s); m.allocate(id, 'next'); });
    eq(m.nextFitPointer, 800);
    m.deallocate('A'); // free 0..300, free 800..1000 (200 KB)
    m.createProcess('P1', 250);
    const r = m.allocate('P1', 'next');
    ok(r.ok); eq(r.block.start, 0);
    eq(r.steps[0].start, 800, 'search starts at pointer block');
    ok(r.steps.some((s) => s.wrapped), 'trace marks wrap-around');
    eq(m.nextFitPointer, 250);
    intact(m);
  });
  test('pointer resets to 0 when allocation ends exactly at end of memory', () => {
    const m = new MemoryManager(300);
    m.createProcess('A', 300); m.allocate('A', 'next');
    eq(m.nextFitPointer, 0);
    intact(m);
  });
  test('searches every block once and fails if nothing fits', () => {
    const m = new MemoryManager(1000);
    [['A', 300], ['B', 200], ['C', 300]].forEach(([id, s]) => { m.createProcess(id, s); m.allocate(id, 'next'); });
    m.deallocate('A');
    m.createProcess('Z', 400);
    const r = m.allocate('Z', 'next');
    eq(r.ok, false); eq(r.steps.length, m.blocks.length);
    eq(r.fragmentation, true);
    eq(m.nextFitPointer, 800, 'failed allocation does not move pointer');
  });
  test('pointer inside a freed+merged block still works', () => {
    const m = new MemoryManager(600);
    [['A', 200], ['B', 200]].forEach(([id, s]) => { m.createProcess(id, s); m.allocate(id, 'next'); });
    m.deallocate('B'); // free 200..600, pointer 400 inside it
    m.createProcess('C', 300);
    eq(m.allocate('C', 'next').block.start, 200);
    intact(m);
  });

  /* ------------------------------------------------------------------ */
  group('7. Allocation results, multiple allocations, failure');
  test('multiple allocations are contiguous with exact sizes', () => {
    const m = new MemoryManager(1000);
    [['P1', 120], ['P2', 330], ['P3', 50]].forEach(([id, s]) => { m.createProcess(id, s); ok(m.allocate(id, 'first').ok); });
    eq(layout(m), 'P1:120 P2:330 P3:50 _:500');
    intact(m);
  });
  test('cannot allocate same process twice', () => {
    const m = new MemoryManager(1000);
    m.createProcess('P1', 100); m.allocate('P1', 'first');
    eq(m.allocate('P1', 'best').ok, false);
    eq(m.getStats().allocated, 100);
  });
  test('cannot allocate a nonexistent process or with bad algorithm', () => {
    const m = new MemoryManager(1000);
    eq(m.allocate('NOPE', 'first').ok, false);
    m.createProcess('P1', 10);
    eq(m.allocate('P1', 'random').ok, false);
  });
  test('insufficient total memory is not reported as fragmentation', () => {
    const m = new MemoryManager(500);
    m.createProcess('A', 400); m.allocate('A', 'first');
    m.createProcess('B', 200);
    const r = m.allocate('B', 'first');
    eq(r.ok, false); eq(r.fragmentation, false);
    eq(m.processes.find((p) => p.pid === 'B').state, 'waiting', 'failed process stays waiting');
    eq(m.getStats().failureCount, 1);
    intact(m);
  });

  /* ------------------------------------------------------------------ */
  group('8. Deallocation, merging, reuse of released memory');
  function four() {
    const m = new MemoryManager(800);
    ['P1', 'P2', 'P3', 'P4'].forEach((id) => { m.createProcess(id, 200); m.allocate(id, 'first'); });
    return m;
  }
  test('no merge when neighbours are allocated', () => {
    const m = four();
    const r = m.deallocate('P2');
    eq(r.mergedPrev, null); eq(r.mergedNext, null);
    eq(layout(m), 'P1:200 _:200 P3:200 P4:200');
    intact(m);
  });
  test('merge with previous free block', () => {
    const m = four();
    m.deallocate('P1');
    const r = m.deallocate('P2');
    ok(r.mergedPrev); eq(r.result, { start: 0, end: 400, size: 400 });
    eq(layout(m), '_:400 P3:200 P4:200');
    intact(m);
  });
  test('merge with next free block', () => {
    const m = four();
    m.deallocate('P4');
    const r = m.deallocate('P3');
    ok(r.mergedNext); eq(r.result, { start: 400, end: 800, size: 400 });
    intact(m);
  });
  test('merge on both sides into one large block', () => {
    const m = four();
    m.deallocate('P1'); m.deallocate('P3');
    const r = m.deallocate('P2');
    ok(r.mergedPrev && r.mergedNext);
    eq(r.result, { start: 0, end: 600, size: 600 });
    eq(layout(m), '_:600 P4:200');
    intact(m);
  });
  test('released memory is reused', () => {
    const m = four();
    m.deallocate('P2');
    m.createProcess('P5', 150);
    const r = m.allocate('P5', 'first');
    eq(r.block.start, 200);
    eq(layout(m), 'P1:200 P5:150 _:50 P3:200 P4:200');
    intact(m);
  });
  test('merged block can hold a process that previously failed', () => {
    const m = four();
    m.deallocate('P1'); m.deallocate('P3');
    m.createProcess('BIG', 500);
    eq(m.allocate('BIG', 'best').ok, false);
    m.deallocate('P2');
    ok(m.allocate('BIG', 'best').ok);
    intact(m);
  });
  test('cannot deallocate nonexistent or waiting process', () => {
    const m = four();
    eq(m.deallocate('XYZ').ok, false);
    m.createProcess('W', 10);
    eq(m.deallocate('W').ok, false);
    m.deallocate('P1');
    eq(m.deallocate('P1').ok, false, 'double free rejected');
    intact(m);
  });
  test('terminated process ID can be reused', () => {
    const m = four();
    m.deallocate('P1');
    ok(m.createProcess('P1', 100).ok);
  });

  /* ------------------------------------------------------------------ */
  group('9. External fragmentation');
  test('fails although total free memory is sufficient', () => {
    const m = new MemoryManager(1000);
    ['A', 'B', 'C', 'D', 'E'].forEach((id) => { m.createProcess(id, 200); m.allocate(id, 'first'); });
    m.deallocate('B'); m.deallocate('D');
    const s = m.getStats();
    eq(s.free, 400); eq(s.largestFree, 200); eq(s.freeBlockCount, 2);
    eq(s.fragmentation, 50);
    m.createProcess('F', 300);
    ['first', 'best', 'worst', 'next'].forEach((alg) => {
      const r = m.allocate('F', alg);
      eq(r.ok, false, alg); eq(r.fragmentation, true, alg);
      ok(/EXTERNAL FRAGMENTATION/.test(r.reason));
    });
    intact(m);
  });

  /* ------------------------------------------------------------------ */
  group('10. Statistics & utilization');
  test('utilization = allocated / total × 100', () => {
    const m = new MemoryManager(1000);
    m.createProcess('A', 250); m.allocate('A', 'first');
    m.createProcess('B', 125); m.allocate('B', 'first');
    const s = m.getStats();
    eq(s.allocated, 375); eq(s.free, 625); eq(s.utilization, 37.5);
    eq(s.activeProcesses, 2); eq(s.freeBlockCount, 1);
  });
  test('allocated + free always equals total (random stress test)', () => {
    let seed = 42;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const algs = ['first', 'best', 'worst', 'next'];
    for (let round = 0; round < 20; round++) {
      const m = new MemoryManager(500 + rnd(3000));
      let id = 0;
      for (let step = 0; step < 300; step++) {
        const allocatedIds = m.processes.filter((p) => p.state === 'allocated').map((p) => p.pid);
        if (allocatedIds.length && rnd(3) === 0) {
          ok(m.deallocate(allocatedIds[rnd(allocatedIds.length)]).ok);
        } else {
          const pid = 'R' + id++;
          m.createProcess(pid, 1 + rnd(Math.floor(m.total / 4)));
          const before = m.getStats().allocated;
          const r = m.allocate(pid, algs[rnd(4)]);
          if (r.ok) eq(m.getStats().allocated, before + r.size, 'exact size allocated');
          else m.removeProcess(pid);
        }
        intact(m);
        const s = m.getStats();
        eq(s.allocated + s.free, m.total);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  group('11. Reset');
  test('reset restores original memory state', () => {
    const m = four();
    m.deallocate('P2');
    m.createProcess('X', 10);
    m.nextFitPointer = 400;
    m.reset();
    eq(layout(m), '_:800'); eq(m.processes.length, 0); eq(m.nextFitPointer, 0);
    eq(m.getStats().successCount, 0);
    intact(m);
  });
  test('clone is independent', () => {
    const m = four();
    const c = m.clone();
    c.deallocate('P1');
    eq(layout(m), 'P1:200 P2:200 P3:200 P4:200');
    ok(c instanceof MemoryManager);
  });

  /* ------------------------------------------------------------------ */
  const passed = results.filter((r) => r.ok).length;
  const summary = { passed, failed: results.length - passed, total: results.length, results };

  if (typeof module !== 'undefined' && module.exports) {
    let last = '';
    results.forEach((r) => {
      if (r.group !== last) { console.log('\n' + r.group); last = r.group; }
      console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '\n        → ' + r.error}`);
    });
    console.log(`\n${passed}/${results.length} tests passed.`);
    if (passed !== results.length) process.exitCode = 1;
  } else {
    global.TEST_SUMMARY = summary;
  }
})(typeof window !== 'undefined' ? window : globalThis);
