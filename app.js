/* Kolo štěstí s garantovaným pádem (100% drop) */
(function(){
  const canvas = document.getElementById('wheel');
  const ctx = canvas.getContext('2d');
  const spinBtn = document.getElementById('spinBtn');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const sortBtn = document.getElementById('sortBtn');
  const entriesInput = document.getElementById('entriesInput');
  const forceInput = document.getElementById('forceInput');
  const clearForceBtn = document.getElementById('clearForce');
  const hintText = document.getElementById('hint-text');

  const modal = document.getElementById('resultModal');
  const winnerNameEl = document.getElementById('winnerName');
  const closeModalBtn = document.getElementById('closeModal');
  const closeBtn = document.getElementById('closeBtn');
  const removeOneBtn = document.getElementById('removeOneBtn');
  const removeAllBtn = document.getElementById('removeAllBtn');

  // Visual palette for segments (cycled)
  const SEGMENT_COLORS = [
    '#f59e0b', // amber
    '#2563eb', // blue
    '#ef4444', // red
    '#10b981', // emerald
    '#f97316', // orange
    '#3b82f6', // blue
    '#e11d48', // rose
    '#22c55e', // green
  ];

  let devicePixelRatio = window.devicePixelRatio || 1;
  let rotation = 0; // radians
  let isAnimating = false;
  let segmentsCache = [];
  let lastTickIndex = -1;

  function getEntries(){
    return entriesInput.value
      .split('\n')
      .map(v => v.trim())
      .filter(v => v.length > 0);
  }

  function getSegmentsForRender(){
    const entries = getEntries();
    const force = forceInput.value.trim();
    if(force.length && !entries.some(e => equalsName(e, force))){
      return [...entries, force];
    }
    return entries;
  }

  function equalsName(a,b){
    return a.localeCompare(b, undefined, {sensitivity:'accent'}) === 0;
  }

  function resizeCanvas(){
    const container = document.getElementById('wheel-container');
    const rect = container.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);

    devicePixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size * devicePixelRatio);
    canvas.height = Math.floor(size * devicePixelRatio);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';

    draw();
  }

  function buildSegments(){
    const entries = getSegmentsForRender();
    const n = Math.max(entries.length, 1);
    const angle = (Math.PI * 2) / n;
    return entries.map((label, i) => ({
      label,
      start: i * angle,
      end: (i + 1) * angle,
      index: i,
      color: SEGMENT_COLORS[i % SEGMENT_COLORS.length]
    }));
  }

  function draw(){
    const w = canvas.width, h = canvas.height;
    const cx = w / 2, cy = h / 2;
    const r = Math.min(w, h) / 2 * 0.96;

    ctx.clearRect(0,0,w,h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);

    // Build and cache segments for current render
    segmentsCache = buildSegments();

    const n = segmentsCache.length;
    const angle = (Math.PI*2)/n;

    // Wheel base shadow ring
    ctx.beginPath();
    ctx.arc(0,0,r+10,0,Math.PI*2);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fill();

    // Draw segments
    for(const seg of segmentsCache){
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.arc(0,0,r,seg.start, seg.end);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();

      // dividing line
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = Math.max(2, r*0.006);
      ctx.beginPath();
      ctx.arc(0,0,r, seg.end, seg.end);
      ctx.stroke();
    }

    // Labels
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(16, Math.floor(r*0.10))}px Poppins, sans-serif`;

    for(const seg of segmentsCache){
      const mid = (seg.start + seg.end) / 2;
      const textRadius = r * 0.68;
      ctx.save();
      ctx.rotate(mid);
      ctx.translate(textRadius, 0);
      ctx.rotate(Math.PI/2); // keep text upright
      // white outline for contrast
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeText(seg.label, 0, 0);
      ctx.fillText(seg.label, 0, 0);
      ctx.restore();
    }

    // Rim
    ctx.beginPath();
    ctx.arc(0,0,r,0,Math.PI*2);
    ctx.lineWidth = Math.max(10, r*0.04);
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    // Hub
    ctx.beginPath();
    ctx.arc(0,0,r*0.18,0,Math.PI*2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,.25)';
    ctx.shadowBlur = 10;
    ctx.fill();

    ctx.restore();
  }

  function normalize(a){
    const tau = Math.PI*2;
    return (a % tau + tau) % tau;
  }

  function getIndexAtPointer(){
    if(segmentsCache.length === 0) return 0;
    const n = segmentsCache.length;
    const segAngle = (Math.PI*2)/n;
    const a = normalize(-rotation);
    const idx = Math.floor(a / segAngle) % n;
    return idx;
  }

  // WebAudio: simple tick and whoosh
  let audioCtx = null;
  function ensureAudio(){
    if(!audioCtx){
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if(audioCtx.state === 'suspended'){
      audioCtx.resume();
    }
  }

  function playTick(){
    if(!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1100, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.25, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  function playWhoosh(){
    if(!audioCtx) return;
    const sr = audioCtx.sampleRate;
    const length = sr * 0.7;
    const buffer = audioCtx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    for(let i=0;i<length;i++){
      data[i] = (Math.random()*2-1) * (1 - i/length); // noise fade out
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 800;
    filter.Q.value = 0.6;
    const gain = audioCtx.createGain();
    gain.gain.value = 0.25;
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start();
  }

  function easeOutCubic(t){
    return 1 - Math.pow(1 - t, 3);
  }

  function chooseTargetIndex(segments){
    const force = forceInput.value.trim();
    if(force.length){
      const candidates = segments
        .map((s, i) => ({i, s}))
        .filter(({s}) => equalsName(s.label, force));
      if(candidates.length){
        const pick = candidates[Math.floor(Math.random()*candidates.length)].i;
        return pick;
      }
      // Should not happen because we append force to segmentsForRender, but keep fallback
    }
    return Math.floor(Math.random() * segments.length);
  }

  function spin(){
    const entries = getSegmentsForRender();
    if(entries.length === 0 || isAnimating) return;

    ensureAudio();

    const segments = buildSegments();
    const n = segments.length;
    const segAngle = (Math.PI*2)/n;

    const targetIndex = chooseTargetIndex(segments);
    const targetCenter = targetIndex * segAngle + segAngle/2;

    const currentNorm = normalize(rotation);
    const base = normalize(-targetCenter);
    let delta = base - currentNorm; // how much to add to align center
    if(delta <= 0) delta += Math.PI*2;

    const extraSpins = 3 + Math.floor(Math.random()*3); // 3-5 extra rotations
    const endRotation = rotation + delta + extraSpins * (Math.PI*2);

    const duration = 5000 + Math.floor(Math.random()*1500); // 5–6.5s
    const start = performance.now();
    const startRotation = rotation;
    isAnimating = true;
    hintText.style.opacity = '0';
    lastTickIndex = getIndexAtPointer();

    playWhoosh();

    function frame(now){
      const t = Math.min(1, (now - start) / duration);
      const eased = easeOutCubic(t);
      rotation = startRotation + (endRotation - startRotation) * eased;
      draw();

      const idx = getIndexAtPointer();
      if(idx !== lastTickIndex){
        playTick();
        lastTickIndex = idx;
      }

      if(t < 1){
        requestAnimationFrame(frame);
      }else{
        isAnimating = false;
        openWinner(segments[idx].label);
      }
    }

    requestAnimationFrame(frame);
  }

  function openWinner(name){
    winnerNameEl.textContent = name;
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }
  function closeWinner(){
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  function removeOne(name){
    const lines = getEntries();
    const idx = lines.findIndex(v => equalsName(v, name));
    if(idx >= 0){
      lines.splice(idx,1);
      entriesInput.value = lines.join('\n');
      draw();
    }
  }
  function removeAll(name){
    const lines = getEntries().filter(v => !equalsName(v, name));
    entriesInput.value = lines.join('\n');
    draw();
  }

  // Events
  window.addEventListener('resize', resizeCanvas);
  entriesInput.addEventListener('input', () => draw());
  forceInput.addEventListener('input', () => draw());
  clearForceBtn.addEventListener('click', () => { forceInput.value=''; draw(); });

  spinBtn.addEventListener('click', spin);
  canvas.addEventListener('click', spin);

  document.addEventListener('keydown', (e) => {
    if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){
      spin();
    }
  });

  shuffleBtn.addEventListener('click', () => {
    const items = getEntries();
    for(let i=items.length-1;i>0;i--){
      const j = Math.floor(Math.random()*(i+1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    entriesInput.value = items.join('\n');
    draw();
  });
  sortBtn.addEventListener('click', () => {
    const items = getEntries().sort((a,b) => a.localeCompare(b, undefined, {sensitivity:'base'}));
    entriesInput.value = items.join('\n');
    draw();
  });

  closeModalBtn.addEventListener('click', closeWinner);
  closeBtn.addEventListener('click', closeWinner);
  modal.querySelector('.modal-backdrop').addEventListener('click', closeWinner);

  removeOneBtn.addEventListener('click', () => {
    const name = winnerNameEl.textContent;
    removeOne(name);
    closeWinner();
  });
  removeAllBtn.addEventListener('click', () => {
    const name = winnerNameEl.textContent;
    removeAll(name);
    closeWinner();
  });

  // Init
  resizeCanvas();
})();
