I have a project called "vijor" (from Serbian "vojoriti se" — to wave/flutter).
It is a realistic flag waving simulation in the browser using THREE.js r128 and 
Verlet cloth physics (Jakobsen position-based constraints).

Current files:
- flagwaver_fast.html  (single-file app, all JS inline)
- three.min.js         (THREE.js r128 local copy)

GOAL: refactor into a clean src/ structure with Vite, then implement 
"Phase 1 — feel right" physics improvements. Keep it lightweight — 
target 60fps on an average laptop, mobile acceptable.

─── STEP 1: project scaffold ───────────────────────────────────────────
Set up Vite project in this folder:
  - package.json with vite + three as dependencies
  - index.html (minimal shell, loads src/main.js)
  - vite.config.js (no framework, plain vanilla JS)
  - src/
      Cloth.js     ← physics: particles, Verlet integration, constraints
      Wind.js      ← force model: steady wind + turbulence + travelling wave
      Flag.js      ← THREE.js mesh, texture generation, ring visuals
      Scene.js     ← renderer, camera, lights, pole, ground, resize handler
      main.js      ← wires everything, UI controls (sliders, flag buttons)

Extract all logic from flagwaver_fast.html into those modules.
Current physics constants: COLS=18, ROWS=12, SUBSTEPS=8, CITERS=3.

─── STEP 2: aerodynamic drag ───────────────────────────────────────────
Replace the current uniform wind push with normal-based aerodynamic force.
Per simulation step, for each internal quad of the cloth mesh:
  1. Compute face normal from the two triangle vertices
  2. Dot product of face normal with wind direction vector
  3. Force magnitude = dot * windStrength (only positive — push, not pull)
  4. Distribute force equally to the quad's 4 vertices
  5. colFrac scaling stays — hoist edge still anchored

─── STEP 3: travelling wave wind ───────────────────────────────────────
Wind should feel like it travels from hoist to fly edge, not push 
everything at once. Implement a phase-delayed wind model in Wind.js:

  baseWind = steadyComponent + gustComponent
  
  steadyComponent: constant vector (direction + speed)
  
  gustComponent: low-frequency sine, period ~3-6s, amplitude ~30% of steady
  
  travellingWave: per-vertex phase offset based on column position
    phase = time * freq - colFrac * travelDelay
    where travelDelay ≈ 0.35 (tunable)
    
  turbulence: spatial noise based on vertex world position + time
    keep current approach but move into Wind.js

  Final per-vertex wind force:
    F = (steadyComponent + gustComponent) * sin(phase) * colFrac
      + turbulence * colFrac

─── STEP 4: adaptive substeps ──────────────────────────────────────────
In main.js animation loop, measure actual frame delta time.
Dynamically scale substep count:
  targetFrameMs = 16.7  (60fps)
  substeps = clamp(round(targetFrameMs / deltaMs * BASE_SUBSTEPS), 3, 12)
This keeps physics stable on slow devices without wasting CPU on fast ones.

─── STEP 5: air resistance damping ─────────────────────────────────────
Replace scalar damping (vel *= 0.987) with directional air resistance in Cloth.js:
  airResistance = 0.02
  dragForce = -velocity * airResistance * |velocity|  (quadratic drag)
  
Keep it cheap — approximate per vertex, no need for full fluid dynamics.
Clamp velocity magnitude to prevent instability.

─── CONSTRAINTS ────────────────────────────────────────────────────────
- No TypeScript, plain ES modules
- No build-time flag images — keep canvas-drawn flag textures from current code
- Keep all UI controls: wind speed, wind angle, gravity, stiffness, rings selector, flag buttons
- THREE.js imported from local three.min.js (not npm) to keep deploy simple —
  configure Vite to treat it as a local file alias or just copy to public/
- Single index.html output — user should be able to open dist/index.html directly
  without a server (set Vite base: './' )
- Target: ~250 vertices, substeps 4-10 adaptive, smooth at 60fps