(() => {
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;

  // Deterministic pseudo-random helper for consistent mountain & star placement
  function mulberry32(seed) {
    return function () {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const rand = mulberry32(4207);

  // Stars
  const stars = Array.from({ length: 90 }, () => ({
    x: rand() * W,
    y: rand() * (H * 0.48),
    r: 0.6 + rand() * 1.6,
    phase: rand() * Math.PI * 2,
    speed: 0.8 + rand() * 1.8,
  }));

  // Snowflakes
  const snowflakes = Array.from({ length: 75 }, () => ({
    x: rand() * W,
    y: rand() * H,
    r: 1 + rand() * 2.2,
    vy: 18 + rand() * 28,
    vx: 8 + rand() * 16,
    sway: rand() * Math.PI * 2,
    alpha: 0.25 + rand() * 0.55,
  }));

  // Spectral bands for the cable-sheave spectroscopes
  const spectralBands = [
    { name: "H-Alpha", wavelength: "656 nm", color: "#ef4444", glow: "rgba(239, 68, 68, 0.45)" },
    { name: "Sodium", wavelength: "589 nm", color: "#f59e0b", glow: "rgba(245, 158, 11, 0.45)" },
    { name: "Magnesium", wavelength: "517 nm", color: "#10b981", glow: "rgba(16, 185, 129, 0.45)" },
    { name: "H-Beta", wavelength: "486 nm", color: "#38bdf8", glow: "rgba(56, 189, 248, 0.45)" },
    { name: "H-Delta", wavelength: "410 nm", color: "#a855f7", glow: "rgba(168, 85, 247, 0.45)" },
  ];

  // Collision helpers
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function circleRectOverlap(cx, cy, r, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < r * r;
  }

  // Environment obstacles (ice/rock spires on stations)
  const obstacles = [
    { x: 14, y: 223, w: 16, h: 22 },
    { x: W - 30, y: 183, w: 16, h: 22 },
  ];

  // Level & game state (1: Guided Starter, 2: Advanced Challenge)
  let currentLevel = 1;
  let gameState = "menu"; // "menu" | "playing" | "won" | "lost"

  const mainMenuEl = document.getElementById("main-menu");
  const panelHowto = document.getElementById("panel-howto");
  const panelControls = document.getElementById("panel-controls");

  document.getElementById("btn-play").addEventListener("click", () => {
    mainMenuEl.classList.add("hidden");
    loadLevel(1);
  });
  document.getElementById("btn-howto").addEventListener("click", () => {
    panelHowto.classList.toggle("hidden");
    panelControls.classList.add("hidden");
  });
  document.getElementById("btn-controls").addEventListener("click", () => {
    panelControls.classList.toggle("hidden");
    panelHowto.classList.add("hidden");
  });
  document.getElementById("btn-restart").addEventListener("click", () => {
    mainMenuEl.classList.add("hidden");
    loadLevel(currentLevel);
  });

  // Crosswind system state
  const crosswind = {
    force: 0, // -1 (left) to +1 (right)
    streaks: Array.from({ length: 22 }, () => ({
      x: rand() * W,
      y: 80 + rand() * (H * 0.65),
      len: 40 + rand() * 70,
      speed: 220 + rand() * 240,
      alpha: 0.1 + rand() * 0.18,
    })),
  };

  function updateCrosswind(time) {
    // Level 1: calm breeze (0.25x); Level 2: stronger crosswind gusts (1.0x)
    const scale = currentLevel === 1 ? 0.25 : 1.0;
    crosswind.force = (Math.sin(time * 0.45) * 0.65 + Math.sin(time * 1.15) * 0.35) * scale;
  }

  // Spectrum matching & activation state
  let activationCount = 0;
  let platformDir = 1;
  let reversalFlash = 0;

  function evaluateSpectrumMatches() {
    let matchedCount = 0;
    for (const s of spectroscopes) {
      s.unlocked = s.bandIndex === s.targetBandIndex;
      if (s.unlocked) matchedCount++;
    }
    return matchedCount;
  }

  function registerActivation() {
    activationCount++;
    if (activationCount % 3 === 0) {
      platformDir *= -1;
      reversalFlash = 1;
    }
    evaluateSpectrumMatches();
  }

  // Interactive cable-sheave spectroscopes & paired elemental locks
  let spectroscopes = [];

  function loadLevel(levelNum) {
    currentLevel = levelNum;
    gameState = "playing";
    player.x = 46;
    player.y = 190;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.standingOn = null;
    player.facing = 1;
    interactPulse = 0;
    activationCount = 0;
    platformDir = 1;
    reversalFlash = 0;

    if (levelNum === 1) {
      platforms[2].rangeX = 90; platforms[2].speed = 0.9; platforms[2].conveyorSpeed = 45;
      platforms[3].rangeX = 80; platforms[3].speed = 0.8; platforms[3].conveyorSpeed = -50;
      platforms[4].rangeX = 90; platforms[4].speed = 1.0; platforms[4].conveyorSpeed = 50;

      spectroscopes = [
        { platformIndex: 0, offsetX: 95, offsetY: -26, bandIndex: 0, targetBandIndex: 3, targetAngle: 0, angle: 0, beam: 0.35, element: "He-Lock", linkedTo: -1 },
        { platformIndex: 3, offsetX: 75, offsetY: -26, bandIndex: 2, targetBandIndex: 1, targetAngle: 0, angle: 0, beam: 0.35, element: "Na-Lock", linkedTo: -1 },
        { platformIndex: 1, offsetX: 35, offsetY: -26, bandIndex: 3, targetBandIndex: 4, targetAngle: 0, angle: 0, beam: 0.35, element: "H-Lock", linkedTo: -1 },
      ];
    } else {
      platforms[2].rangeX = 125; platforms[2].speed = 1.35; platforms[2].conveyorSpeed = 75;
      platforms[3].rangeX = 110; platforms[3].speed = 1.15; platforms[3].conveyorSpeed = -85;
      platforms[4].rangeX = 120; platforms[4].speed = 1.45; platforms[4].conveyorSpeed = 80;

      spectroscopes = [
        { platformIndex: 0, offsetX: 95, offsetY: -26, bandIndex: 0, targetBandIndex: 3, targetAngle: 0, angle: 0, beam: 0.35, element: "He-Lock", linkedTo: 1 },
        { platformIndex: 2, offsetX: 70, offsetY: -26, bandIndex: 1, targetBandIndex: 2, targetAngle: 0, angle: 0, beam: 0.35, element: "Mg-Lock", linkedTo: 2 },
        { platformIndex: 3, offsetX: 75, offsetY: -26, bandIndex: 4, targetBandIndex: 1, targetAngle: 0, angle: 0, beam: 0.35, element: "Na-Lock", linkedTo: -1 },
        { platformIndex: 1, offsetX: 35, offsetY: -26, bandIndex: 2, targetBandIndex: 4, targetAngle: 0, angle: 0, beam: 0.35, element: "H-Lock", linkedTo: -1 },
      ];
    }
    evaluateSpectrumMatches();
  }

  function getSpectroscopePos(s) {
    const p = platforms[s.platformIndex];
    return { x: p.x + s.offsetX, y: p.y + s.offsetY };
  }

  function triggerSpectroscopeInteract() {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;
    let nearest = null;
    let minDist = 95;

    for (const s of spectroscopes) {
      const pos = getSpectroscopePos(s);
      const d = Math.hypot(px - pos.x, py - pos.y);
      if (d < minDist) {
        minDist = d;
        nearest = s;
      }
    }

    if (nearest) {
      if (nearest.bandIndex !== activeBandIndex) {
        nearest.bandIndex = activeBandIndex;
      } else {
        nearest.bandIndex = (nearest.bandIndex + 1) % spectralBands.length;
      }
      nearest.targetAngle += Math.PI / 3;
      nearest.beam = 1;
      if (nearest.linkedTo >= 0 && spectroscopes[nearest.linkedTo]) {
        const linked = spectroscopes[nearest.linkedTo];
        linked.bandIndex = (linked.bandIndex + 1) % spectralBands.length;
        linked.targetAngle += Math.PI / 3;
        linked.beam = 0.85;
      }
      registerActivation();
    }
  }

  // Active light band & mouse aiming state
  let activeBandIndex = 0;
  const mouse = { x: W * 0.5, y: H * 0.4, active: false, pulse: 0 };

  const bandSelectorEl = document.getElementById("band-selector");
  const bandButtons = spectralBands.map((band, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "band-btn" + (idx === activeBandIndex ? " active" : "");
    btn.innerHTML = `<span class="band-swatch" style="background:${band.color};box-shadow:0 0 8px ${band.color}"></span>[${idx + 1}] ${band.name}`;
    btn.addEventListener("click", () => selectBand(idx));
    bandSelectorEl.appendChild(btn);
    return btn;
  });

  function selectBand(idx) {
    activeBandIndex = idx;
    bandButtons.forEach((btn, i) => {
      btn.classList.toggle("active", i === activeBandIndex);
    });
  }

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * W;
    mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    mouse.active = true;
  });

  canvas.addEventListener("mousedown", (e) => {
    window.focus();
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * W;
    mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    mouse.active = true;
    mouse.pulse = 1;

    // If clicking near a spectroscope, tune it to the selected light band
    for (const s of spectroscopes) {
      const pos = getSpectroscopePos(s);
      if (Math.hypot(mouse.x - pos.x, mouse.y - pos.y) < 60) {
        s.bandIndex = activeBandIndex;
        s.targetAngle += Math.PI / 3;
        s.beam = 1;
        registerActivation();
        break;
      }
    }
  });

  // Input state
  const keys = { left: false, right: false, jump: false };
  let interactPulse = 0;

  function restartScene() {
    loadLevel(gameState === "won" ? 1 : currentLevel);
  }

  window.addEventListener("keydown", (e) => {
    if (
      gameState === "menu" &&
      (e.code === "KeyA" || e.code === "KeyD" || e.code === "ArrowLeft" || e.code === "ArrowRight" ||
       e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp")
    ) {
      mainMenuEl.classList.add("hidden");
      gameState = "playing";
    }
    if (e.code === "KeyA" || e.code === "ArrowLeft") keys.left = true;
    if (e.code === "KeyD" || e.code === "ArrowRight") keys.right = true;
    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
      keys.jump = true;
      e.preventDefault();
    }
    if ((e.code === "KeyE" || e.key === "e" || e.key === "E") && !e.repeat) {
      interactPulse = 1;
      triggerSpectroscopeInteract();
    }
    if (e.code === "KeyR" && !e.repeat) {
      restartScene();
    }
    if (e.code === "KeyN" && !e.repeat) {
      loadLevel(currentLevel === 1 ? 2 : 1);
    }
    if (e.code === "Escape" && !e.repeat) {
      const isHidden = mainMenuEl.classList.toggle("hidden");
      gameState = isHidden ? "playing" : "menu";
    }
    if (e.key >= "1" && e.key <= "5") {
      selectBand(Number(e.key) - 1);
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyA" || e.code === "ArrowLeft") keys.left = false;
    if (e.code === "KeyD" || e.code === "ArrowRight") keys.right = false;
    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") keys.jump = false;
  });

  // Platforms (static cliff stations + moving conveyor platforms)
  const platforms = [
    { x: 0, y: 245, w: 130, h: 18, type: "station", align: "left", dx: 0, dy: 0, conveyorSpeed: 0 },
    { x: W - 130, y: 205, w: 130, h: 18, type: "station", align: "right", dx: 0, dy: 0, conveyorSpeed: 0 },
    {
      x: 210, y: 300, w: 185, h: 16, type: "moving",
      baseX: 210, baseY: 300, rangeX: 70, rangeY: 10, speed: 0.7, phase: 0, dx: 0, dy: 0, conveyorSpeed: 35,
    },
    {
      x: 540, y: 275, w: 195, h: 16, type: "moving",
      baseX: 540, baseY: 275, rangeX: 60, rangeY: 12, speed: 0.6, phase: 1.8, dx: 0, dy: 0, conveyorSpeed: -35,
    },
    {
      x: 870, y: 245, w: 185, h: 16, type: "moving",
      baseX: 870, baseY: 245, rangeX: 70, rangeY: 10, speed: 0.75, phase: 3.4, dx: 0, dy: 0, conveyorSpeed: 35,
    },
  ];

  // Playable character
  const player = {
    x: 46,
    y: 190,
    w: 26,
    h: 40,
    vx: 0,
    vy: 0,
    speed: 260,
    accel: 1800,
    friction: 1600,
    jumpForce: -560,
    gravity: 1350,
    grounded: false,
    facing: 1,
    walkCycle: 0,
    standingOn: null,
  };

  // Animated clouds
  const clouds = Array.from({ length: 8 }, (_, i) => ({
    x: rand() * W,
    y: 70 + rand() * 170,
    scale: 0.7 + rand() * 0.85,
    speed: 10 + rand() * 14,
    alpha: 0.18 + (i % 3) * 0.08,
  }));

  // Drifting mist clouds
  const mists = Array.from({ length: 7 }, (_, i) => ({
    x: rand() * W,
    y: H * (0.48 + (i % 3) * 0.09),
    w: 260 + rand() * 240,
    h: 38 + rand() * 28,
    speed: 6 + rand() * 10,
    alpha: 0.08 + rand() * 0.08,
  }));

  // Cableway definitions (2 parallel tramway lines at different depths)
  const cableLines = [
    {
      y1: 215,
      y2: 175,
      sag: 48,
      color: "rgba(186, 210, 255, 0.45)",
      thickness: 1.8,
      swayAmp: 3.5,
      swayFreq: 0.9,
    },
    {
      y1: 265,
      y2: 225,
      sag: 62,
      color: "rgba(226, 232, 240, 0.78)",
      thickness: 2.6,
      swayAmp: 5.0,
      swayFreq: 1.15,
    },
  ];

  // Gondola cars
  const gondolas = [
    { lineIndex: 0, t: 0.22, speed: 0.032, dir: 1, scale: 0.72, accent: "#38bdf8", glow: "rgba(56, 189, 248, 0.45)" },
    { lineIndex: 0, t: 0.74, speed: 0.032, dir: -1, scale: 0.72, accent: "#a855f7", glow: "rgba(168, 85, 247, 0.45)" },
    { lineIndex: 1, t: 0.36, speed: 0.042, dir: 1, scale: 1.0, accent: "#f472b6", glow: "rgba(244, 114, 182, 0.5)" },
    { lineIndex: 1, t: 0.82, speed: 0.042, dir: -1, scale: 1.0, accent: "#34d399", glow: "rgba(52, 211, 153, 0.5)" },
  ];

  function getCablePoint(line, t, time) {
    const x = t * W;
    const baseLineY = line.y1 + (line.y2 - line.y1) * t;
    const catenary = Math.sin(t * Math.PI) * line.sag;
    const windSway =
      (Math.sin(time * line.swayFreq + t * 3.2) * line.swayAmp + crosswind.force * 12) *
      Math.sin(t * Math.PI);
    return { x, y: baseLineY + catenary + windSway };
  }

  function drawSky(time) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.75);
    skyGrad.addColorStop(0, "#090d24");
    skyGrad.addColorStop(0.32, "#1c1b4b");
    skyGrad.addColorStop(0.62, "#5b2a6e");
    skyGrad.addColorStop(0.85, "#c24b73");
    skyGrad.addColorStop(1, "#f59e6c");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Twinkling stars
    for (const s of stars) {
      const tw = 0.45 + 0.55 * Math.sin(time * s.speed + s.phase);
      ctx.fillStyle = `rgba(255, 255, 255, ${tw * 0.85})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing alpine sun / horizon halo
    const sunX = W * 0.68;
    const sunY = H * 0.46;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
    sunGlow.addColorStop(0, "rgba(255, 236, 179, 0.85)");
    sunGlow.addColorStop(0.22, "rgba(251, 146, 120, 0.45)");
    sunGlow.addColorStop(0.55, "rgba(192, 132, 252, 0.16)");
    sunGlow.addColorStop(1, "rgba(192, 132, 252, 0)");
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, W, H);

    // Colorful spectral aurora / light ribbons in the upper sky
    const ribbons = [
      { y: 110, amp: 24, color: "rgba(56, 189, 248, 0.14)", speed: 0.35 },
      { y: 145, amp: 30, color: "rgba(244, 114, 182, 0.12)", speed: -0.28 },
      { y: 175, amp: 20, color: "rgba(52, 211, 153, 0.10)", speed: 0.22 },
    ];
    for (const r of ribbons) {
      ctx.beginPath();
      ctx.moveTo(0, r.y);
      for (let x = 0; x <= W; x += 40) {
        const y = r.y + Math.sin(x * 0.005 + time * r.speed) * r.amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, r.y + 90);
      ctx.lineTo(0, r.y + 90);
      ctx.closePath();
      ctx.fillStyle = r.color;
      ctx.fill();
    }
  }

  function drawDistantHills() {
    // Far misty ridge
    ctx.beginPath();
    ctx.moveTo(0, H);
    const farPoints = [
      [0, 410], [140, 355], [290, 385], [450, 330], [620, 375],
      [790, 320], [960, 360], [1120, 335], [1280, 375],
    ];
    for (const [x, y] of farPoints) ctx.lineTo(x, y);
    ctx.lineTo(W, H);
    ctx.closePath();
    const farGrad = ctx.createLinearGradient(0, 320, 0, H);
    farGrad.addColorStop(0, "#43316b");
    farGrad.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = farGrad;
    ctx.fill();
  }

  function drawSnowyMountains() {
    const peaks = [
      { x1: -40, px: 170, py: 220, x2: 390, base: 560 },
      { x1: 240, px: 470, py: 185, x2: 710, base: 560 },
      { x1: 560, px: 820, py: 205, x2: 1060, base: 560 },
      { x1: 900, px: 1130, py: 230, x2: 1340, base: 560 },
    ];

    for (const m of peaks) {
      // Shadowed left face
      ctx.beginPath();
      ctx.moveTo(m.x1, m.base);
      ctx.lineTo(m.px, m.py);
      ctx.lineTo(m.px + 18, m.base);
      ctx.closePath();
      const leftGrad = ctx.createLinearGradient(m.x1, m.py, m.px, m.base);
      leftGrad.addColorStop(0, "#312e68");
      leftGrad.addColorStop(1, "#17193b");
      ctx.fillStyle = leftGrad;
      ctx.fill();

      // Sunlit right face
      ctx.beginPath();
      ctx.moveTo(m.px, m.py);
      ctx.lineTo(m.x2, m.base);
      ctx.lineTo(m.px + 18, m.base);
      ctx.closePath();
      const rightGrad = ctx.createLinearGradient(m.px, m.py, m.x2, m.base);
      rightGrad.addColorStop(0, "#7c4a8a");
      rightGrad.addColorStop(1, "#2a2757");
      ctx.fillStyle = rightGrad;
      ctx.fill();

      // Snow cap (left cool snow, right warm-lit snow)
      const snowDepth = 0.34;
      const lx = m.px + (m.x1 - m.px) * snowDepth;
      const ly = m.py + (m.base - m.py) * snowDepth;
      const rx = m.px + (m.x2 - m.px) * snowDepth;
      const ry = m.py + (m.base - m.py) * snowDepth;

      ctx.beginPath();
      ctx.moveTo(m.px, m.py);
      ctx.lineTo(lx, ly);
      ctx.lineTo(m.px - 18, ly + 16);
      ctx.lineTo(m.px + 8, ly - 4);
      ctx.closePath();
      ctx.fillStyle = "#cbd5e1";
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(m.px, m.py);
      ctx.lineTo(rx, ry);
      ctx.lineTo(m.px + 28, ry + 14);
      ctx.lineTo(m.px + 8, ly - 4);
      ctx.closePath();
      ctx.fillStyle = "#fde8e8";
      ctx.fill();
    }
  }

  function drawClouds(dt) {
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x - 160 * c.scale > W) c.x = -160 * c.scale;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = `rgba(241, 245, 255, ${c.alpha})`;

      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.arc(32, -8, 34, 0, Math.PI * 2);
      ctx.arc(68, -2, 26, 0, Math.PI * 2);
      ctx.arc(-30, 4, 22, 0, Math.PI * 2);
      ctx.arc(92, 6, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMist(dt) {
    for (const m of mists) {
      m.x += m.speed * dt;
      if (m.x - m.w > W) m.x = -m.w;
      const grad = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.w * 0.5);
      grad.addColorStop(0, `rgba(226, 232, 255, ${m.alpha})`);
      grad.addColorStop(1, "rgba(226, 232, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.w * 0.5, m.h, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawForegroundHills() {
    // Left and right alpine slopes framing the valley
    ctx.beginPath();
    ctx.moveTo(0, 470);
    ctx.quadraticCurveTo(260, 520, 520, 610);
    ctx.quadraticCurveTo(760, 660, 1020, 560);
    ctx.quadraticCurveTo(1160, 505, 1280, 465);
    ctx.lineTo(1280, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    const fgGrad = ctx.createLinearGradient(0, 460, 0, H);
    fgGrad.addColorStop(0, "#182449");
    fgGrad.addColorStop(1, "#090d1f");
    ctx.fillStyle = fgGrad;
    ctx.fill();

    // Snow-dusted pine silhouettes along the slopes
    const trees = [
      [45, 500, 36], [90, 515, 44], [140, 528, 34], [210, 550, 40],
      [270, 565, 32], [1040, 555, 38], [1100, 530, 46], [1165, 508, 40], [1225, 490, 48],
    ];
    for (const [tx, ty, th] of trees) {
      ctx.fillStyle = "#0f1b38";
      ctx.beginPath();
      ctx.moveTo(tx, ty - th);
      ctx.lineTo(tx - th * 0.36, ty);
      ctx.lineTo(tx + th * 0.36, ty);
      ctx.closePath();
      ctx.fill();

      // Snow highlight on tree tip
      ctx.fillStyle = "rgba(226, 232, 240, 0.55)";
      ctx.beginPath();
      ctx.moveTo(tx, ty - th);
      ctx.lineTo(tx - th * 0.14, ty - th * 0.55);
      ctx.lineTo(tx + th * 0.14, ty - th * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  function updatePlatforms(time) {
    for (const p of platforms) {
      if (p.type === "moving") {
        const prevX = p.x;
        const prevY = p.y;
        p.x = p.baseX + Math.sin(time * p.speed * platformDir + p.phase) * p.rangeX;
        p.y = p.baseY + Math.cos(time * p.speed * 0.8 * platformDir + p.phase) * p.rangeY;
        p.dx = p.x - prevX;
        p.dy = p.y - prevY;
      } else {
        p.dx = 0;
        p.dy = 0;
      }
    }
  }

  function updatePlayer(dt) {
    // Carry player with moving platform & conveyor belt
    if (player.grounded && player.standingOn) {
      player.x += player.standingOn.dx;
      player.y += player.standingOn.dy;
      if (player.standingOn.conveyorSpeed) {
        player.x += player.standingOn.conveyorSpeed * platformDir * dt;
      }
    }

    // Horizontal movement with smooth acceleration/friction
    const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (moveDir !== 0) {
      player.facing = moveDir;
      player.vx += moveDir * player.accel * dt;
      if (Math.abs(player.vx) > player.speed) {
        player.vx = moveDir * player.speed;
      }
    } else {
      if (Math.abs(player.vx) <= player.friction * dt) {
        player.vx = 0;
      } else {
        player.vx -= Math.sign(player.vx) * player.friction * dt;
      }
    }

    // Gentle crosswind effect on player movement & jumping
    const windPush = player.grounded ? 25 : 90;
    player.vx += crosswind.force * windPush * dt;

    // Jump
    if (keys.jump && player.grounded) {
      player.vy = player.jumpForce;
      player.grounded = false;
      player.standingOn = null;
    }

    // Gravity
    player.vy += player.gravity * dt;
    if (player.vy > 850) player.vy = 850;

    const prevBottom = player.y + player.h;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Screen horizontal bounds
    if (player.x < 0) {
      player.x = 0;
      player.vx = 0;
    }
    if (player.x + player.w > W) {
      player.x = W - player.w;
      player.vx = 0;
    }

    // Platform & conveyor collision detection (top-surface landing)
    player.grounded = false;
    player.standingOn = null;

    if (player.vy >= 0) {
      const currBottom = player.y + player.h;
      for (const p of platforms) {
        const withinX = player.x + player.w > p.x + 2 && player.x < p.x + p.w - 2;
        const crossedTop = prevBottom <= p.y + 8 && currBottom >= p.y;
        if (withinX && crossedTop) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.grounded = true;
          player.standingOn = p;
          break;
        }
      }

      // Gondola cabin roof collision (rideable gondolas)
      if (!player.grounded) {
        const timeNow = performance.now() / 1000;
        for (const g of gondolas) {
          const line = cableLines[g.lineIndex];
          const gp = getCablePoint(line, g.t, timeNow);
          const gw = 46 * g.scale;
          const gx = gp.x - gw / 2;
          const gy = gp.y + 26 * g.scale;
          const withinX = player.x + player.w > gx + 2 && player.x < gx + gw - 2;
          const crossedTop = prevBottom <= gy + 10 && currBottom >= gy;
          if (withinX && crossedTop) {
            player.y = gy - player.h;
            player.vy = 0;
            player.grounded = true;
            break;
          }
        }
      }
    }

    // Cable-sheave spectroscope housing collision (circle vs AABB)
    for (const s of spectroscopes) {
      const pos = getSpectroscopePos(s);
      if (circleRectOverlap(pos.x, pos.y, 12, player)) {
        const pushDir = player.x + player.w / 2 < pos.x ? -1 : 1;
        player.x += pushDir * 2.5;
        player.vx = pushDir * 90;
      }
    }

    // Environment obstacle collision (AABB knockback)
    for (const obs of obstacles) {
      if (rectsOverlap(player, obs)) {
        const pushDir = player.x + player.w / 2 < obs.x + obs.w / 2 ? -1 : 1;
        player.x += pushDir * 6;
        player.vx = pushDir * 140;
        player.vy = -180;
      }
    }

    // Lose state when falling outside the playable area
    if (player.y > H + 60) {
      gameState = "lost";
    }

    // Walk animation cycle
    if (player.grounded && Math.abs(player.vx) > 15) {
      player.walkCycle += Math.abs(player.vx) * dt * 0.06;
    } else {
      player.walkCycle = 0;
    }
  }

  function drawMetallicPlatforms(time) {
    for (const p of platforms) {
      if (p.type === "station") {
        // Support struts
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.align === "left" ? p.x + 20 : p.x + p.w - 20, p.y + 18);
        ctx.lineTo(p.align === "left" ? p.x + 10 : p.x + p.w - 10, p.y + 140);
        ctx.moveTo(p.align === "left" ? p.x + p.w - 20 : p.x + 20, p.y + 18);
        ctx.lineTo(p.align === "left" ? p.x + 65 : p.x + p.w - 65, p.y + 140);
        ctx.stroke();
      } else {
        // Glowing thruster / suspension under-glow for moving platforms
        const glow = ctx.createRadialGradient(p.x + p.w / 2, p.y + 16, 4, p.x + p.w / 2, p.y + 16, 52);
        glow.addColorStop(0, "rgba(56, 189, 248, 0.35)");
        glow.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + 16, 52, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main metallic deck
      const deckGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
      deckGrad.addColorStop(0, "#94a3b8");
      deckGrad.addColorStop(0.5, "#475569");
      deckGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 4);
      ctx.fill();

      // Animated conveyor belt chevrons on moving platforms
      if (p.conveyorSpeed) {
        const dir = Math.sign(p.conveyorSpeed * platformDir);
        const offset = ((time * Math.abs(p.conveyorSpeed) * dir) % 24 + 24) % 24;
        ctx.save();
        ctx.strokeStyle = dir > 0 ? "rgba(56, 189, 248, 0.85)" : "rgba(244, 114, 182, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let cx = p.x + 12 + offset; cx < p.x + p.w - 8; cx += 24) {
          ctx.moveTo(cx - 4 * dir, p.y + 4);
          ctx.lineTo(cx + 3 * dir, p.y + p.h / 2);
          ctx.lineTo(cx - 4 * dir, p.y + p.h - 4);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Metallic safety railing on stations
      if (p.type === "station") {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 16);
        ctx.lineTo(p.x + p.w, p.y - 16);
        for (let rx = p.x + 10; rx < p.x + p.w; rx += 22) {
          ctx.moveTo(rx, p.y);
          ctx.lineTo(rx, p.y - 16);
        }
        ctx.stroke();

        // Station beacon light
        const pulse = 0.6 + 0.4 * Math.sin(time * 3);
        const bx = p.align === "left" ? p.x + p.w - 14 : p.x + 14;
        ctx.fillStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.beginPath();
        ctx.arc(bx, p.y - 20, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawObstacles() {
    for (const obs of obstacles) {
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(obs.x + obs.w / 2, obs.y);
      ctx.lineTo(obs.x + obs.w, obs.y + obs.h);
      ctx.lineTo(obs.x, obs.y + obs.h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawSpectroscopes(dt) {
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    for (const s of spectroscopes) {
      s.angle += (s.targetAngle - s.angle) * Math.min(1, dt * 8);
      if (s.beam > 0.35) {
        s.beam = Math.max(0.35, s.beam - dt * 0.4);
      }

      const pos = getSpectroscopePos(s);
      const band = spectralBands[s.bandIndex];

      // Glowing spectral light beam + rainbow light dispersion fan
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const beamGrad = ctx.createLinearGradient(pos.x, pos.y, pos.x + 160, pos.y - 100);
      beamGrad.addColorStop(0, band.glow);
      beamGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + 160, pos.y - 125);
      ctx.lineTo(pos.x + 180, pos.y - 45);
      ctx.closePath();
      ctx.globalAlpha = s.beam;
      ctx.fill();

      // Rainbow dispersion rays fanning out from prism
      for (let rIdx = 0; rIdx < spectralBands.length; rIdx++) {
        const rBand = spectralBands[rIdx];
        const rayAngle = -0.85 + rIdx * 0.14;
        const rayLen = 110 + s.beam * 55;
        ctx.strokeStyle = rBand.color;
        ctx.lineWidth = rIdx === s.bandIndex ? 2.6 : 1.2;
        ctx.globalAlpha = rIdx === s.bandIndex ? s.beam * 0.85 : s.beam * 0.32;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        ctx.lineTo(pos.x + Math.cos(rayAngle) * rayLen, pos.y + Math.sin(rayAngle) * rayLen);
        ctx.stroke();
      }
      ctx.restore();

      // Sheave housing & prism wheel
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(s.angle);

      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();

      // Prism core
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(8, 6);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Interaction prompt & auto-match when player is nearby with the matching band
      const dist = Math.hypot(px - pos.x, py - pos.y);
      if (dist < 95 && activeBandIndex === s.targetBandIndex && s.bandIndex !== s.targetBandIndex) {
        s.bandIndex = activeBandIndex;
        s.targetAngle += Math.PI / 3;
        s.beam = 1;
        registerActivation();
      }
      if (dist < 95) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.beginPath();
        ctx.roundRect(pos.x - 52, pos.y - 42, 104, 20, 6);
        ctx.fill();
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "600 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`[E] ${band.name} (${band.wavelength})`, pos.x, pos.y - 28);
      }

      // Elemental Lock with absorption-line pattern above each spectroscope
      const targetBand = spectralBands[s.targetBandIndex];
      const unlocked = s.bandIndex === s.targetBandIndex;
      const lockX = pos.x - 24;
      const lockY = pos.y - 72;

      ctx.save();
      ctx.fillStyle = unlocked ? "rgba(16, 185, 129, 0.22)" : "rgba(15, 23, 42, 0.85)";
      ctx.strokeStyle = unlocked ? "#34d399" : targetBand.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(lockX, lockY, 48, 22, 5);
      ctx.fill();
      ctx.stroke();

      // Absorption-line spectrum bar
      ctx.fillStyle = "#090d1f";
      ctx.fillRect(lockX + 5, lockY + 12, 38, 6);
      ctx.fillStyle = targetBand.color;
      ctx.fillRect(lockX + 5 + s.targetBandIndex * 7, lockY + 12, 4, 6);

      // Lock label
      ctx.fillStyle = unlocked ? "#6ee7b7" : "#e2e8f0";
      ctx.font = "600 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(unlocked ? "UNLOCKED" : s.element, pos.x, lockY + 9);

      // Sparkling particles around unlocked elemental locks
      if (unlocked) {
        const tNow = performance.now() / 1000;
        for (let sp = 0; sp < 4; sp++) {
          const ang = tNow * 2.4 + sp * (Math.PI / 2);
          const sx = pos.x + Math.cos(ang) * 26;
          const sy = lockY + 11 + Math.sin(ang) * 12;
          const tw = 0.5 + 0.5 * Math.sin(tNow * 6 + sp);
          ctx.fillStyle = `rgba(110, 231, 183, ${tw})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Draw interconnected spectroscope link lines
    for (const s of spectroscopes) {
      if (s.linkedTo >= 0 && spectroscopes[s.linkedTo]) {
        const p1 = getSpectroscopePos(s);
        const p2 = getSpectroscopePos(spectroscopes[s.linkedTo]);
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = "rgba(168, 85, 247, 0.55)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Unified HUD Interface: Level, Activation Count, Remaining Locks, Selected Band, Wind Strength
    const matchedCount = evaluateSpectrumMatches();
    const remainingLocks = spectroscopes.length - matchedCount;
    const activeBand = spectralBands[activeBandIndex];
    const cyclePos = activationCount % 3;
    const pips = [0, 1, 2].map((i) => (i < cyclePos ? "●" : "○")).join("");
    const dirLabel = platformDir > 0 ? "FWD" : "REV";

    ctx.save();
    ctx.fillStyle = reversalFlash > 0 ? "rgba(244, 114, 182, 0.28)" : "rgba(10, 14, 28, 0.78)";
    ctx.strokeStyle = reversalFlash > 0 ? "#f472b6" : "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(16, 52, 540, 28, 999);
    ctx.fill();
    ctx.stroke();

    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#bae6fd";
    ctx.fillText(`LVL ${currentLevel}`, 28, 70);

    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`|  Acts: ${activationCount} [${pips}] ${dirLabel}`, 68, 70);

    ctx.fillStyle = remainingLocks === 0 ? "#6ee7b7" : "#fde68a";
    ctx.fillText(`|  Remaining Locks: ${remainingLocks}`, 225, 70);

    // Selected spectral band swatch + name
    ctx.fillStyle = activeBand.color;
    ctx.beginPath();
    ctx.arc(376, 66, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(`${activeBand.name}`, 386, 70);
    ctx.restore();

    if (reversalFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(244, 114, 182, ${reversalFlash})`;
      ctx.font = "700 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("3RD ACTIVATION — CONVEYORS REVERSED!", W / 2, 102);
      ctx.restore();
    }

    // Level Guided / Challenge Instructions
    let guideText = "";
    if (currentLevel === 1) {
      guideText = "Level 1: Walk to He-Lock (A/D) and press [E] or click to match H-Beta (Cyan).";
      if (spectroscopes[0].unlocked && matchedCount < spectroscopes.length) {
        guideText = "Great! Jump across the conveyor platforms (Space) to match Na-Lock & H-Lock.";
      }
      if (matchedCount === spectroscopes.length) {
        guideText = "Level 1 Complete! Press [N] for Level 2 (Advanced) or [R] to replay.";
      }
    } else {
      guideText = "Level 2 (Advanced): Strong crosswind & linked spectroscopes! Match all 4 locks.";
      if (matchedCount === spectroscopes.length) {
        guideText = "Level 2 Complete! Master of the Gondola Spectroscope! Press [R] or [N].";
      }
    }

    ctx.save();
    ctx.fillStyle = "rgba(10, 14, 28, 0.78)";
    ctx.strokeStyle = matchedCount === spectroscopes.length ? "#34d399" : "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 270, H - 72, 540, 26, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = matchedCount === spectroscopes.length ? "#6ee7b7" : "#e0f2fe";
    ctx.font = "600 11.5px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(guideText, W / 2, H - 55);
    ctx.restore();

    // Victory banner when all elemental locks are unlocked
    if (matchedCount === spectroscopes.length) {
      ctx.save();
      ctx.fillStyle = "rgba(16, 185, 129, 0.2)";
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 165, 56, 330, 32, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ecfdf5";
      ctx.font = "700 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ALL ELEMENTAL LOCKS UNLOCKED!", W / 2, 77);
      ctx.restore();
    }
  }

  function drawPlayerLightBeam() {
    if (!mouse.active) return;
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2 - 4;
    const band = spectralBands[activeBandIndex];
    const angle = Math.atan2(mouse.y - py, mouse.x - px);
    const len = 190 + mouse.pulse * 70;
    const spread = 0.14;

    ctx.save();
    const grad = ctx.createLinearGradient(px, py, px + Math.cos(angle) * len, py + Math.sin(angle) * len);
    grad.addColorStop(0, band.glow);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.42 + mouse.pulse * 0.45;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(angle - spread) * len, py + Math.sin(angle - spread) * len);
    ctx.lineTo(px + Math.cos(angle + spread) * len, py + Math.sin(angle + spread) * len);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const cx = player.x + player.w / 2;
    const cy = player.y + player.h / 2;
    const legSwing = player.grounded ? Math.sin(player.walkCycle) * 5 : 4;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(player.facing, 1);

    // Legs
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, 8);
    ctx.lineTo(-4 - legSwing, 19);
    ctx.moveTo(4, 8);
    ctx.lineTo(4 + legSwing, 19);
    ctx.stroke();

    // Spectroscope backpack
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.roundRect(-14, -7, 7, 16, 3);
    ctx.fill();
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(-10.5, -2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Torso (alpine suit)
    ctx.fillStyle = "#0ea5e9";
    ctx.beginPath();
    ctx.roundRect(-8, -9, 16, 19, 5);
    ctx.fill();

    // Head & helmet
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(0, -14, 8, 0, Math.PI * 2);
    ctx.fill();

    // Glowing visor
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.roundRect(1, -17, 7, 5, 2);
    ctx.fill();

    ctx.restore();

    // Spectroscope interaction pulse ring when pressing E
    if (interactPulse > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${interactPulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + (1 - interactPulse) * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPylon(x, topY, baseY, time) {
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - 18, baseY);
    ctx.lineTo(x - 6, topY);
    ctx.lineTo(x + 6, topY);
    ctx.lineTo(x + 18, baseY);
    ctx.stroke();

    // Crossbar
    ctx.beginPath();
    ctx.moveTo(x - 22, topY + 6);
    ctx.lineTo(x + 22, topY + 6);
    ctx.stroke();

    // Rotating sheave wheel
    ctx.save();
    ctx.translate(x, topY + 6);
    ctx.rotate(time * 1.4);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.moveTo(0, -9);
    ctx.lineTo(0, 9);
    ctx.stroke();
    ctx.restore();
  }

  function drawCables(time) {
    for (const line of cableLines) {
      ctx.beginPath();
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = getCablePoint(line, t, time);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.thickness;
      ctx.stroke();
    }
  }

  function drawGondola(g, time) {
    const line = cableLines[g.lineIndex];
    const p = getCablePoint(line, g.t, time);
    const swayAngle = Math.sin(time * 1.6 + g.t * 5) * 0.045;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(g.scale, g.scale);
    ctx.rotate(swayAngle);

    // Cable grip & hanger arm
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(-6, -4, 12, 7);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(0, 26);
    ctx.stroke();

    // Soft colorful under-glow
    const glow = ctx.createRadialGradient(0, 46, 4, 0, 46, 46);
    glow.addColorStop(0, g.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 46, 46, 0, Math.PI * 2);
    ctx.fill();

    // Cabin body
    const cw = 46;
    const ch = 34;
    const cx = -cw / 2;
    const cy = 26;

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = g.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 8);
    ctx.fill();
    ctx.stroke();

    // Illuminated windows
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.roundRect(cx + 6, cy + 6, 14, 14, 3);
    ctx.roundRect(cx + 26, cy + 6, 14, 14, 3);
    ctx.fill();

    // Accent beacon on roof
    ctx.fillStyle = g.accent;
    ctx.beginPath();
    ctx.arc(0, cy - 2, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCrosswind(dt) {
    const dir = crosswind.force >= 0 ? 1 : -1;
    const strength = Math.abs(crosswind.force);

    ctx.save();
    for (const st of crosswind.streaks) {
      st.x += dir * st.speed * (0.4 + strength * 0.9) * dt;
      if (st.x > W + 100) st.x = -100;
      if (st.x < -100) st.x = W + 100;

      ctx.strokeStyle = `rgba(186, 230, 253, ${st.alpha * (0.35 + strength * 0.65)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x + dir * st.len * (0.5 + strength * 0.7), st.y + 4);
      ctx.stroke();
    }
    ctx.restore();

    // Wind indicator pill
    ctx.save();
    ctx.fillStyle = "rgba(10, 14, 28, 0.72)";
    ctx.strokeStyle = strength > 0.65 ? "rgba(251, 191, 36, 0.65)" : "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(568, 52, 128, 28, 999);
    ctx.fill();
    ctx.stroke();

    const arrow = dir > 0 ? "→" : "←";
    const pct = Math.round(strength * 100);
    ctx.fillStyle = strength > 0.65 ? "#fde68a" : "#bae6fd";
    ctx.font = "600 11px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`Wind: ${arrow} ${pct}%`, 582, 70);
    ctx.restore();
  }

  function drawSnow(dt) {
    for (const f of snowflakes) {
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(f.sway + f.y * 0.02) * 10) * dt;
      if (f.y > H) {
        f.y = -5;
        f.x = rand() * W;
      }
      if (f.x > W) f.x = 0;
      ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let lastTime = performance.now();

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const time = now / 1000;

    // Update platforms, player, and gondolas
    if (interactPulse > 0) {
      interactPulse = Math.max(0, interactPulse - dt * 2.4);
    }
    if (mouse.pulse > 0) {
      mouse.pulse = Math.max(0, mouse.pulse - dt * 2.8);
    }
    if (reversalFlash > 0) {
      reversalFlash = Math.max(0, reversalFlash - dt * 1.1);
    }
    updateCrosswind(time);
    updatePlatforms(time);
    if (gameState === "playing") {
      updatePlayer(dt);
    }
    for (const g of gondolas) {
      g.t += g.speed * g.dir * dt;
      if (g.t > 1.06) g.t = -0.06;
      if (g.t < -0.06) g.t = 1.06;
    }

    drawSky(time);
    drawClouds(dt);
    drawDistantHills();
    drawSnowyMountains();
    drawMist(dt);
    drawForegroundHills();
    drawMetallicPlatforms(time);
    drawObstacles();
    drawSpectroscopes(dt);
    drawPlayerLightBeam();
    drawPlayer();

    // Support pylons
    drawPylon(85, 205, 485, time);
    drawPylon(1195, 165, 475, time);

    drawCables(time);

    // Draw far gondolas first, then near gondolas
    for (const g of gondolas) {
      if (g.lineIndex === 0) drawGondola(g, time);
    }
    for (const g of gondolas) {
      if (g.lineIndex === 1) drawGondola(g, time);
    }

    drawSnow(dt);
    drawCrosswind(dt);

    // Check win condition (completing both levels)
    if (gameState === "playing" && currentLevel === 2 && matchedCount === spectroscopes.length) {
      gameState = "won";
    }

    // Victory & Failure overlay screens
    if (gameState === "won" || gameState === "lost") {
      ctx.save();
      ctx.fillStyle = "rgba(7, 9, 19, 0.76)";
      ctx.fillRect(0, 0, W, H);

      const isWin = gameState === "won";
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.strokeStyle = isWin ? "#34d399" : "#f87171";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 250, H / 2 - 90, 500, 180, 16);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = isWin ? "#6ee7b7" : "#fca5a5";
      ctx.font = "800 26px Segoe UI, sans-serif";
      ctx.fillText(isWin ? "VICTORY!" : "GAME OVER", W / 2, H / 2 - 34);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "500 14px Segoe UI, sans-serif";
      ctx.fillText(
        isWin
          ? "You mastered the Gondola Spectroscope across both levels!"
          : "You fell outside the playable tramway area.",
        W / 2,
        H / 2 + 4
      );

      ctx.fillStyle = "#bae6fd";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.fillText(isWin ? "Press [R] to Play Again" : "Press [R] to Retry Level", W / 2, H / 2 + 48);
      ctx.restore();
    }

    loadLevel(1);
  gameState = "menu";
  requestAnimationFrame(frame);
  }

  loadLevel(1);
  gameState = "menu";
  requestAnimationFrame(frame);
})();
