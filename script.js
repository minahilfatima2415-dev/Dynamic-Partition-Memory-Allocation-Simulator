/* =====================================================================
 * Dynamic Partition Memory Allocation Simulator — User Interface
 * ---------------------------------------------------------------------
 * This file connects the web page to the memory engine (engine.js).
 * Every number and block shown on screen is read from the engine, so the
 * visualization always represents the REAL memory state.
 * ===================================================================== */
(function () {
  'use strict';

  const { MemoryManager, ALGORITHMS, parsePositiveInteger } = window.MemoryEngine;

  /* ------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const kb = (n) => `${Number(n).toLocaleString()} KB`;
  const range = (start, end) => `${start.toLocaleString()} – ${end.toLocaleString()} KB`;
  const pct = (n) => `${(Math.round(n * 100) / 100).toFixed(n % 1 === 0 ? 0 : 2)}%`;
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name) => `<svg class="icon"><use href="#i-${name}"/></svg>`;
  const timeNow = () => {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((x) => String(x).padStart(2, '0')).join(':');
  };

  const ALGO_ICON = { first: 'first', best: 'best', worst: 'worst', next: 'next' };
  const ALGO_COLOR = { first: '#3b82f6', best: '#10b981', worst: '#ec4899', next: '#f59e0b' };
  const PALETTE = ['#3b82f6', '#8b5cf6', '#06b6d4', '#6366f1', '#ec4899', '#f59e0b', '#14b8a6', '#f97316', '#0ea5e9', '#d946ef', '#84cc16', '#e11d48'];

  /* ------------------------------------------------------------------
   * Application state (the memory itself lives in state.mm)
   * ------------------------------------------------------------------ */
  const state = {
    mm: null, // MemoryManager instance (null = not initialized)
    algorithm: 'first',
    colors: {}, // process id (upper case) -> colour
    colorCounter: 0,
    log: [],
    logId: 0,
    highlight: null, // { kind: 'alloc'|'merge', start, leftoverStart }
    lastAlloc: null, // last allocation result (for status card)
    lastFragFailure: null, // last failure caused by external fragmentation
  };

  function colorFor(pid) {
    const key = String(pid).toUpperCase();
    if (!state.colors[key]) {
      state.colors[key] = PALETTE[state.colorCounter % PALETTE.length];
      state.colorCounter++;
    }
    return state.colors[key];
  }

  /* ------------------------------------------------------------------
   * DOM references
   * ------------------------------------------------------------------ */
  const el = {
    body: document.body,
    sidebar: $('#sidebar'),
    sidebarToggle: $('#sidebarToggle'),
    sidebarBackdrop: $('#sidebarBackdrop'),
    navLinks: $$('.nav-link'),
    navLogCount: $('#navLogCount'),
    memStatusPill: $('#memStatusPill'),
    topAlgoChip: $('#topAlgoChip'),
    helpBtn: $('#helpBtn'),
    resetBtnTop: $('#resetBtnTop'),
    welcomeBanner: $('#welcomeBanner'),
    welcomeDismiss: $('#welcomeDismiss'),
    emptyInitBtn: $('#emptyInitBtn'),
    emptyScenarioBtn: $('#emptyScenarioBtn'),
    // stats
    statTotal: $('#statTotal'),
    statAllocated: $('#statAllocated'),
    statFree: $('#statFree'),
    statUtil: $('#statUtil'),
    statUtilFormula: $('#statUtilFormula'),
    utilRing: $('#utilRing'),
    statFreeBlocks: $('#statFreeBlocks'),
    statFreeSizes: $('#statFreeSizes'),
    statActive: $('#statActive'),
    statWaiting: $('#statWaiting'),
    statStatus: $('#statStatus'),
    statStatusSub: $('#statStatusSub'),
    statStatusIcon: $('#statStatusIcon'),
    statFrag: $('#statFrag'),
    statFragBar: $('#statFragBar'),
    dashMemBar: $('#dashMemBar'),
    // setup
    initForm: $('#initForm'),
    capacityInput: $('#capacityInput'),
    capacityError: $('#capacityError'),
    resetBtn: $('#resetBtn'),
    capacityDisplay: $('#capacityDisplay'),
    addressRange: $('#addressRange'),
    scenarioList: $('#scenarioList'),
    scenarioCard: $('#scenarioCard'),
    // processes
    processForm: $('#processForm'),
    pidInput: $('#pidInput'),
    sizeInput: $('#sizeInput'),
    pidError: $('#pidError'),
    sizeError: $('#sizeError'),
    addProcessBtn: $('#addProcessBtn'),
    processNote: $('#processNote'),
    processCount: $('#processCount'),
    processTableBody: $('#processTableBody'),
    processEmpty: $('#processEmpty'),
    // allocation
    algoGrid: $('#algoGrid'),
    algoCards: $$('.algo-card'),
    nextFitTag: $('#nextFitTag'),
    allocForm: $('#allocForm'),
    allocProcessSelect: $('#allocProcessSelect'),
    allocAlgoLabel: $('#allocAlgoLabel'),
    allocateBtn: $('#allocateBtn'),
    deallocForm: $('#deallocForm'),
    deallocSelect: $('#deallocSelect'),
    terminateBtn: $('#terminateBtn'),
    resultPanel: $('#resultPanel'),
    // memory map
    memBar: $('#memBar'),
    memScale: $('#memScale'),
    blockTableBody: $('#blockTableBody'),
    activeTableBody: $('#activeTableBody'),
    activeEmpty: $('#activeEmpty'),
    activeCount: $('#activeCount'),
    freeBlocksList: $('#freeBlocksList'),
    freeCount: $('#freeCount'),
    blockTooltip: $('#blockTooltip'),
    // fragmentation
    fragGauge: $('#fragGauge'),
    fragPercent: $('#fragPercent'),
    fragLevel: $('#fragLevel'),
    fragFacts: $('#fragFacts'),
    fragExplain: $('#fragExplain'),
    fragDemoBtn: $('#fragDemoBtn'),
    // compare
    whatIfForm: $('#whatIfForm'),
    whatIfSize: $('#whatIfSize'),
    whatIfError: $('#whatIfError'),
    whatIfResults: $('#whatIfResults'),
    runCompareBtn: $('#runCompareBtn'),
    compareResults: $('#compareResults'),
    // log
    logList: $('#logList'),
    logEmpty: $('#logEmpty'),
    logFilter: $('#logFilter'),
    clearLogBtn: $('#clearLogBtn'),
    // overlays
    toastContainer: $('#toastContainer'),
    modalOverlay: $('#modalOverlay'),
    modalIcon: $('#modalIcon'),
    modalTitle: $('#modalTitle'),
    modalMessage: $('#modalMessage'),
    modalConfirm: $('#modalConfirm'),
    modalCancel: $('#modalCancel'),
  };

  // Container for scenario hints (placed above the algorithm cards)
  const hintHost = document.createElement('div');
  el.algoGrid.parentNode.insertBefore(hintHost, el.algoGrid);

  /* ------------------------------------------------------------------
   * Notifications, confirmation dialog, activity log
   * ------------------------------------------------------------------ */
  function toast(type, title, message) {
    const icons = { success: 'check', error: 'alert', warning: 'alert', info: 'info' };
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `<div class="t-icon">${icon(icons[type])}</div><div><strong>${esc(title)}</strong>${
      message ? `<p>${message}</p>` : ''
    }</div>`;
    el.toastContainer.appendChild(t);
    while (el.toastContainer.children.length > 4) el.toastContainer.firstChild.remove();
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 300);
    }, 4500);
  }

  let modalResolver = null;
  function confirmDialog({ title, message, confirmText = 'Confirm', danger = true }) {
    el.modalTitle.textContent = title;
    el.modalMessage.innerHTML = message;
    el.modalConfirm.textContent = confirmText;
    el.modalConfirm.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    el.modalIcon.className = danger ? 'modal-icon' : 'modal-icon info';
    el.modalOverlay.classList.add('open');
    el.modalOverlay.setAttribute('aria-hidden', 'false');
    setTimeout(() => el.modalConfirm.focus(), 50);
    return new Promise((resolve) => {
      modalResolver = resolve;
    });
  }
  function closeModal(result) {
    el.modalOverlay.classList.remove('open');
    el.modalOverlay.setAttribute('aria-hidden', 'true');
    if (modalResolver) {
      const r = modalResolver;
      modalResolver = null;
      r(result);
    }
  }

  const LOG_META = {
    init: { label: 'Initialized', icon: 'chip' },
    create: { label: 'Process created', icon: 'plus' },
    algo: { label: 'Algorithm selected', icon: 'compare' },
    success: { label: 'Allocated', icon: 'check' },
    fail: { label: 'Allocation failed', icon: 'alert' },
    terminate: { label: 'Terminated', icon: 'stop' },
    merge: { label: 'Blocks merged', icon: 'merge' },
    reset: { label: 'Reset', icon: 'reset' },
    info: { label: 'Info', icon: 'info' },
  };
  const LOG_FILTER = {
    all: null,
    init: ['init', 'reset'],
    create: ['create'],
    algo: ['algo'],
    success: ['success'],
    fail: ['fail'],
    terminate: ['terminate'],
    merge: ['merge'],
  };

  function addLog(type, html) {
    state.log.unshift({ id: ++state.logId, type, html, time: timeNow() });
    if (state.log.length > 500) state.log.pop();
    renderLog();
  }

  function renderLog() {
    const filter = LOG_FILTER[el.logFilter.value];
    const items = filter ? state.log.filter((l) => filter.includes(l.type)) : state.log;
    el.logList.innerHTML = items
      .map((l) => {
        const m = LOG_META[l.type];
        return `<li class="log-item log-${l.type}">
          <div class="log-icon">${icon(m.icon)}</div>
          <div class="log-msg"><span class="log-type">${m.label}</span>${l.html}</div>
          <span class="log-time">${l.time}</span>
        </li>`;
      })
      .join('');
    el.logEmpty.classList.toggle('hidden', items.length > 0);
    el.navLogCount.textContent = state.log.length;
  }

  /* ------------------------------------------------------------------
   * Field validation display
   * ------------------------------------------------------------------ */
  function showFieldError(input, errorEl, message) {
    input.classList.add('invalid');
    errorEl.innerHTML = `${icon('alert')}${esc(message)}`;
    errorEl.classList.remove('show');
    void errorEl.offsetWidth; // restart shake animation
    errorEl.classList.add('show');
  }
  function clearFieldError(input, errorEl) {
    input.classList.remove('invalid');
    errorEl.classList.remove('show');
    errorEl.textContent = '';
  }

  /* ------------------------------------------------------------------
   * Memory initialization & reset
   * ------------------------------------------------------------------ */
  function startFresh(capacity) {
    state.mm = new MemoryManager(capacity);
    state.colors = {};
    state.colorCounter = 0;
    state.highlight = null;
    state.lastAlloc = null;
    state.lastFragFailure = null;
    hintHost.innerHTML = '';
    clearResultPanel();
    el.whatIfResults.innerHTML = '';
    el.compareResults.innerHTML = '';
  }

  async function initializeMemory(raw) {
    const v = MemoryManager.validateCapacity(raw);
    if (!v.ok) {
      showFieldError(el.capacityInput, el.capacityError, v.error);
      toast('error', 'Invalid memory capacity', esc(v.error));
      return false;
    }
    clearFieldError(el.capacityInput, el.capacityError);
    if (state.mm) {
      const ok = await confirmDialog({
        title: 'Re-initialize memory?',
        message: `Memory is already initialized with <b>${kb(state.mm.total)}</b>. Re-initializing to <b>${kb(v.value)}</b> removes all processes and allocations.`,
        confirmText: 'Re-initialize',
      });
      if (!ok) return false;
    }
    startFresh(v.value);
    el.capacityInput.value = v.value;
    addLog('init', `Memory initialized with <b>${kb(v.value)}</b> — one free block (0 – ${v.value.toLocaleString()} KB).`);
    toast('success', 'Memory initialized', `Total capacity: <b>${kb(v.value)}</b>. Now create some processes.`);
    renderAll();
    el.pidInput.value = state.mm.suggestPid();
    return true;
  }

  async function resetSimulation() {
    if (!state.mm) {
      toast('info', 'Nothing to reset', 'Memory has not been initialized yet.');
      return;
    }
    const ok = await confirmDialog({
      title: 'Reset the simulation?',
      message: `All processes will be removed and memory will return to its original state: one free block of <b>${kb(state.mm.total)}</b>. The activity history is kept.`,
      confirmText: 'Yes, reset',
    });
    if (!ok) return;
    const total = state.mm.total;
    startFresh(total);
    addLog('reset', `Simulation reset — memory restored to one free block of <b>${kb(total)}</b>, all processes removed, Next Fit pointer back to 0 KB.`);
    toast('success', 'Simulation reset', `Memory restored to its original state (${kb(total)} free).`);
    renderAll();
    el.pidInput.value = state.mm.suggestPid();
  }

  /* ------------------------------------------------------------------
   * Processes
   * ------------------------------------------------------------------ */
  function addProcess() {
    if (!requireMemory()) return;
    clearFieldError(el.pidInput, el.pidError);
    clearFieldError(el.sizeInput, el.sizeError);
    const r = state.mm.createProcess(el.pidInput.value, el.sizeInput.value);
    if (!r.ok) {
      if (r.field === 'pid') showFieldError(el.pidInput, el.pidError, r.error);
      else showFieldError(el.sizeInput, el.sizeError, r.error);
      toast('error', 'Process not created', esc(r.error));
      return;
    }
    colorFor(r.process.pid);
    addLog('create', `Process <b>${esc(r.process.pid)}</b> created, requesting <b>${kb(r.process.size)}</b>. Status: waiting for memory.`);
    toast('success', `Process ${r.process.pid} created`, `Requires ${kb(r.process.size)}. Select it in “Allocate Memory”.`);
    el.sizeInput.value = '';
    el.pidInput.value = state.mm.suggestPid();
    renderAll();
    el.allocProcessSelect.value = r.process.pid;
    flashRow(r.process.pid);
    el.sizeInput.focus();
  }

  function removeProcess(pid) {
    const r = state.mm.removeProcess(pid);
    if (!r.ok) return toast('error', 'Cannot remove process', esc(r.error));
    addLog('info', `Waiting process <b>${esc(r.process.pid)}</b> (${kb(r.process.size)}) removed before allocation.`);
    toast('info', `Process ${r.process.pid} removed`);
    renderAll();
  }

  function requireMemory() {
    if (!state.mm) {
      toast('warning', 'Initialize memory first', 'Enter the total memory capacity in “Memory Setup”.');
      scrollToSection('setup');
      el.capacityInput.focus({ preventScroll: true });
      return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------
   * Algorithm selection
   * ------------------------------------------------------------------ */
  function setAlgorithm(key, { log = true } = {}) {
    if (!ALGORITHMS[key]) return;
    const changed = state.algorithm !== key;
    state.algorithm = key;
    el.algoCards.forEach((c) => {
      const sel = c.dataset.algo === key;
      c.classList.toggle('selected', sel);
      $('input', c).checked = sel;
    });
    el.allocAlgoLabel.textContent = ALGORITHMS[key].name;
    el.allocAlgoLabel.style.color = ALGO_COLOR[key];
    el.topAlgoChip.innerHTML = `${icon(ALGO_ICON[key])}<span>${ALGORITHMS[key].name}</span>`;
    if (changed && log) {
      addLog('algo', `<b>${ALGORITHMS[key].name}</b> selected — ${esc(ALGORITHMS[key].short)}`);
    }
  }

  /* ------------------------------------------------------------------
   * Allocation
   * ------------------------------------------------------------------ */
  function allocateProcess(pid) {
    if (!requireMemory()) return;
    if (!pid) {
      toast('warning', 'No process selected', 'Create a process first, or choose a waiting process from the list.');
      return;
    }
    const r = state.mm.allocate(pid, state.algorithm);
    if (r.error) {
      toast('error', 'Allocation not possible', esc(r.error));
      return;
    }
    state.lastAlloc = r;
    if (r.ok) {
      state.highlight = { kind: 'alloc', start: r.block.start, leftoverStart: r.leftover ? r.leftover.start : null };
      addLog(
        'success',
        `<b>${esc(r.pid)}</b> (${kb(r.size)}) allocated using <b>${r.algorithmName}</b> at <b>${range(r.block.start, r.block.end)}</b>` +
          ` from a ${kb(r.hole.size)} free block` +
          (r.leftover ? `; ${kb(r.leftover.size)} remains free at ${range(r.leftover.start, r.leftover.end)}.` : ' (exact fit, no leftover).')
      );
      toast('success', `${r.pid} allocated (${r.algorithmName})`, `Memory block: <b>${range(r.block.start, r.block.end)}</b>`);
    } else {
      state.highlight = null;
      if (r.fragmentation) state.lastFragFailure = Object.assign({ time: timeNow() }, r);
      addLog('fail', `<b>${esc(r.pid)}</b> (${kb(r.size)}) could not be allocated using <b>${r.algorithmName}</b>. ${esc(r.reason)}`);
      toast(
        'error',
        r.fragmentation ? 'Allocation failed — external fragmentation' : 'Allocation failed',
        esc(r.reason)
      );
    }
    renderAllocationResult(r);
    renderAll();
  }

  /* ------------------------------------------------------------------
   * Deallocation (terminate process)
   * ------------------------------------------------------------------ */
  function terminateProcess(pid) {
    if (!requireMemory()) return;
    if (!pid) {
      toast('warning', 'No process selected', 'There is no allocated process to terminate.');
      return;
    }
    // Remember the neighbours BEFORE releasing, to explain the merge decision.
    const mm = state.mm;
    const idx = mm.blocks.findIndex((b) => b.pid && b.pid.toUpperCase() === String(pid).toUpperCase());
    const prev = idx > 0 ? Object.assign({}, mm.blocks[idx - 1]) : null;
    const next = idx >= 0 && idx < mm.blocks.length - 1 ? Object.assign({}, mm.blocks[idx + 1]) : null;

    const r = mm.deallocate(pid);
    if (!r.ok) {
      toast('error', 'Cannot terminate', esc(r.error));
      return;
    }
    state.highlight = { kind: 'merge', start: r.result.start };
    addLog('terminate', `Process <b>${esc(r.pid)}</b> terminated — <b>${kb(r.freed.size)}</b> released at ${range(r.freed.start, r.freed.end)}.`);
    if (r.mergedPrev || r.mergedNext) {
      const parts = [];
      if (r.mergedPrev) parts.push(`previous free block ${range(r.mergedPrev.start, r.mergedPrev.end)}`);
      if (r.mergedNext) parts.push(`next free block ${range(r.mergedNext.start, r.mergedNext.end)}`);
      addLog('merge', `Released block merged with ${parts.join(' and ')} → one free block of <b>${kb(r.result.size)}</b> at ${range(r.result.start, r.result.end)}.`);
      toast('success', `${r.pid} terminated & blocks merged`, `New free block: <b>${range(r.result.start, r.result.end)}</b> (${kb(r.result.size)})`);
    } else {
      addLog('info', `No adjacent free blocks next to ${range(r.freed.start, r.freed.end)} — nothing to merge.`);
      toast('success', `${r.pid} terminated`, `${kb(r.freed.size)} released at ${range(r.freed.start, r.freed.end)}.`);
    }
    renderDeallocationResult(r, prev, next);
    renderAll();
  }

  async function confirmTerminate(pid) {
    const p = state.mm && state.mm.getProcess(pid);
    if (!p) return;
    const ok = await confirmDialog({
      title: `Terminate ${p.pid}?`,
      message: `This releases <b>${kb(p.size)}</b> at <b>${range(p.start, p.start + p.size)}</b> and merges it with any adjacent free blocks.`,
      confirmText: 'Terminate',
      danger: false,
    });
    if (ok) terminateProcess(p.pid);
  }

  /* ------------------------------------------------------------------
   * Result panel (step-by-step explanation)
   * ------------------------------------------------------------------ */
  function clearResultPanel() {
    el.resultPanel.innerHTML = `<div class="result-empty">${icon('info')}<p>Allocate or terminate a process to see exactly which memory blocks were examined and why a block was chosen.</p></div>`;
  }

  function stepsHtml(r) {
    let html = '';
    r.steps.forEach((s, i) => {
      if (s.wrapped) {
        html += `<li class="wrap-marker">↻ Reached the end of memory — wrapping around to address 0</li>`;
      }
      html += `<li class="${s.verdict}" style="animation-delay:${Math.min(i * 60, 900)}ms">
        <span class="n">${i + 1}</span>
        <span class="blk">Block #${s.index + 1}<br>${range(s.start, s.end)}</span>
        <span class="why">${esc(s.note)}</span>
      </li>`;
    });
    return html;
  }

  function renderAllocationResult(r) {
    const color = colorFor(r.pid);
    let html = '';
    if (r.ok) {
      html += `<div class="result-banner ok">
        <div class="r-icon">${icon('check')}</div>
        <div><h4>Allocation successful — ${esc(r.pid)} using ${r.algorithmName}</h4>
        <p>${esc(r.pid)} was placed in <b>Block #${r.blockIndex + 1}</b>, occupying <b>${range(r.block.start, r.block.end)}</b>.</p></div>
      </div>
      <div class="kv-grid">
        <div class="kv"><span>Requested</span><strong>${kb(r.size)}</strong></div>
        <div class="kv"><span>Assigned block</span><strong>${range(r.block.start, r.block.end)}</strong></div>
        <div class="kv"><span>Free block used</span><strong>${kb(r.hole.size)}</strong></div>
        <div class="kv"><span>Remaining free</span><strong>${r.leftover ? kb(r.leftover.size) : '0 KB'}</strong></div>
      </div>
      <div class="split-visual">
        <span class="label">How the ${kb(r.hole.size)} free block (${range(r.hole.start, r.hole.start + r.hole.size)}) was split:</span>
        <div class="split-bar">
          <div class="sp-proc" style="--c:${color};flex:${r.size}">${esc(r.pid)} · ${kb(r.size)}</div>
          ${r.leftover ? `<div class="sp-free" style="flex:${r.leftover.size}">Free · ${kb(r.leftover.size)}</div>` : ''}
        </div>
      </div>`;
    } else {
      html += `<div class="result-banner bad">
        <div class="r-icon">${icon('alert')}</div>
        <div><h4>Allocation failed — ${esc(r.pid)} using ${r.algorithmName}</h4><p>${esc(r.reason)}</p></div>
      </div>
      <div class="kv-grid">
        <div class="kv"><span>Requested</span><strong>${kb(r.size)}</strong></div>
        <div class="kv"><span>Total free</span><strong>${kb(r.totalFree)}</strong></div>
        <div class="kv"><span>Largest free block</span><strong>${kb(r.largestFree)}</strong></div>
        <div class="kv"><span>Process status</span><strong>Waiting</strong></div>
      </div>`;
      if (r.fragmentation) {
        html += `<div class="hint-box">${icon('info')}<div><strong>This is external fragmentation.</strong>
          <p>Terminate a process that sits next to a free block so the free blocks merge into a larger one, then try again.
          See the <a href="#fragmentation">Fragmentation</a> section for details.</p></div></div>`;
      }
    }
    const title =
      r.algorithm === 'next'
        ? `Search started at the Next Fit pointer (${kb(r.searchStart)})`
        : r.algorithm === 'first'
        ? 'Search started at address 0 and stopped at the first fit'
        : 'Every block in memory was examined';
    html += `<div class="steps-title"><span>Blocks examined (${r.steps.length})</span><span class="muted">${title}</span></div>
      <ul class="steps-list">${stepsHtml(r)}</ul>`;
    if (r.ok && r.algorithm === 'next') {
      html += `<p class="muted small" style="margin-top:10px">Next Fit pointer moved to <b>${kb(state.mm.nextFitPointer)}</b> — the next Next Fit search will start there.</p>`;
    }
    el.resultPanel.innerHTML = html;
  }

  function neighbourText(label, b) {
    if (!b) return `${label}: none (edge of memory) — nothing to merge.`;
    if (b.pid === null) return `${label} (${range(b.start, b.start + b.size)}) is FREE → merged.`;
    return `${label} (${range(b.start, b.start + b.size)}) is used by ${b.pid} → not merged.`;
  }

  function renderDeallocationResult(r, prev, next) {
    const merged = r.mergedPrev || r.mergedNext;
    let flow = '';
    if (r.mergedPrev) flow += `<span class="mf">${range(r.mergedPrev.start, r.mergedPrev.end)}<br>${kb(r.mergedPrev.size)} free</span><span class="op">+</span>`;
    flow += `<span class="mf freed">${range(r.freed.start, r.freed.end)}<br>${kb(r.freed.size)} released</span>`;
    if (r.mergedNext) flow += `<span class="op">+</span><span class="mf">${range(r.mergedNext.start, r.mergedNext.end)}<br>${kb(r.mergedNext.size)} free</span>`;
    flow += `<span class="op">=</span><span class="mf result">${range(r.result.start, r.result.end)}<br>${kb(r.result.size)} free</span>`;

    el.resultPanel.innerHTML = `
      <div class="result-banner info">
        <div class="r-icon">${icon('stop')}</div>
        <div><h4>${esc(r.pid)} terminated — ${kb(r.freed.size)} released</h4>
        <p>${merged ? 'Adjacent free blocks were merged into one larger free block.' : 'No neighbouring block was free, so no merge was needed.'}</p></div>
      </div>
      <div class="steps-title"><span>Merging adjacent free blocks</span></div>
      <div class="merge-flow">${flow}</div>
      <ul class="steps-list">
        <li class="occupied"><span class="n">1</span><span class="blk">Release</span><span class="why">Block ${range(r.freed.start, r.freed.end)} of ${esc(r.pid)} is marked FREE.</span></li>
        <li class="${r.mergedPrev ? 'selected' : 'occupied'}"><span class="n">2</span><span class="blk">Previous block</span><span class="why">${esc(neighbourText('Previous block', prev))}</span></li>
        <li class="${r.mergedNext ? 'selected' : 'occupied'}"><span class="n">3</span><span class="blk">Next block</span><span class="why">${esc(neighbourText('Next block', next))}</span></li>
        <li class="selected"><span class="n">4</span><span class="blk">Result</span><span class="why">Free block ${range(r.result.start, r.result.end)} (${kb(r.result.size)}) is now available for future processes.</span></li>
      </ul>`;
  }

  /* ------------------------------------------------------------------
   * Sample scenarios (built with the real engine operations)
   * ------------------------------------------------------------------ */
  const SCENARIOS = [
    {
      id: 'basic',
      title: 'Getting Started',
      tag: 'Beginner',
      tagClass: 'tag-blue',
      description: '1024 KB of empty memory and four waiting processes (P1–P4). Allocate them one by one.',
      algorithm: 'first',
      capacity: 1024,
      build(m) {
        [['P1', 200], ['P2', 350], ['P3', 120], ['P4', 280]].forEach(([p, s]) => m.createProcess(p, s));
      },
      hint: 'Four processes are waiting. Choose any algorithm and allocate P1, P2, P3 and P4. Then terminate P2 and allocate a new process to see memory being reused.',
    },
    {
      id: 'textbook',
      title: 'Classic Textbook Example',
      tag: 'Compare algorithms',
      tagClass: 'tag-violet',
      description: 'Free blocks of 100, 500, 200, 300 and 600 KB. Requests: 212, 417, 112, 426 KB.',
      algorithm: 'first',
      capacity: 1900,
      build(m) {
        const parts = [['H1', 100], ['S1', 50], ['H2', 500], ['S2', 50], ['H3', 200], ['S3', 50], ['H4', 300], ['S4', 50], ['H5', 600]];
        parts.forEach(([p, s]) => { m.createProcess(p, s); m.allocate(p, 'first'); });
        ['H1', 'H2', 'H3', 'H4', 'H5'].forEach((p) => m.deallocate(p));
        [['P1', 212], ['P2', 417], ['P3', 112], ['P4', 426]].forEach(([p, s]) => m.createProcess(p, s));
      },
      hint: 'S1–S4 are processes already in memory, leaving free blocks of 100, 500, 200, 300 and 600 KB. Allocate P1→P4 in order with First Fit: P4 (426 KB) fails. Reset via “Load” and try Best Fit: all four fit! Or use “Compare Algorithms → Run comparison”.',
    },
    {
      id: 'fragmentation',
      title: 'External Fragmentation',
      tag: 'Fragmentation',
      tagClass: 'tag-pink',
      description: '400 KB is free in total, but split into two 200 KB blocks. P6 needs 300 KB.',
      algorithm: 'best',
      capacity: 1000,
      build(m) {
        ['P1', 'P2', 'P3', 'P4', 'P5'].forEach((p) => { m.createProcess(p, 200); m.allocate(p, 'first'); });
        m.deallocate('P2');
        m.deallocate('P4');
        m.createProcess('P6', 300);
      },
      hint: 'Allocate P6 (300 KB) with any algorithm — it FAILS even though 400 KB is free, because the free memory is split into two separate 200 KB blocks. Then terminate P3: the three blocks merge into 600 KB and P6 can be allocated.',
    },
    {
      id: 'merge',
      title: 'Merging Free Blocks',
      tag: 'Coalescing',
      tagClass: 'tag-green',
      description: 'Free blocks on both sides of P2. Terminating P2 merges three blocks into one.',
      algorithm: 'first',
      capacity: 800,
      build(m) {
        ['P1', 'P2', 'P3', 'P4'].forEach((p) => { m.createProcess(p, 200); m.allocate(p, 'first'); });
        m.deallocate('P1');
        m.deallocate('P3');
        m.createProcess('P5', 500);
      },
      hint: 'Memory: [free 200][P2][free 200][P4]. Try allocating P5 (500 KB) — it fails. Now terminate P2: the previous and next free blocks merge with it into one 600 KB block. Allocate P5 again — success!',
    },
    {
      id: 'nextfit',
      title: 'Next Fit Wrap-Around',
      tag: 'Next Fit',
      tagClass: 'tag-amber',
      description: 'Next Fit pointer is at 800 KB. The block there is too small, so the search wraps to 0.',
      algorithm: 'next',
      capacity: 1000,
      build(m) {
        [['A', 300], ['B', 200], ['C', 300]].forEach(([p, s]) => { m.createProcess(p, s); m.allocate(p, 'next'); });
        m.deallocate('A');
        m.createProcess('P1', 150);
        m.createProcess('P2', 250);
      },
      hint: 'Next Fit is selected and its pointer (orange line) is at 800 KB. Allocate P1 (150 KB): it is placed at 800 KB, NOT at 0 KB as First Fit would do. Then allocate P2 (250 KB): the 50 KB block at the end is too small, so the search wraps around to address 0.',
    },
  ];

  function renderScenarios() {
    el.scenarioList.innerHTML = SCENARIOS.map(
      (s) => `<div class="scenario">
        <div class="scenario-top"><h4>${esc(s.title)}</h4><span class="scenario-tag ${s.tagClass}">${esc(s.tag)}</span></div>
        <p>${esc(s.description)}</p>
        <button class="btn btn-ghost btn-xs" data-scenario="${s.id}">${icon('play')}Load scenario</button>
      </div>`
    ).join('');
  }

  async function loadScenario(id) {
    const s = SCENARIOS.find((x) => x.id === id);
    if (!s) return;
    if (state.mm && (state.mm.processes.length > 0 || state.mm.blocks.length > 1)) {
      const ok = await confirmDialog({
        title: `Load “${s.title}”?`,
        message: 'The current memory state and processes will be replaced by the sample scenario.',
        confirmText: 'Load scenario',
        danger: false,
      });
      if (!ok) return;
    }
    startFresh(s.capacity);
    s.build(state.mm);
    // Setup operations do not count as user allocations.
    state.mm.successCount = 0;
    state.mm.failureCount = 0;
    state.mm.processes.forEach((p) => colorFor(p.pid));
    el.capacityInput.value = s.capacity;
    clearFieldError(el.capacityInput, el.capacityError);
    setAlgorithm(s.algorithm, { log: false });
    addLog('init', `Sample scenario <b>“${esc(s.title)}”</b> loaded — memory initialized with <b>${kb(s.capacity)}</b>, ${state.mm.processes.length} process(es) prepared, <b>${ALGORITHMS[s.algorithm].name}</b> selected.`);
    hintHost.innerHTML = `<div class="hint-box">${icon('sparkles')}<div><strong>Scenario: ${esc(s.title)}</strong><p>${esc(s.hint)}</p></div>
      <button class="icon-btn" data-close-hint aria-label="Close hint">${icon('x')}</button></div>`;
    toast('success', 'Scenario loaded', esc(s.title));
    renderAll();
    el.pidInput.value = state.mm.suggestPid();
    scrollToSection('allocation');
  }

  /* ------------------------------------------------------------------
   * Rendering
   * ------------------------------------------------------------------ */
  function renderAll() {
    const mm = state.mm;
    el.body.classList.toggle('not-initialized', !mm);
    renderStatus();
    renderStats();
    renderMemoryBar(el.memBar, { large: true });
    renderMemoryBar(el.dashMemBar, { large: false });
    renderScale();
    renderProcessTable();
    renderSelects();
    renderBlockTable();
    renderActiveTable();
    renderFreeBlocks();
    renderFragmentation();
    el.nextFitTag.textContent = mm ? `Pointer at ${kb(mm.nextFitPointer)}` : 'Pointer at 0 KB';
    // Safety net: verify the engine's invariants after every operation.
    if (mm) {
      const problems = mm.checkIntegrity();
      if (problems.length) console.error('Memory integrity problem:', problems);
    }
  }

  function renderStatus() {
    const mm = state.mm;
    if (mm) {
      el.memStatusPill.className = 'pill pill-ok';
      el.memStatusPill.innerHTML = `<span class="dot"></span><span>${kb(mm.total)}<span class="hide-sm"> initialized</span></span>`;
      el.capacityDisplay.textContent = kb(mm.total);
      el.addressRange.textContent = `0 – ${mm.total.toLocaleString()} KB`;
    } else {
      el.memStatusPill.className = 'pill pill-muted';
      el.memStatusPill.innerHTML = `<span class="dot"></span><span>Not initialized</span>`;
      el.capacityDisplay.textContent = 'Not initialized';
      el.addressRange.textContent = '—';
    }
    const disabled = !mm;
    [el.pidInput, el.sizeInput, el.addProcessBtn].forEach((x) => (x.disabled = disabled));
    el.processNote.textContent = disabled ? 'Initialize memory first to create processes.' : '';
  }

  function renderStats() {
    const mm = state.mm;
    if (!mm) {
      ['statTotal', 'statAllocated', 'statFree', 'statFreeBlocks', 'statActive', 'statFrag'].forEach((k) => (el[k].textContent = '—'));
      el.statUtil.textContent = '0%';
      el.statUtilFormula.textContent = '—';
      el.utilRing.style.setProperty('--p', 0);
      el.statFreeSizes.textContent = 'No free blocks';
      el.statWaiting.textContent = '0 waiting for memory';
      el.statStatus.textContent = 'No attempts yet';
      el.statStatus.className = 'stat-value small';
      el.statStatusSub.textContent = 'Success: 0 · Failed: 0';
      el.statStatusIcon.className = 'stat-icon slate';
      el.statFragBar.style.width = '0%';
      return;
    }
    const s = mm.getStats();
    el.statTotal.textContent = kb(s.total);
    el.statAllocated.textContent = kb(s.allocated);
    el.statFree.textContent = kb(s.free);
    el.statUtil.textContent = pct(s.utilization);
    el.statUtilFormula.textContent = `(${s.allocated.toLocaleString()} ÷ ${s.total.toLocaleString()}) × 100 = ${pct(s.utilization)}`;
    el.utilRing.style.setProperty('--p', s.utilization.toFixed(2));
    el.statFreeBlocks.textContent = s.freeBlockCount;
    el.statFreeSizes.innerHTML = s.freeBlocks.length
      ? s.freeBlocks.slice(0, 8).map((b) => `<span class="size-chip">${b.size} KB</span>`).join('') + (s.freeBlocks.length > 8 ? `<span class="size-chip">+${s.freeBlocks.length - 8}</span>` : '')
      : 'No free blocks (memory full)';
    el.statActive.textContent = s.activeProcesses;
    el.statWaiting.textContent = `${s.waitingProcesses} waiting for memory`;
    const la = state.lastAlloc;
    if (!la) {
      el.statStatus.textContent = 'No attempts yet';
      el.statStatus.className = 'stat-value small';
      el.statStatusIcon.className = 'stat-icon slate';
    } else if (la.ok) {
      el.statStatus.textContent = `✔ Success — ${la.pid}`;
      el.statStatus.className = 'stat-value small ok';
      el.statStatusIcon.className = 'stat-icon ok';
    } else {
      el.statStatus.textContent = `✖ Failed — ${la.pid}`;
      el.statStatus.className = 'stat-value small bad';
      el.statStatusIcon.className = 'stat-icon bad';
    }
    el.statStatusSub.textContent = `Success: ${s.successCount} · Failed: ${s.failureCount}`;
    el.statFrag.textContent = pct(s.fragmentation);
    el.statFragBar.style.width = `${s.fragmentation}%`;
  }

  function blockTooltipHtml(b, i) {
    const end = b.start + b.size;
    const share = ((b.size / state.mm.total) * 100).toFixed(1);
    if (b.pid === null) {
      return `<h5><i class="sw sw-free"></i>Free block #${i + 1}</h5>
        <div class="row"><span>Address</span><b>${range(b.start, end)}</b></div>
        <div class="row"><span>Size</span><b>${kb(b.size)}</b></div>
        <div class="row"><span>Share of memory</span><b>${share}%</b></div>
        <div class="hint">Available for new processes.</div>`;
    }
    return `<h5><i class="sw" style="background:${colorFor(b.pid)}"></i>${esc(b.pid)} · Block #${i + 1}</h5>
      <div class="row"><span>Address</span><b>${range(b.start, end)}</b></div>
      <div class="row"><span>Size</span><b>${kb(b.size)}</b></div>
      <div class="row"><span>Share of memory</span><b>${share}%</b></div>
      <div class="hint">Click to terminate this process.</div>`;
  }

  function renderMemoryBar(container, { large }) {
    const mm = state.mm;
    container.innerHTML = '';
    if (!mm) return;
    const n = mm.blocks.length;
    const hl = state.highlight;
    mm.blocks.forEach((b, i) => {
      const frac = b.size / mm.total;
      const d = document.createElement('div');
      d.className = 'mblock ' + (b.pid === null ? 'free' : 'alloc');
      if (n === 1) d.classList.add('only');
      else if (i === 0) d.classList.add('first');
      else if (i === n - 1) d.classList.add('last');
      d.style.left = `${(b.start / mm.total) * 100}%`;
      d.style.width = `${frac * 100}%`;
      d.dataset.index = i;
      let tag = '';
      if (hl) {
        if (hl.kind === 'alloc' && b.pid !== null && b.start === hl.start) { d.classList.add('new'); tag = 'New'; }
        if (hl.kind === 'alloc' && b.pid === null && b.start === hl.leftoverStart) { d.classList.add('leftover'); tag = 'Remaining'; }
        if (hl.kind === 'merge' && b.pid === null && b.start === hl.start) { d.classList.add('merged'); tag = 'Released'; }
      }
      if (b.pid !== null) d.style.setProperty('--c', colorFor(b.pid));
      const label = b.pid === null ? 'Free' : esc(b.pid);
      const minLabel = large ? 0.035 : 0.05;
      if (frac >= minLabel) {
        d.innerHTML = `<span class="b-pid">${label}</span>` + (frac >= 0.06 ? `<span class="b-size">${kb(b.size)}</span>` : '') + (tag && frac >= 0.08 ? `<span class="b-tag">${tag}</span>` : '');
      }
      container.appendChild(d);
    });
    if (large) {
      const p = mm.nextFitPointer;
      const ptr = document.createElement('div');
      ptr.className = 'nf-pointer';
      const ratio = p / mm.total;
      if (ratio < 0.06) ptr.classList.add('at-start');
      if (ratio > 0.94) ptr.classList.add('at-end');
      ptr.style.left = `${ratio * 100}%`;
      ptr.innerHTML = `<span>Next Fit ▸ ${p.toLocaleString()} KB</span>`;
      container.appendChild(ptr);
    }
  }

  function renderScale() {
    const mm = state.mm;
    el.memScale.innerHTML = '';
    if (!mm) return;
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    el.memScale.innerHTML = ticks
      .map((t, i) => {
        const cls = i === 0 ? 'tick first' : i === ticks.length - 1 ? 'tick last' : i === 2 ? 'tick' : 'tick mid';
        return `<span class="${cls}" style="left:${t * 100}%">${Math.round(t * mm.total).toLocaleString()} KB</span>`;
      })
      .join('');
  }

  function renderProcessTable() {
    const mm = state.mm;
    const procs = mm ? mm.processes : [];
    el.processCount.textContent = procs.length;
    el.processEmpty.classList.toggle('hidden', procs.length > 0);
    el.processTableBody.innerHTML = procs
      .map((p) => {
        const block = p.state === 'allocated' ? `<span class="mono">${range(p.start, p.start + p.size)}</span>` : '<span class="muted">Not in memory</span>';
        const actions =
          p.state === 'allocated'
            ? `<button class="btn btn-warn-soft btn-xs" data-action="terminate" data-pid="${esc(p.pid)}">${icon('stop')}Terminate</button>`
            : `<button class="btn btn-success-soft btn-xs" data-action="allocate" data-pid="${esc(p.pid)}" title="Allocate using ${ALGORITHMS[state.algorithm].name}">${icon('play')}Allocate</button>
               <button class="btn btn-muted-soft btn-xs" data-action="remove" data-pid="${esc(p.pid)}" aria-label="Remove ${esc(p.pid)}">${icon('trash')}</button>`;
        return `<tr data-row="${esc(p.pid)}">
          <td><span class="pid-badge" style="--c:${colorFor(p.pid)}"><i></i>${esc(p.pid)}</span></td>
          <td class="mono">${kb(p.size)}</td>
          <td><span class="status ${p.state}">${p.state === 'allocated' ? 'Allocated' : 'Waiting'}</span></td>
          <td>${block}</td>
          <td><div class="actions">${actions}</div></td>
        </tr>`;
      })
      .join('');
  }

  function flashRow(pid) {
    const row = el.processTableBody.querySelector(`[data-row="${CSS.escape(pid)}"]`);
    if (row) row.classList.add('row-flash');
  }

  function renderSelects() {
    const mm = state.mm;
    const waiting = mm ? mm.processes.filter((p) => p.state === 'waiting') : [];
    const allocated = mm ? mm.processes.filter((p) => p.state === 'allocated') : [];
    const prevAlloc = el.allocProcessSelect.value;
    const prevDealloc = el.deallocSelect.value;
    el.allocProcessSelect.innerHTML = waiting.length
      ? waiting.map((p) => `<option value="${esc(p.pid)}">${esc(p.pid)} — ${kb(p.size)}</option>`).join('')
      : `<option value="">${mm ? 'No waiting processes — create one first' : 'Initialize memory first'}</option>`;
    el.deallocSelect.innerHTML = allocated.length
      ? allocated.map((p) => `<option value="${esc(p.pid)}">${esc(p.pid)} — ${kb(p.size)} at ${range(p.start, p.start + p.size)}</option>`).join('')
      : `<option value="">No process is in memory</option>`;
    if (waiting.some((p) => p.pid === prevAlloc)) el.allocProcessSelect.value = prevAlloc;
    if (allocated.some((p) => p.pid === prevDealloc)) el.deallocSelect.value = prevDealloc;
    el.allocProcessSelect.disabled = !waiting.length;
    el.allocateBtn.disabled = !waiting.length;
    el.deallocSelect.disabled = !allocated.length;
    el.terminateBtn.disabled = !allocated.length;
  }

  function renderBlockTable() {
    const mm = state.mm;
    if (!mm) {
      el.blockTableBody.innerHTML = `<tr><td colspan="5" class="muted" style="text-align:center">Memory not initialized.</td></tr>`;
      return;
    }
    el.blockTableBody.innerHTML = mm.blocks
      .map(
        (b, i) => `<tr>
        <td class="muted">${i + 1}</td>
        <td class="mono">${b.start.toLocaleString()} KB</td>
        <td class="mono">${(b.start + b.size).toLocaleString()} KB</td>
        <td class="mono"><b>${kb(b.size)}</b></td>
        <td>${b.pid === null ? '<span class="status free">Free</span>' : `<span class="pid-badge" style="--c:${colorFor(b.pid)}"><i></i>${esc(b.pid)}</span>`}</td>
      </tr>`
      )
      .join('');
  }

  function renderActiveTable() {
    const mm = state.mm;
    const active = mm ? mm.blocks.filter((b) => b.pid !== null) : [];
    el.activeCount.textContent = active.length;
    el.activeEmpty.classList.toggle('hidden', active.length > 0);
    el.activeTableBody.innerHTML = active
      .map(
        (b) => `<tr>
        <td><span class="pid-badge" style="--c:${colorFor(b.pid)}"><i></i>${esc(b.pid)}</span></td>
        <td class="mono">${range(b.start, b.start + b.size)}</td>
        <td class="mono">${kb(b.size)}</td>
        <td class="right"><button class="btn btn-warn-soft btn-xs" data-action="terminate" data-pid="${esc(b.pid)}">${icon('stop')}Terminate</button></td>
      </tr>`
      )
      .join('');
  }

  function renderFreeBlocks() {
    const mm = state.mm;
    if (!mm) {
      el.freeCount.textContent = 0;
      el.freeBlocksList.innerHTML = `<p class="muted small">Memory not initialized.</p>`;
      return;
    }
    const s = mm.getStats();
    el.freeCount.textContent = s.freeBlockCount;
    if (!s.freeBlocks.length) {
      el.freeBlocksList.innerHTML = `<p class="muted small">No free memory — every block is allocated.</p>`;
      return;
    }
    el.freeBlocksList.innerHTML = s.freeBlocks
      .map(
        (b, i) => `<div class="free-item ${b.size === s.largestFree ? 'largest' : ''}">
        <span class="fi-idx">Hole ${i + 1}</span>
        <span class="fi-range">${range(b.start, b.end)}${b.size === s.largestFree && s.freeBlockCount > 1 ? '<span class="largest-tag">Largest</span>' : ''}</span>
        <span class="fi-size">${kb(b.size)}</span>
        <div class="fi-bar"><span style="width:${(b.size / mm.total) * 100}%"></span></div>
      </div>`
      )
      .join('');
  }

  function renderFragmentation() {
    const mm = state.mm;
    if (!mm) {
      el.fragGauge.style.setProperty('--p', 0);
      el.fragPercent.textContent = '—';
      el.fragLevel.textContent = 'Not initialized';
      el.fragFacts.innerHTML = '';
      el.fragExplain.innerHTML = `<div class="frag-alert neutral">Initialize memory (or load the fragmentation demo) to analyse fragmentation.</div>`;
      return;
    }
    const s = mm.getStats();
    const f = s.fragmentation;
    let level = 'None';
    let color = '#10b981';
    if (s.free === 0) { level = 'Memory full'; color = '#64748b'; }
    else if (f === 0) { level = 'None'; }
    else if (f < 30) { level = 'Low'; }
    else if (f < 60) { level = 'Moderate'; color = '#f59e0b'; }
    else { level = 'High'; color = '#ef4444'; }
    el.fragGauge.style.setProperty('--p', f.toFixed(2));
    el.fragGauge.style.setProperty('--gc', color);
    el.fragPercent.textContent = pct(f);
    el.fragLevel.textContent = `${level} fragmentation`;
    el.fragFacts.innerHTML = `
      <div class="kv"><span>Total free</span><strong>${kb(s.free)}</strong></div>
      <div class="kv"><span>Largest free block</span><strong>${kb(s.largestFree)}</strong></div>
      <div class="kv"><span>Free blocks</span><strong>${s.freeBlockCount}</strong></div>
      <div class="kv"><span>Smallest free block</span><strong>${kb(s.smallestFree)}</strong></div>`;

    let html = '';
    if (s.free === 0) {
      html += `<div class="frag-alert neutral">Memory is completely full, so there are no free blocks to be fragmented. Terminate a process to release memory.</div>`;
    } else if (s.freeBlockCount === 1) {
      const b = s.freeBlocks[0];
      html += `<div class="frag-alert good"><b>No external fragmentation.</b> All ${kb(s.free)} of free memory is in one contiguous block (${range(b.start, b.end)}). Any process up to ${kb(s.free)} can be allocated.</div>`;
    } else {
      const maxH = s.largestFree;
      const holes = s.freeBlocks
        .slice(0, 12)
        .map((b) => `<div class="frag-hole"><i style="height:${Math.max(8, (b.size / Math.max(maxH, 1)) * 60)}px"></i>${b.size}</div>`)
        .join('');
      html += `<div class="frag-alert warn"><b>Free memory is split into ${s.freeBlockCount} separate blocks.</b>
        Total free memory is <b>${kb(s.free)}</b>, but the largest contiguous block is only <b>${kb(s.largestFree)}</b>.
        ${s.free > s.largestFree ? `Any process needing between <b>${kb(s.largestFree + 1)}</b> and <b>${kb(s.free)}</b> will <b>fail</b> even though enough memory is free in total.` : ''}</div>
        <div class="frag-holes">${holes}</div>`;
    }
    const blocked = mm.processes.filter((p) => p.state === 'waiting' && p.size <= s.free && p.size > s.largestFree);
    if (blocked.length) {
      html += `<div class="frag-alert bad"><b>Blocked right now by external fragmentation:</b> ${blocked
        .map((p) => `${esc(p.pid)} (${kb(p.size)})`)
        .join(', ')} — enough memory is free in total, but no single free block is large enough.</div>`;
    }
    const lf = state.lastFragFailure;
    if (lf) {
      html += `<div class="frag-alert bad"><b>Last fragmentation failure (${lf.time}):</b> ${esc(lf.pid)} needed ${kb(lf.size)} using ${lf.algorithmName}.
        Free memory was ${kb(lf.totalFree)} in total, but the largest block was only ${kb(lf.largestFree)}, so the allocation failed.</div>`;
    }
    el.fragExplain.innerHTML = html;
  }

  /* ------------------------------------------------------------------
   * Algorithm comparison
   * ------------------------------------------------------------------ */
  function runWhatIf() {
    if (!requireMemory()) return;
    const v = parsePositiveInteger(el.whatIfSize.value, 'Process size');
    if (!v.ok) {
      showFieldError(el.whatIfSize, el.whatIfError, v.error);
      return;
    }
    clearFieldError(el.whatIfSize, el.whatIfError);
    const size = v.value;
    el.whatIfResults.innerHTML = Object.keys(ALGORITHMS)
      .map((key, i) => {
        const r = state.mm.findBlock(size, key);
        const name = `<strong style="color:${ALGO_COLOR[key]}">${ALGORITHMS[key].name}</strong>`;
        if (r.index === -1) {
          return `<div class="whatif-item fail" style="animation-delay:${i * 70}ms">${name}<span class="wi-detail">✖ Fails — no free block of ${kb(size)} or more (checked ${r.steps.length} block(s)).</span></div>`;
        }
        const b = state.mm.blocks[r.index];
        return `<div class="whatif-item" style="animation-delay:${i * 70}ms">${name}<span class="wi-detail">✔ Block #${r.index + 1}: <b>${range(b.start, b.start + size)}</b> from a ${kb(b.size)} hole — leftover <b>${kb(b.size - size)}</b>${
          key === 'next' ? ` · search started at ${kb(r.pointer)}` : ''
        } · ${r.steps.length} block(s) checked</span></div>`;
      })
      .join('');
  }

  function runComparison() {
    if (!requireMemory()) return;
    const waiting = state.mm.processes.filter((p) => p.state === 'waiting');
    if (!waiting.length) {
      el.compareResults.innerHTML = `<div class="frag-alert neutral">There are no waiting processes. Create some processes (or load the “Classic Textbook Example” scenario) and run the comparison again.</div>`;
      return;
    }
    const results = Object.keys(ALGORITHMS).map((key) => {
      const copy = state.mm.clone();
      const ok = [];
      const failed = [];
      waiting.forEach((p) => {
        const r = copy.allocate(p.pid, key);
        (r.ok ? ok : failed).push(p.pid);
      });
      return { key, copy, ok, failed, stats: copy.getStats() };
    });
    const best = Math.max(...results.map((r) => r.ok.length));
    const allSame = results.every((r) => r.ok.length === best);
    el.compareResults.innerHTML =
      `<p class="muted small">Order: ${waiting.map((p) => `${esc(p.pid)} (${kb(p.size)})`).join(' → ')}</p>` +
      results
        .map((r, i) => {
          const win = !allSame && r.ok.length === best;
          const bar = r.copy.blocks
            .map((b) => {
              const left = (b.start / r.copy.total) * 100;
              const width = (b.size / r.copy.total) * 100;
              const style = `left:${left}%;width:${width}%;` + (b.pid ? `background:${colorFor(b.pid)}` : '');
              return `<div class="${b.pid ? '' : 'free'}" style="${style}" title="${b.pid ? esc(b.pid) : 'Free'}: ${range(b.start, b.start + b.size)}">${width > 6 ? (b.pid ? esc(b.pid) : '') : ''}</div>`;
            })
            .join('');
          return `<div class="compare-item ${win ? 'winner' : ''}" style="animation-delay:${i * 80}ms">
            <div class="ci-head"><strong style="color:${ALGO_COLOR[r.key]}">${ALGORITHMS[r.key].name}</strong>${win ? '<span class="winner-tag">Most allocations</span>' : ''}</div>
            <div class="mini-bar">${bar}</div>
            <div class="ci-stats">
              <span>Allocated: <b>${r.ok.length}/${waiting.length}</b></span>
              <span>Utilization: <b>${pct(r.stats.utilization)}</b></span>
              <span>Free blocks: <b>${r.stats.freeBlockCount}</b></span>
              <span>Largest free: <b>${kb(r.stats.largestFree)}</b></span>
            </div>
            ${r.failed.length ? `<div class="ci-fails">Failed: ${r.failed.map(esc).join(', ')}</div>` : ''}
          </div>`;
        })
        .join('');
    addLog('info', `Algorithm comparison run on ${waiting.length} waiting process(es): ` + results.map((r) => `${ALGORITHMS[r.key].name} ${r.ok.length}/${waiting.length}`).join(', ') + '. (Real memory unchanged.)');
  }

  /* ------------------------------------------------------------------
   * Navigation
   * ------------------------------------------------------------------ */
  function scrollToSection(id) {
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.sidebarBackdrop.classList.remove('show');
  }

  let scrollTick = false;
  function updateActiveNav() {
    scrollTick = false;
    const sections = el.navLinks.map((a) => document.getElementById(a.dataset.section));
    let current = sections[0];
    sections.forEach((s) => {
      if (s && s.getBoundingClientRect().top <= 140) current = s;
    });
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = sections[sections.length - 1];
    el.navLinks.forEach((a) => a.classList.toggle('active', a.dataset.section === current.id));
  }

  /* ------------------------------------------------------------------
   * Event wiring
   * ------------------------------------------------------------------ */
  function bindEvents() {
    // Sidebar & navigation
    el.sidebarToggle.addEventListener('click', () => {
      el.sidebar.classList.add('open');
      el.sidebarBackdrop.classList.add('show');
    });
    el.sidebarBackdrop.addEventListener('click', closeSidebar);
    el.navLinks.forEach((a) => a.addEventListener('click', closeSidebar));
    window.addEventListener('scroll', () => {
      if (!scrollTick) {
        scrollTick = true;
        requestAnimationFrame(updateActiveNav);
      }
    }, { passive: true });

    el.helpBtn.addEventListener('click', () => scrollToSection('guide'));
    el.resetBtnTop.addEventListener('click', resetSimulation);
    el.resetBtn.addEventListener('click', resetSimulation);

    el.welcomeDismiss.addEventListener('click', () => {
      el.welcomeBanner.classList.add('hidden');
      try { localStorage.setItem('dpmas-welcome-hidden', '1'); } catch (e) { /* storage unavailable */ }
    });
    try {
      if (localStorage.getItem('dpmas-welcome-hidden') === '1') el.welcomeBanner.classList.add('hidden');
    } catch (e) { /* storage unavailable */ }

    el.emptyInitBtn.addEventListener('click', () => {
      el.capacityInput.value = 1024;
      initializeMemory(1024);
    });
    el.emptyScenarioBtn.addEventListener('click', () => scrollToSection('setup'));

    // Memory initialization
    el.initForm.addEventListener('submit', (e) => {
      e.preventDefault();
      initializeMemory(el.capacityInput.value);
    });
    el.capacityInput.addEventListener('input', () => clearFieldError(el.capacityInput, el.capacityError));
    $$('[data-cap]').forEach((b) =>
      b.addEventListener('click', () => {
        el.capacityInput.value = b.dataset.cap;
        clearFieldError(el.capacityInput, el.capacityError);
        el.capacityInput.focus();
      })
    );

    // Scenarios
    el.scenarioList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-scenario]');
      if (btn) loadScenario(btn.dataset.scenario);
    });
    el.fragDemoBtn.addEventListener('click', () => loadScenario('fragmentation'));
    hintHost.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-hint]')) hintHost.innerHTML = '';
    });

    // Processes
    el.processForm.addEventListener('submit', (e) => {
      e.preventDefault();
      addProcess();
    });
    el.pidInput.addEventListener('input', () => clearFieldError(el.pidInput, el.pidError));
    el.sizeInput.addEventListener('input', () => clearFieldError(el.sizeInput, el.sizeError));

    // Table action buttons (process table + active processes table)
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const pid = btn.dataset.pid;
      if (btn.dataset.action === 'allocate') allocateProcess(pid);
      else if (btn.dataset.action === 'terminate') confirmTerminate(pid);
      else if (btn.dataset.action === 'remove') removeProcess(pid);
    });

    // Algorithm cards
    el.algoCards.forEach((card) => {
      $('input', card).addEventListener('change', () => setAlgorithm(card.dataset.algo));
    });

    // Allocation / deallocation forms
    el.allocForm.addEventListener('submit', (e) => {
      e.preventDefault();
      allocateProcess(el.allocProcessSelect.value);
    });
    el.deallocForm.addEventListener('submit', (e) => {
      e.preventDefault();
      terminateProcess(el.deallocSelect.value);
    });

    // Memory map tooltip & click-to-terminate
    el.memBar.addEventListener('mousemove', (e) => {
      const blockEl = e.target.closest('.mblock');
      if (!blockEl || !state.mm) return hideTooltip();
      const i = Number(blockEl.dataset.index);
      const b = state.mm.blocks[i];
      if (!b) return hideTooltip();
      el.blockTooltip.innerHTML = blockTooltipHtml(b, i);
      const tw = el.blockTooltip.offsetWidth;
      const th = el.blockTooltip.offsetHeight;
      let x = e.clientX + 16;
      let y = e.clientY + 16;
      if (x + tw > window.innerWidth - 10) x = e.clientX - tw - 16;
      if (y + th > window.innerHeight - 10) y = e.clientY - th - 16;
      el.blockTooltip.style.left = `${x}px`;
      el.blockTooltip.style.top = `${y}px`;
      el.blockTooltip.classList.add('show');
    });
    el.memBar.addEventListener('mouseleave', hideTooltip);
    el.memBar.addEventListener('click', (e) => {
      const blockEl = e.target.closest('.mblock.alloc');
      if (!blockEl || !state.mm) return;
      const b = state.mm.blocks[Number(blockEl.dataset.index)];
      if (b && b.pid) {
        hideTooltip();
        confirmTerminate(b.pid);
      }
    });

    // Comparison
    el.whatIfForm.addEventListener('submit', (e) => {
      e.preventDefault();
      runWhatIf();
    });
    el.whatIfSize.addEventListener('input', () => clearFieldError(el.whatIfSize, el.whatIfError));
    el.runCompareBtn.addEventListener('click', runComparison);

    // Activity log
    el.logFilter.addEventListener('change', renderLog);
    el.clearLogBtn.addEventListener('click', async () => {
      if (!state.log.length) return;
      const ok = await confirmDialog({ title: 'Clear activity history?', message: 'All log entries will be removed. Memory is not affected.', confirmText: 'Clear history' });
      if (ok) {
        state.log = [];
        renderLog();
        toast('info', 'Activity history cleared');
      }
    });

    // Modal
    el.modalConfirm.addEventListener('click', () => closeModal(true));
    el.modalCancel.addEventListener('click', () => closeModal(false));
    el.modalOverlay.addEventListener('click', (e) => {
      if (e.target === el.modalOverlay) closeModal(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.modalOverlay.classList.contains('open')) closeModal(false);
        closeSidebar();
      }
    });
  }

  function hideTooltip() {
    el.blockTooltip.classList.remove('show');
  }

  /* ------------------------------------------------------------------
   * Start-up
   * ------------------------------------------------------------------ */
  renderScenarios();
  bindEvents();
  setAlgorithm('first', { log: false });
  renderAll();
  renderLog();
  clearResultPanel();

  // Exposed for debugging / automated browser testing in the console.
  window.Simulator = { state, initializeMemory, allocateProcess, terminateProcess, loadScenario, setAlgorithm };
})();
