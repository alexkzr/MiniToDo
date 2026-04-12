// bg.js — animated canvas backgrounds for Mini Todo
// Themes: dark→cosmos, aurora→northern lights, slate→particles
// Mist uses tsParticles (#bg-mist div), handled separately below
// Attach to window load — call BG.init() after theme is applied

const BG = (() => {

  let raf = null;
  let currentTheme = null;
  let mistInstance = null;

  const canvas = document.getElementById('bg-canvas');
  const mistEl = document.getElementById('bg-mist');
  const ctx    = canvas ? canvas.getContext('2d') : null;

    function resize() {
        const dpr = window.devicePixelRatio || 1;
        canvas.width  = window.innerWidth  * dpr;
        canvas.height = window.innerHeight * dpr;
        canvas.style.width  = window.innerWidth  + 'px';
        canvas.style.height = window.innerHeight + 'px';
        ctx.scale(dpr, dpr);
    }

  function stop() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (mistInstance) { mistInstance.destroy(); mistInstance = null; }
    if (mistEl) {
      mistEl.innerHTML = '';
      mistEl.style.display = 'none';
    }
  }

  // ── COSMOS (dark theme) ──────────────────────────────────────
  function startCosmos() {
    resize();
    const W = canvas.width, H = canvas.height;

    const stars = Array.from({length: 250}, () => ({
      x: Math.random()*W, y: Math.random()*H,
      r: Math.random()*1.4+0.2,
      speed: Math.random()*0.25+0.04,
      opacity: Math.random()*0.7+0.2,
      twinkleSpeed: Math.random()*0.03+0.01,
      twinkleDir: Math.random() > 0.5 ? 1 : -1
    }));
    const meteors = [];
    let frame = 0;

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#050514';
      ctx.fillRect(0, 0, W, H);

      stars.forEach(s => {
        s.opacity += s.twinkleSpeed * s.twinkleDir;
        if (s.opacity > 0.95 || s.opacity < 0.15) s.twinkleDir *= -1;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI*2);
        ctx.fillStyle = `rgba(255,255,255,${s.opacity})`;
        ctx.fill();
        s.y += s.speed;
        if (s.y > H) { s.y = 0; s.x = Math.random()*W; }
      });

      if (frame % 90 === 0 && meteors.length < 4) {
        meteors.push({
          x: Math.random()*W*0.7, y: Math.random()*H*0.3,
          vx: Math.random()*4+3, vy: Math.random()*2+1.5,
          life: 1, len: Math.random()*70+50
        });
      }
      meteors.forEach((m, i) => {
        m.x += m.vx; m.y += m.vy; m.life -= 0.018;
        if (m.life <= 0 || m.x > W || m.y > H) { meteors.splice(i,1); return; }
        const tailX = m.x - m.vx*(m.len/m.vx);
        const tailY = m.y - m.vy*(m.len/m.vx);
        const g = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.6, `rgba(200,220,255,${m.life*0.5})`);
        g.addColorStop(1, `rgba(255,255,255,${m.life})`);
        ctx.strokeStyle = g; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(m.x, m.y); ctx.stroke();
      });

      frame++;
      raf = requestAnimationFrame(draw);
    }
    draw();
  }

  // ── AURORA (aurora theme) ────────────────────────────────────
  // Flames pulse vertically — length changes over time, no horizontal drift
  function startAurora() {
    resize();
    const W = canvas.width, H = canvas.height;
    let t = 0;

    const bands = [
      { c1:[0,255,160],  c2:[0,220,255],  c3:[180,255,255], c4:[255,255,255], phase:0,      freq:0.004, freq2:0.008, tSpd:0.70, tSpd2:1.28, driftSpd: 0.8,  bright:0.35 },
      { c1:[0,190,255],  c2:[0,255,200],  c3:[150,240,255], c4:[255,255,255], phase:W*0.22, freq:0.005, freq2:0.010, tSpd:1.18, tSpd2:1.98, driftSpd:-0.5,  bright:0.30 },
      { c1:[20,255,180], c2:[0,160,255],  c3:[200,255,240], c4:[255,255,255], phase:W*0.50, freq:0.004, freq2:0.007, tSpd:0.55, tSpd2:1.08, driftSpd: 0.3,  bright:0.33 },
      { c1:[0,230,255],  c2:[60,255,160], c3:[160,255,220], c4:[255,255,255], phase:W*0.75, freq:0.006, freq2:0.011, tSpd:1.58, tSpd2:2.43, driftSpd:-1.0,  bright:0.28 },
      { c1:[0,255,140],  c2:[0,200,255],  c3:[180,255,250], c4:[255,255,255], phase:W*0.12, freq:0.003, freq2:0.008, tSpd:0.43, tSpd2:0.85, driftSpd: 0.6,  bright:0.25 },
    ];
    ctx.fillStyle = '#020c18';
    ctx.fillRect(0, 0, W, H);

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#020c18';
      ctx.fillRect(0, 0, W, H);

      bands.forEach(b => {
        // Медленный дрейф — туда-обратно, не уезжает далеко
        const drift = Math.sin(t * 0.04) * b.driftSpd * 80;

        for (let x = 0; x < W; x += 1) {
          const spatialShape = Math.sin((x + b.phase + drift) * b.freq)
                             + Math.sin((x + b.phase + drift) * b.freq2) * 0.5;

          const timePulse = Math.sin(t * b.tSpd) * 0.4
                          + Math.sin(t * b.tSpd2 + b.phase * 0.001) * 0.2;

          const flameH = H * 0.6
            + spatialShape * H * 0.12
            + timePulse    * H * 0.18;

          const alpha = (Math.sin((x + b.phase + drift) * b.freq * 3) * 0.5 + 0.5)
                      * b.bright
                      * (0.7 + Math.sin(t * b.tSpd * 0.7) * 0.3);

          if (alpha < 0.01) continue;

          const yTop = H - flameH;
          const g = ctx.createLinearGradient(x, H, x, yTop);
            g.addColorStop(0,    `rgba(${b.c1}, ${alpha * 1.3})`);
            g.addColorStop(0.15, `rgba(${b.c1}, ${alpha})`);
            g.addColorStop(0.40, `rgba(${b.c2}, ${alpha * 0.8})`);
            g.addColorStop(0.60, `rgba(${b.c3}, ${alpha * 0.3})`);
            g.addColorStop(0.80, `rgba(${b.c4}, ${alpha * 0.08})`);
            g.addColorStop(1,    `rgba(${b.c4}, 0)`);

          ctx.fillStyle = g;
          ctx.fillRect(x, yTop, 2, flameH);
        }
      });
        
      // Ground glow
      const glow = ctx.createLinearGradient(0, H*0.72, 0, H);
      glow.addColorStop(0, 'rgba(0,180,120,0)');
      glow.addColorStop(1, 'rgba(0,120,90,0.16)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, H*0.72, W, H*0.28);

      t += 0.035;
      raf = requestAnimationFrame(draw);
    }
    draw();
  }

  // ── PARTICLES (slate theme) ──────────────────────────────────
  function startParticles() {
    resize();
    const W = canvas.width, H = canvas.height;
    const neonHues = [165, 175, 185, 195, 160, 200, 170];

    const pts = Array.from({length: 100}, () => ({
      x: Math.random()*W, y: Math.random()*H,
      vx: (Math.random()-0.5)*0.6, vy: (Math.random()-0.5)*0.6,
      r: Math.random()*2+0.5,
      hue: neonHues[Math.floor(Math.random()*neonHues.length)] + (Math.random()*12-6),
      pulse: Math.random()*Math.PI*2,
      pulseSpeed: Math.random()*0.04+0.01
    }));

    const streams = Array.from({length: 15}, () => ({
      x: Math.random()*W, y: Math.random()*H,
      speed: Math.random()*1.5+0.4,
      hue: neonHues[Math.floor(Math.random()*neonHues.length)],
      opacity: Math.random()*0.35+0.1
    }));

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#080c18';
      ctx.fillRect(0, 0, W, H);

      streams.forEach(s => {
        s.y += s.speed;
        if (s.y > H) { s.y = 0; s.x = Math.random()*W; }
        ctx.beginPath(); ctx.arc(s.x, s.y, 1, 0, Math.PI*2);
        ctx.fillStyle = `hsla(${s.hue},100%,70%,${s.opacity})`; ctx.fill();
      });

      pts.forEach(p => {
        p.x += p.vx; p.y += p.vy;
        p.pulse += p.pulseSpeed;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;

        const glowR = p.r + Math.sin(p.pulse)*0.8 + 1;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR*1.5);
        g.addColorStop(0, `hsla(${p.hue},100%,70%,0.5)`);
        g.addColorStop(1, `hsla(${p.hue},100%,60%,0)`);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, glowR*1.5, 0, Math.PI*2); ctx.fill();

        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
        ctx.fillStyle = `hsla(${p.hue},100%,88%,0.95)`; ctx.fill();
      });

      for (let i = 0; i < pts.length; i++) {
        for (let j = i+1; j < pts.length; j++) {
          const d = Math.hypot(pts[i].x-pts[j].x, pts[i].y-pts[j].y);
          if (d < 100) {
            const a = (1-d/100)*0.4;
            const h = (pts[i].hue+pts[j].hue)/2;
            ctx.strokeStyle = `hsla(${h},100%,65%,${a})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke();
          }
        }
      }

      raf = requestAnimationFrame(draw);
    }
    draw();
  }

  // ── MIST (mist theme, tsParticles) ───────────────────────────
  function startMist() {
    if (!window.tsParticles || !mistEl) return;

    // Show the container (CSS hides it by default)
    mistEl.style.display = 'block';

    // Create a child div for tsParticles to avoid changing mistEl's id
    const inner = document.createElement('div');
    inner.id = 'bg-mist-inner';
    inner.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
    mistEl.appendChild(inner);

    tsParticles.load('bg-mist-inner', {
      background: { color: 'transparent' },
      particles: {
        color: { value: ['#aaccff', '#c0d8f0', '#90b8e8', '#d0e4f8'] },
        move: {
          enable: true,
          speed: { min: 0.1, max: 0.5 },
          direction: 'none',
          random: true,
          straight: false,
          outModes: 'out'
        },
        number: { value: 35 },
        opacity: {
          value: { min: 0.15, max: 0.45 },
          random: true,
          animation: { enable: true, speed: { min: 0.1, max: 0.5 }, sync: false }
        },
        shape: { type: 'circle' },
        size: {
          value: { min: 2, max: 12 },
          random: true,
          animation: { enable: true, speed: { min: 0.2, max: 0.8 }, minimumValue: 1, sync: false }
        }
      }
    }).then(c => { mistInstance = c; });
  }

  // ── PUBLIC API ───────────────────────────────────────────────
  function init() {
    const theme = document.body.className.match(/theme-(\w+)/)?.[1];
    if (theme === currentTheme) return;
    currentTheme = theme;

    stop();

    if (!canvas || !ctx) return;
     // Blur только для авроры
    canvas.style.filter = theme === 'aurora' ? 'blur(6px)' : 'none';

    if      (theme === 'dark')   startCosmos();
    else if (theme === 'aurora') startAurora();
    else if (theme === 'slate')  startParticles();
    else if (theme === 'mist')   startMist();
  }

  window.addEventListener('resize', () => {
    if (currentTheme && currentTheme !== 'mist') {
      stop();
      currentTheme = null;
      init();
    }
  });

  return { init };

})();

// Auto-init on load
document.addEventListener('DOMContentLoaded', () => BG.init());