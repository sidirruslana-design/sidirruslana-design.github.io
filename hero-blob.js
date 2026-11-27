// Hero blob — stays in place while pieces of its edge bulge outward
// one after another (each grows out, then flows back into the body).
// Rendered with a small WebGL shader that warps the PNG in polar coordinates.
// If WebGL is unavailable (or reduced motion is on) the plain <img> stays visible.

(function () {
  const wrap = document.querySelector(".hero__blob-wrap");
  const img = wrap && wrap.querySelector(".hero__blob");
  const canvas = wrap && wrap.querySelector(".hero__blob-canvas");
  if (!wrap || !img || !canvas) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // ---- Tunables ---------------------------------------------------------
  const PAD = 0.25;         // canvas extends 25% beyond the image on each side (room to bulge)
  const LIFE = 2.8;         // seconds one bulge lives (grow out + flow back)
  const STAGGER = 1.4;      // a new bulge starts every 1.4s → two overlap, never all still
  const AMOUNT = 0.2;       // how far a bulge pushes out (fraction of radius)
  const WIDTH = 0.55;       // angular width of a bulge (radians, gaussian sigma)
  const GOLDEN = 2.39996;   // each next bulge appears at a well-spread new angle

  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return;

  const vsrc = `
    attribute vec2 pos;
    varying vec2 vUv;
    void main() { vUv = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }`;

  const fsrc = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tex;
    uniform float pad;
    uniform vec4 lobeA;   // x: angle, y: amplitude, z: width
    uniform vec4 lobeB;

    float bump(float a, vec4 l) {
      float d = a - l.x;
      d = mod(d + 3.14159265, 6.2831853) - 3.14159265; // wrap to [-pi, pi]
      return l.y * exp(-(d * d) / (2.0 * l.z * l.z));
    }

    void main() {
      // canvas uv -> centered coords in image space (image spans -0.5..0.5)
      vec2 p = (vUv - 0.5) * (1.0 + 2.0 * pad);
      p.y = -p.y;
      float r = length(p);
      float a = atan(p.y, p.x);
      float b = bump(a, lobeA) + bump(a, lobeB);
      // only the outer part stretches; the core stays put
      float k = 1.0 + b * smoothstep(0.08, 0.42, r);
      vec2 src = p / k + 0.5;
      if (src.x < 0.0 || src.x > 1.0 || src.y < 0.0 || src.y > 1.0) { gl_FragColor = vec4(0.0); return; }
      gl_FragColor = texture2D(tex, src);
    }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn("Blob shader failed, using static image:", e);
    return;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uPad = gl.getUniformLocation(prog, "pad");
  const uA = gl.getUniformLocation(prog, "lobeA");
  const uB = gl.getUniformLocation(prog, "lobeB");
  gl.uniform1f(uPad, PAD);

  // deterministic per-bulge variation (size / width)
  const rand = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

  function lobe(i, t) {
    if (i < 0) return [0, 0, WIDTH, 0];
    const phase = (t - i * STAGGER) / LIFE;            // 0..1 over its life
    if (phase <= 0 || phase >= 1) return [0, 0, WIDTH, 0];
    const ease = Math.pow(Math.sin(Math.PI * phase), 2); // out, then back
    const amp = AMOUNT * (0.7 + 0.6 * rand(i, 1)) * ease;
    const width = WIDTH * (0.75 + 0.5 * rand(i, 2));
    const angle = i * GOLDEN + 0.6 * (rand(i, 3) - 0.5);
    return [angle, amp, width, 0];
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  let start = 0;
  let running = true;

  function frame(now) {
    if (!running) return;
    if (!start) start = now;
    const t = (now - start) / 1000 + LIFE; // start mid-flow so it's alive immediately
    const i = Math.floor(t / STAGGER);
    resize();
    gl.uniform4fv(uA, lobe(i, t));
    gl.uniform4fv(uB, lobe(i - 1, t));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    requestAnimationFrame(frame);
  }

  function begin() {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } catch (e) {
      console.warn("Blob texture failed, using static image:", e);
      return;
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    wrap.classList.add("is-live"); // hides the <img>, shows the canvas
    requestAnimationFrame(frame);
  }

  // pause when the tab is hidden
  document.addEventListener("visibilitychange", () => {
    running = !document.hidden;
    if (running) requestAnimationFrame(frame);
  });

  if (img.complete && img.naturalWidth) begin();
  else img.addEventListener("load", begin, { once: true });
})();

// ---------------------------------------------------------------------------
// Flee: when the cursor (or a finger) comes close, the blob swims away from it,
// stretching along its motion like a liquid, then drifts back home when left alone.
// Works with or without WebGL (it only moves the wrapper).
(function () {
  const wrap = document.querySelector(".hero__blob-wrap");
  const hero = document.querySelector(".hero");
  if (!wrap || !hero) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // ---- Tunables ----
  const FLEE_RADIUS = 1.35;  // starts fleeing when cursor is within 1.35× blob radius of its centre
  const PUSH = 2600;         // how hard it pushes away (px/s²)
  const HOME_SPRING = 2.2;   // pull back towards the centre (1/s²)
  const DAMPING = 3.2;       // friction (1/s): higher = calmer
  const STRETCH = 0.00035;   // squash & stretch per px/s of speed
  const MAX_STRETCH = 0.22;

  let px = 0, py = 0;        // offset from home (px)
  let vx = 0, vy = 0;        // velocity (px/s)
  let cursor = null;         // {x, y} in viewport coords, or null
  let last = 0;
  let raf = 0;

  function onMove(e) { cursor = { x: e.clientX, y: e.clientY }; wake(); }
  function onLeave() { cursor = null; wake(); }

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);
  window.addEventListener("blur", onLeave);
  window.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") onLeave(); });

  function wake() { if (!raf) { last = 0; raf = requestAnimationFrame(step); } }

  function step(now) {
    raf = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.033) : 0.016;
    last = now;

    const h = hero.getBoundingClientRect();
    const radius = wrap.offsetWidth / 2;
    const homeX = h.left + h.width / 2;
    const homeY = h.top + h.height / 2;
    const cx = homeX + px;
    const cy = homeY + py;

    let ax = -px * HOME_SPRING;
    let ay = -py * HOME_SPRING;
    let near = false;

    if (cursor) {
      const dx = cx - cursor.x;
      const dy = cy - cursor.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const reach = radius * FLEE_RADIUS;
      if (dist < reach) {
        near = true;
        const f = PUSH * Math.pow(1 - dist / reach, 1.5) * 2.2;
        const nx = dx / dist, ny = dy / dist;
        ax += nx * f;
        ay += ny * f;
        // slide around the cursor towards home so it never gets cornered
        const side = Math.sign(nx * -py - ny * -px) || 1;
        ax += -ny * f * 0.45 * side;
        ay += nx * f * 0.45 * side;
        ax -= -px * HOME_SPRING; // while fleeing, don't fight back towards home
        ay -= -py * HOME_SPRING;
      }
    }

    vx += ax * dt;
    vy += ay * dt;
    const damp = Math.exp(-DAMPING * dt);
    vx *= damp;
    vy *= damp;
    px += vx * dt;
    py += vy * dt;

    // keep the blob inside the hero (a bit of it may peek past the edge)
    const maxX = h.width / 2 - radius * 0.6;
    const maxY = h.height / 2 - radius * 0.6;
    if (Math.abs(px) > maxX) { px = Math.sign(px) * maxX; vx *= -0.4; }
    if (Math.abs(py) > maxY) { py = Math.sign(py) * maxY; vy *= -0.4; }

    // liquid squash & stretch along the direction of travel
    const speed = Math.hypot(vx, vy);
    const s = Math.min(speed * STRETCH, MAX_STRETCH);
    const angle = Math.atan2(vy, vx) * 180 / Math.PI;
    wrap.style.transform =
      `translate(calc(-50% + ${px.toFixed(2)}px), calc(-50% + ${py.toFixed(2)}px)) ` +
      `rotate(${angle.toFixed(2)}deg) scale(${(1 + s).toFixed(4)}, ${(1 - s * 0.7).toFixed(4)}) rotate(${(-angle).toFixed(2)}deg)`;

    // sleep once it's back home and the cursor isn't close (pointermove wakes it)
    const resting = !near && Math.abs(px) < 0.3 && Math.abs(py) < 0.3 && speed < 2;
    if (resting) {
      px = py = vx = vy = 0;
      wrap.style.transform = "";
    } else {
      raf = requestAnimationFrame(step);
    }
  }
})();
