// Kolo štěstí – interaktivní webová aplikace
// Požadavky: vynucený výherce (100% drop), větší šipka, hezké barvy, zvuky

(function(){
  const TWO_PI = Math.PI * 2;
  const canvas = document.getElementById('wheel');
  const ctx = canvas.getContext('2d');
  const wheelWrap = document.getElementById('wheelWrap');
  const overlay = document.getElementById('wheelOverlay');

  const entriesTextarea = document.getElementById('entries');
  const forcedInput = document.getElementById('forcedInput');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const sortBtn = document.getElementById('sortBtn');
  const spinBtn = document.getElementById('spinBtn');
  const spinBtn2 = document.getElementById('spinBtn2');

  const winnerModal = document.getElementById('winnerModal');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const closeModalBtn2 = document.getElementById('closeModalBtn2');
  const winnerNameEl = document.getElementById('winnerName');
  const removeOneBtn = document.getElementById('removeOneBtn');
  const removeAllBtn = document.getElementById('removeAllBtn');

  const resultsList = document.getElementById('resultsList');
  const clearResultsBtn = document.getElementById('clearResultsBtn');
  const countBadge = document.getElementById('countBadge');

  // State
  let rotation = 0; // radians, clockwise increases
  let spinning = false;
  let lastTickIndex = -1;
  let audioCtx = null; // lazy init on user gesture
  let synth = null;

  // Load/save to localStorage for convenience
  const STORAGE_KEYS = {
    entries: 'wheel.entries',
    forced: 'wheel.forced',
    results: 'wheel.results'
  };

  function saveState(){
    localStorage.setItem(STORAGE_KEYS.entries, entriesTextarea.value);
    localStorage.setItem(STORAGE_KEYS.forced, forcedInput.value);
  }

  function loadState(){
    const e = localStorage.getItem(STORAGE_KEYS.entries);
    const f = localStorage.getItem(STORAGE_KEYS.forced);
    if(e !== null) entriesTextarea.value = e;
    else entriesTextarea.value = sampleEntries().join('\n');
    if(f !== null) forcedInput.value = f;
    const results = JSON.parse(localStorage.getItem(STORAGE_KEYS.results) || '[]');
    for(const r of results){
      appendResult(r);
    }
    updateCountBadge();
  }

  function sampleEntries(){
    return [
      'CS','CS','CS','Rakashu','KAJINKA','NEPORAZITELNY','CS','NIKOLKA','CS','Rakashu','SKULL'
    ];
  }

  function getEntries(){
    return entriesTextarea.value
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function setEntries(list){
    entriesTextarea.value = list.join('\n');
    saveState();
    draw();
  }

  function normalizeAngle(angle){
    angle = angle % TWO_PI;
    if(angle < 0) angle += TWO_PI;
    return angle;
  }

  // Color palette – bright, repeating
  function colorForIndex(i){
    const colors = [
      '#ffbe0b', // yellow
      '#fb5607', // orange-red
      '#ff006e', // pink
      '#8338ec', // purple
      '#3a86ff', // blue
      '#2dd4bf', // teal
      '#22c55e', // green
      '#f97316', // orange
    ];
    return colors[i % colors.length];
  }

  function resizeCanvas(){
    const rect = wheelWrap.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    draw();
  }

  function draw(){
    const entries = getEntries();
    const count = entries.length;
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);
    const cx = w/2, cy = h/2;

    ctx.clearRect(0,0,w,h);

    // outer ring shadow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);

    const radius = Math.min(w,h)/2 - 16;

    if(count === 0){
      // fallback circle
      ctx.beginPath();
      ctx.arc(0,0,radius,0,TWO_PI);
      ctx.fillStyle = '#e5e7eb';
      ctx.fill();
      ctx.restore();
      drawPointer(cx, cy, radius);
      return;
    }

    const segAngle = TWO_PI / count;

    // draw slices
    for(let i=0;i<count;i++){
      const start = i * segAngle;
      const end = start + segAngle;
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.arc(0,0,radius,start,end);
      ctx.closePath();
      ctx.fillStyle = colorForIndex(i);
      ctx.fill();

      // slice border
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.stroke();

      // text – along radius, centered in slice
      ctx.save();
      const mid = start + segAngle/2;
      ctx.rotate(mid);
      ctx.translate(radius*0.65, 0);
      ctx.rotate(Math.PI/2);
      ctx.fillStyle = '#111827';
      ctx.font = `${Math.max(12, Math.min(20, radius*0.06))}px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = entries[i];
      drawWrappedText(ctx, label, 0, 0, radius*0.5, 18);
      ctx.restore();
    }

    ctx.restore();

    // center hub
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(22, Math.min(40, Math.min(w,h)*0.04)), 0, TWO_PI);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,.15)';
    ctx.stroke();

    // pointer on the right, big and red
    drawPointer(cx, cy, radius);

    // overlay prompt when idle
    overlay.style.opacity = spinning ? '0' : '1';
  }

  function drawPointer(cx, cy, radius){
    const pointerLen = Math.max(38, radius*0.16);
    const pointerWidth = Math.max(36, radius*0.14);

    ctx.save();
    ctx.beginPath();
    // big arrow on the right pointing to center
    const baseX = cx + radius + 4; // a little outside of the wheel
    const p1x = baseX + pointerLen; const p1y = cy; // tip (outside)
    const p2x = baseX - 10; const p2y = cy - pointerWidth/2;
    const p3x = baseX - 10; const p3y = cy + pointerWidth/2;
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(p3x, p3y);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#b91c1c'; ctx.stroke();

    // small base circle where arrow touches the wheel
    ctx.beginPath();
    ctx.arc(cx + radius - 2, cy, 8, 0, TWO_PI);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.restore();
  }

  function drawWrappedText(context, text, x, y, maxWidth, lineHeight){
    const words = text.split(/\s+/);
    let line = '';
    const lines = [];
    for(const word of words){
      const test = line ? `${line} ${word}` : word;
      const metrics = context.measureText(test);
      if(metrics.width > maxWidth && line){
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if(line) lines.push(line);

    const total = lines.length * lineHeight;
    let oy = y - total/2 + lineHeight/2;
    for(const l of lines){
      context.fillText(l, x, oy);
      oy += lineHeight;
    }
  }

  function winnerIndexFromRotation(count){
    if(count === 0) return -1;
    const segAngle = TWO_PI / count;
    const normalized = normalizeAngle(-rotation);
    const idx = Math.floor(normalized / segAngle);
    return Math.max(0, Math.min(count-1, idx));
  }

  function computeTargetRotation(count, forcedLabel){
    const baseSpins = 5 + Math.floor(Math.random()*4); // 5..8 full spins
    if(count === 0){
      return rotation + baseSpins * TWO_PI; // no entries, just spin
    }
    const segAngle = TWO_PI / count;
    if(forcedLabel){
      const targetIndex = getEntries().findIndex(v => normalizeString(v) === normalizeString(forcedLabel));
      if(targetIndex !== -1){
        // choose a point within the target slice (30%-70% of its width)
        const offsetWithin = (0.3 + Math.random()*0.4) * segAngle;
        const normalizedEnd = targetIndex * segAngle + offsetWithin;
        return baseSpins * TWO_PI - normalizedEnd; // ensures pointer lands on target slice
      }
    }
    // random anywhere
    const normalizedEnd = Math.random() * TWO_PI;
    return baseSpins * TWO_PI - normalizedEnd;
  }

  function normalizeString(s){
    return s.trim().toLowerCase();
  }

  function spin(){
    const count = getEntries().length;
    if(count === 0 || spinning) return;

    ensureAudio();
    playStartSound();

    const forced = forcedInput.value.trim();
    const target = computeTargetRotation(count, forced);

    const start = rotation;
    const delta = target - start;
    const duration = clamp(4500 + Math.random()*1200, 4500, 6200); // ms

    let startTime = null;
    spinning = true;
    lastTickIndex = winnerIndexFromRotation(count);

    function frame(time){
      if(startTime === null) startTime = time;
      const t = clamp((time - startTime) / duration, 0, 1);
      const eased = easeOutCubic(t);
      rotation = start + delta * eased;
      draw();

      // ticking when crossing slice boundaries
      const nowIndex = winnerIndexFromRotation(count);
      if(nowIndex !== lastTickIndex){
        lastTickIndex = nowIndex;
        playTick();
      }

      if(t < 1){
        requestAnimationFrame(frame);
      }else{
        spinning = false;
        draw();
        const winIdx = winnerIndexFromRotation(count);
        const winner = getEntries()[winIdx];
        onWin(winner);
      }
    }

    requestAnimationFrame(frame);
  }

  function onWin(winner){
    appendResult(winner);
    updateCountBadge();
    playWinJingle();
    showModal(winner);
    saveState();
  }

  function appendResult(name){
    const li = document.createElement('li');
    li.textContent = name;
    resultsList.prepend(li);
    persistResults();
  }

  function clearResults(){
    resultsList.innerHTML = '';
    persistResults();
  }

  function persistResults(){
    const items = Array.from(resultsList.querySelectorAll('li')).map(li => li.textContent);
    localStorage.setItem(STORAGE_KEYS.results, JSON.stringify(items));
  }

  function updateCountBadge(){
    countBadge.textContent = String(getEntries().length);
  }

  // Modal controls
  function showModal(name){
    winnerNameEl.textContent = name;
    winnerModal.setAttribute('aria-hidden', 'false');
  }
  function hideModal(){
    winnerModal.setAttribute('aria-hidden', 'true');
  }

  function removeWinner(allOccurrences){
    const name = winnerNameEl.textContent || '';
    const list = getEntries();
    const cmp = normalizeString(name);
    let newList;
    if(allOccurrences){
      newList = list.filter(v => normalizeString(v) !== cmp);
    }else{
      // remove first occurrence only
      const idx = list.findIndex(v => normalizeString(v) === cmp);
      if(idx === -1){ hideModal(); return; }
      newList = list.slice(0, idx).concat(list.slice(idx+1));
    }
    setEntries(newList);
    updateCountBadge();
    hideModal();
  }

  // EASING + UTILS
  function easeOutCubic(x){ return 1 - Math.pow(1 - x, 3); }
  function clamp(n, a, b){ return Math.min(b, Math.max(a, n)); }

  // AUDIO SYNTH (no external files)
  function ensureAudio(){
    if(audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    synth = new SimpleSynth(audioCtx);
  }

  function playTick(){ synth && synth.tick(); }
  function playStartSound(){ synth && synth.start(); }
  function playWinJingle(){ synth && synth.win(); }

  class SimpleSynth{
    constructor(ctx){ this.ctx = ctx; this.lastTick = 0; }
    beep(freq, time, duration, gain=0.08){
      const now = time ?? this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      g.gain.value = 0.0001;
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      // plucky envelope
      g.gain.exponentialRampToValueAtTime(gain, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (duration||0.09));
      osc.stop(now + (duration||0.1));
    }
    tick(){
      const now = this.ctx.currentTime;
      if(now - this.lastTick < 0.03) return; // rate limit
      this.lastTick = now;
      this.beep(900+Math.random()*200, now, 0.06, 0.05);
    }
    start(){
      const now = this.ctx.currentTime;
      this.beep(300, now, 0.2, 0.1);
    }
    win(){
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      notes.forEach((f, i) => this.beep(f, now + i*0.12, 0.12, 0.09));
    }
  }

  // Events
  function bindEvents(){
    window.addEventListener('resize', resizeCanvas);

    entriesTextarea.addEventListener('input', () => { saveState(); updateCountBadge(); draw(); });
    forcedInput.addEventListener('input', saveState);

    shuffleBtn.addEventListener('click', () => {
      const list = getEntries();
      for(let i=list.length-1; i>0; i--){
        const j = Math.floor(Math.random()*(i+1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      setEntries(list);
    });
    sortBtn.addEventListener('click', () => {
      const list = getEntries().slice().sort((a,b)=> a.localeCompare(b, 'cs', {sensitivity:'base'}));
      setEntries(list);
    });

    spinBtn.addEventListener('click', spin);
    spinBtn2.addEventListener('click', spin);
    canvas.addEventListener('click', spin);

    document.addEventListener('keydown', (e) => {
      if((e.ctrlKey || e.metaKey) && e.key === 'Enter'){
        spin();
      }
    });

    // Modal
    [closeModalBtn, closeModalBtn2, modalBackdrop].forEach(el => el.addEventListener('click', hideModal));
    removeOneBtn.addEventListener('click', () => removeWinner(false));
    removeAllBtn.addEventListener('click', () => removeWinner(true));
    clearResultsBtn.addEventListener('click', clearResults);
  }

  // Init
  loadState();
  bindEvents();
  resizeCanvas();
  draw();
})();
