import React, { useEffect, useRef } from 'react';
import Matter from 'matter-js';
import {
  DROP_COOLDOWN_MS,
  OVERFLOW_GRACE_MS,
  OVERFLOW_LINE_Y,
  PHYSICS_WALL_DEPTH,
  SETTLE_GRACE_MS,
  SPAWN_Y,
  SPHERE_TIERS,
  WALL_THICKNESS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';
import { soundEngine } from './audio';

interface SphereMeta {
  tier: number;
  spawnedAt: number;
  merging: boolean;
  popProgress: number;
}

interface RippleEffect {
  x: number;
  y: number;
  startRadius: number;
  maxRadius: number;
  color: string;
  initialAlpha: number;
  elapsedMs: number;
  durationMs: number;
  lineWidth: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface ScorePopup {
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
}

interface PhysicsCanvasProps {
  gameKey: number;
  currentTier: number;
  isGameOver: boolean;
  onScoreAdd: (points: number) => void;
  onCombo: (comboCount: number, bonusPoints: number) => void;
  onSphereDropped: () => void;
  onCanvasInteract?: () => void;
  onGameOver: () => void;
}

export const PhysicsCanvas: React.FC<PhysicsCanvasProps> = ({
  gameKey,
  currentTier,
  isGameOver,
  onScoreAdd,
  onCombo,
  onSphereDropped,
  onCanvasInteract,
  onGameOver,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Latest React callbacks/state accessible inside RAF without restarting engine
  const currentTierRef = useRef(currentTier);
  const isGameOverRef = useRef(isGameOver);
  const onScoreAddRef = useRef(onScoreAdd);
  const onComboRef = useRef(onCombo);
  const onSphereDroppedRef = useRef(onSphereDropped);
  const onCanvasInteractRef = useRef(onCanvasInteract);
  const onGameOverRef = useRef(onGameOver);

  currentTierRef.current = currentTier;
  isGameOverRef.current = isGameOver;
  onScoreAddRef.current = onScoreAdd;
  onComboRef.current = onCombo;
  onSphereDroppedRef.current = onSphereDropped;
  onCanvasInteractRef.current = onCanvasInteract;
  onGameOverRef.current = onGameOver;

  // Mutable simulation state
  const aimXRef = useRef(WORLD_WIDTH / 2);
  const lastDropAtRef = useRef(0);
  const isPointerActiveRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const metaMapRef = useRef<Map<number, SphereMeta>>(new Map());
  const ripplesRef = useRef<RippleEffect[]>([]);
  const particlesRef = useRef<BurstParticle[]>([]);
  const popupsRef = useRef<ScorePopup[]>([]);

  const clampAimX = (x: number, tierIndex: number): number => {
    const r = SPHERE_TIERS[tierIndex]?.radius ?? 16;
    const minX = WALL_THICKNESS + r + 2;
    const maxX = WORLD_WIDTH - WALL_THICKNESS - r - 2;
    return Math.max(minX, Math.min(maxX, x));
  };

  // Re-clamp aim when currentTier changes (e.g. a wider sphere spawns near wall)
  useEffect(() => {
    aimXRef.current = clampAimX(aimXRef.current, currentTier);
  }, [currentTier]);

  const spawnPhysicsSphere = (
    world: Matter.World,
    x: number,
    y: number,
    tierIndex: number,
    initialPopProgress = 1,
    initialVy = 0
  ) => {
    const spec = SPHERE_TIERS[tierIndex];
    const body = Matter.Bodies.circle(x, y, spec.radius, {
      restitution: 0.18,
      friction: 0.15,
      frictionAir: 0.01,
      density: 0.0025,
      slop: 0.01,
      label: 'sphere',
    });

    Matter.Body.setVelocity(body, { x: 0, y: initialVy });
    Matter.Body.setAngularVelocity(body, 0);

    metaMapRef.current.set(body.id, {
      tier: tierIndex,
      spawnedAt: performance.now(),
      merging: false,
      popProgress: initialPopProgress,
    });

    Matter.Composite.add(world, body);
    return body;
  };

  const dropCurrentSphere = () => {
    if (isGameOverRef.current || !engineRef.current) return;
    onCanvasInteractRef.current?.();
    const now = performance.now();
    if (now - lastDropAtRef.current < DROP_COOLDOWN_MS) return;

    const tierIndex = currentTierRef.current;
    const x = clampAimX(aimXRef.current, tierIndex);
    lastDropAtRef.current = now;

    spawnPhysicsSphere(engineRef.current.world, x, SPAWN_Y, tierIndex, 1, 0.6);
    soundEngine.playDrop();
    onSphereDroppedRef.current();
  };

  // Initialize and run Matter.js world per gameKey
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const engine = Matter.Engine.create({
      gravity: { x: 0, y: 1.05, scale: 0.001 },
      positionIterations: 10,
      velocityIterations: 8,
    });
    engineRef.current = engine;

    const metaMap = new Map<number, SphereMeta>();
    metaMapRef.current = metaMap;
    ripplesRef.current = [];
    particlesRef.current = [];
    popupsRef.current = [];
    aimXRef.current = WORLD_WIDTH / 2;
    lastDropAtRef.current = 0;

    // Solid left, right, and bottom physics walls
    const wallOptions: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      friction: 0.16,
      restitution: 0.16,
      label: 'wall',
    };

    const leftWall = Matter.Bodies.rectangle(
      WALL_THICKNESS - PHYSICS_WALL_DEPTH / 2,
      WORLD_HEIGHT / 2,
      PHYSICS_WALL_DEPTH,
      WORLD_HEIGHT * 2,
      wallOptions
    );

    const rightWall = Matter.Bodies.rectangle(
      WORLD_WIDTH - WALL_THICKNESS + PHYSICS_WALL_DEPTH / 2,
      WORLD_HEIGHT / 2,
      PHYSICS_WALL_DEPTH,
      WORLD_HEIGHT * 2,
      wallOptions
    );

    const bottomWall = Matter.Bodies.rectangle(
      WORLD_WIDTH / 2,
      WORLD_HEIGHT - WALL_THICKNESS + PHYSICS_WALL_DEPTH / 2,
      WORLD_WIDTH + PHYSICS_WALL_DEPTH * 2,
      PHYSICS_WALL_DEPTH,
      wallOptions
    );

    Matter.Composite.add(engine.world, [leftWall, rightWall, bottomWall]);

    // Queue merges during collision detection, apply cleanly after step
    const pendingMerges: Array<[Matter.Body, Matter.Body]> = [];
    const queuedIds = new Set<number>();

    const handleCollisionStart = (event: Matter.IEventCollision<Matter.Engine>) => {
      if (isGameOverRef.current) return;

      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        if (bodyA.label !== 'sphere' || bodyB.label !== 'sphere') continue;
        if (queuedIds.has(bodyA.id) || queuedIds.has(bodyB.id)) continue;

        const metaA = metaMap.get(bodyA.id);
        const metaB = metaMap.get(bodyB.id);
        if (!metaA || !metaB) continue;
        if (metaA.merging || metaB.merging) continue;

        if (metaA.tier === metaB.tier) {
          queuedIds.add(bodyA.id);
          queuedIds.add(bodyB.id);
          pendingMerges.push([bodyA, bodyB]);
        }
      }
    };

    Matter.Events.on(engine, 'collisionStart', handleCollisionStart);

    // High-DPI canvas sizing (cap DPR at 2 so iOS Safari CoreText renders large emojis reliably)
    const syncCanvasResolution = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = WORLD_WIDTH * dpr;
      canvas.height = WORLD_HEIGHT * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncCanvasResolution();
    window.addEventListener('resize', syncCanvasResolution);

    let animationFrameId = 0;
    let lastFrameTime = performance.now();
    let accumulator = 0;
    let overflowElapsedMs = 0;
    let gameOverTriggered = false;
    let lastMergeAt = 0;
    let comboCount = 0;
    const COMBO_WINDOW_MS = 1500;
    const FIXED_STEP = 1000 / 60;

    const processMerges = (now: number) => {
      if (pendingMerges.length === 0) return;

      while (pendingMerges.length > 0) {
        const pair = pendingMerges.shift();
        if (!pair) continue;
        const [bodyA, bodyB] = pair;
        queuedIds.delete(bodyA.id);
        queuedIds.delete(bodyB.id);

        const metaA = metaMap.get(bodyA.id);
        const metaB = metaMap.get(bodyB.id);
        if (!metaA || !metaB || metaA.merging || metaB.merging) continue;

        metaA.merging = true;
        metaB.merging = true;

        const tier = metaA.tier;
        const midX = (bodyA.position.x + bodyB.position.x) / 2;
        const midY = (bodyA.position.y + bodyB.position.y) / 2;

        Matter.Composite.remove(engine.world, bodyA);
        Matter.Composite.remove(engine.world, bodyB);
        metaMap.delete(bodyA.id);
        metaMap.delete(bodyB.id);

        // Track combo within 1.5s window
        if (lastMergeAt > 0 && now - lastMergeAt <= COMBO_WINDOW_MS) {
          comboCount += 1;
        } else {
          comboCount = 1;
        }
        lastMergeAt = now;

        const comboBonus = comboCount >= 2 ? comboCount * 5 : 0;
        if (comboCount >= 2) {
          onComboRef.current(comboCount, comboBonus);
        }

        if (tier < SPHERE_TIERS.length - 1) {
          const nextTier = tier + 1;
          const nextSpec = SPHERE_TIERS[nextTier];
          const clampedX = Math.max(
            WALL_THICKNESS + nextSpec.radius,
            Math.min(WORLD_WIDTH - WALL_THICKNESS - nextSpec.radius, midX)
          );
          const clampedY = Math.min(
            WORLD_HEIGHT - WALL_THICKNESS - nextSpec.radius,
            midY
          );

          // Spawn at full physics radius with tiny upward nudge and visual-only scale-in
          spawnPhysicsSphere(engine.world, clampedX, clampedY, nextTier, 0, -0.35);

          // Concentric expanding ring ripple in the orb's color (~300ms)
          ripplesRef.current.push(
            {
              x: clampedX,
              y: clampedY,
              startRadius: nextSpec.radius * 0.78,
              maxRadius: nextSpec.radius * 1.58,
              color: nextSpec.stroke,
              initialAlpha: 0.55,
              elapsedMs: 0,
              durationMs: 300,
              lineWidth: 2,
            },
            {
              x: clampedX,
              y: clampedY,
              startRadius: nextSpec.radius * 0.52,
              maxRadius: nextSpec.radius * 1.24,
              color: nextSpec.stroke,
              initialAlpha: 0.38,
              elapsedMs: 0,
              durationMs: 280,
              lineWidth: 1.4,
            }
          );

          // Matching pastel burst particles
          const palette = [nextSpec.fill, nextSpec.stroke, nextSpec.fillLight];
          const count = 8;
          for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
            const speed = 0.085 + Math.random() * 0.06;
            particlesRef.current.push({
              x: clampedX + Math.cos(angle) * (nextSpec.radius * 0.35),
              y: clampedY + Math.sin(angle) * (nextSpec.radius * 0.35),
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed - 0.02,
              radius: 2.6 + (i % 3) * 0.9,
              color: palette[i % palette.length],
              alpha: 0.85,
            });
          }

          const totalPoints = nextSpec.points + comboBonus;
          popupsRef.current.push({
            x: clampedX,
            y: clampedY - nextSpec.radius * 0.4,
            text: `+${totalPoints}`,
            color: '#56524A',
            alpha: 0.9,
          });

          onScoreAddRef.current(totalPoints);
          soundEngine.playMerge(nextTier, comboCount);
        } else {
          // Two Tier 10 (🍉) items collide: pop both for big bonus points
          const baseRadius = SPHERE_TIERS[tier].radius;
          ripplesRef.current.push(
            {
              x: midX,
              y: midY,
              startRadius: baseRadius * 0.45,
              maxRadius: baseRadius * 1.85,
              color: '#96CCB4',
              initialAlpha: 0.7,
              elapsedMs: 0,
              durationMs: 320,
              lineWidth: 2.2,
            },
            {
              x: midX,
              y: midY,
              startRadius: baseRadius * 0.22,
              maxRadius: baseRadius * 1.38,
              color: '#E3CD83',
              initialAlpha: 0.65,
              elapsedMs: 0,
              durationMs: 290,
              lineWidth: 1.6,
            }
          );

          const sparkColors = ['#96CCB4', '#E6B2B9', '#E3CD83', '#D5EDE2'];
          for (let i = 0; i < 14; i++) {
            const angle = (Math.PI * 2 * i) / 14;
            const speed = 0.14 + (i % 3) * 0.06;
            particlesRef.current.push({
              x: midX,
              y: midY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              radius: 3.5 + (i % 2) * 1.5,
              color: sparkColors[i % sparkColors.length],
              alpha: 0.85,
            });
          }

          const totalBonus = 2048 + comboBonus;
          popupsRef.current.push({
            x: midX,
            y: midY,
            text: `+${totalBonus}`,
            color: '#2F6F54',
            alpha: 1,
          });

          onScoreAddRef.current(totalBonus);
          soundEngine.playMerge(SPHERE_TIERS.length - 1, comboCount);
        }
      }
    };

    const drawSphere = (
      x: number,
      y: number,
      angle: number,
      tierIndex: number,
      scale = 1,
      opacity = 1
    ) => {
      const spec = SPHERE_TIERS[tierIndex];
      const r = spec.radius * scale;

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(x, y);
      ctx.rotate(angle);

      // Soft ambient drop shadow
      ctx.beginPath();
      ctx.arc(0, 1.5, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(31, 30, 27, 0.07)';
      ctx.fill();

      // Soft pastel radial fill
      const fillGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, 0, r);
      fillGrad.addColorStop(0, spec.fillLight);
      fillGrad.addColorStop(1, spec.fill);

      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = fillGrad;
      ctx.fill();

      // Crisp pastel border
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = spec.stroke;
      ctx.stroke();

      // Subtle glossy highlight (upper-left specular oval + fine rim arc)
      ctx.save();
      ctx.translate(-r * 0.3, -r * 0.32);
      ctx.rotate(-0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
      ctx.fill();
      ctx.restore();

      // Centered fruit emoji drawn directly on top of the orb (Safari-safe state reset)
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const emojiSize = Math.max(18, Math.round(r * 1.15));
      ctx.font = `${emojiSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.fillText(spec.emoji, 0, Math.max(1, r * 0.04));

      ctx.restore();
    };

    const renderFrame = (now: number, dt: number, dangerProgress: number) => {
      ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      // Subtle horizontal dashed Danger Line
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([5, 6]);
      ctx.moveTo(WALL_THICKNESS + 6, OVERFLOW_LINE_Y);
      ctx.lineTo(WORLD_WIDTH - WALL_THICKNESS - 6, OVERFLOW_LINE_Y);
      if (dangerProgress > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.0085);
        const alpha = 0.42 + pulse * 0.42;
        ctx.lineWidth = 1.75;
        // Soft coral/amber blend as urgency rises
        const greenChannel = Math.round(136 - dangerProgress * 44);
        ctx.strokeStyle = `rgba(218, ${greenChannel}, 78, ${alpha.toFixed(3)})`;
      } else {
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(31, 30, 27, 0.14)';
      }
      ctx.stroke();

      // Minimal countdown ring near the right end of the danger line
      if (dangerProgress > 0) {
        const ringX = WORLD_WIDTH - WALL_THICKNESS - 18;
        const ringY = OVERFLOW_LINE_Y - 14;
        const ringRadius = 7;

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(ringX, ringY, ringRadius, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(31, 30, 27, 0.1)';
        ctx.stroke();

        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + Math.PI * 2 * Math.min(1, dangerProgress);
        ctx.beginPath();
        ctx.arc(ringX, ringY, ringRadius, startAngle, endAngle);
        ctx.lineCap = 'round';
        ctx.lineWidth = 2.25;
        const greenChannel = Math.round(136 - dangerProgress * 44);
        ctx.strokeStyle = `rgba(218, ${greenChannel}, 78, 0.9)`;
        ctx.stroke();
      }
      ctx.restore();

      const bodies = Matter.Composite.allBodies(engine.world);

      // Aim guide line & poised sphere
      const canDrop =
        !isGameOverRef.current &&
        now - lastDropAtRef.current >= DROP_COOLDOWN_MS;

      if (canDrop) {
        const tierIndex = currentTierRef.current;
        const aimX = clampAimX(aimXRef.current, tierIndex);
        const spec = SPHERE_TIERS[tierIndex];

        // Raycast straight down to the first surface or orb below the held orb
        const guideStartY = SPAWN_Y + spec.radius + 5;
        let guideEndY = WORLD_HEIGHT - WALL_THICKNESS - 1;

        for (const body of bodies) {
          if (body.label !== 'sphere') continue;
          const meta = metaMap.get(body.id);
          if (!meta) continue;
          const br = SPHERE_TIERS[meta.tier].radius;
          const dx = Math.abs(aimX - body.position.x);
          if (body.position.y > SPAWN_Y && dx < br) {
            const surfaceY = body.position.y - Math.sqrt(br * br - dx * dx);
            if (surfaceY > guideStartY && surfaceY < guideEndY) {
              guideEndY = surfaceY;
            }
          }
        }

        // Vertical dotted aim line extending to first surface/orb
        if (guideEndY > guideStartY) {
          ctx.save();
          const guideGrad = ctx.createLinearGradient(
            aimX,
            guideStartY,
            aimX,
            guideEndY
          );
          guideGrad.addColorStop(0, 'rgba(31, 30, 27, 0.28)');
          guideGrad.addColorStop(1, 'rgba(31, 30, 27, 0.14)');
          ctx.beginPath();
          ctx.setLineDash([2, 5.5]);
          ctx.lineCap = 'round';
          ctx.moveTo(aimX, guideStartY);
          ctx.lineTo(aimX, guideEndY);
          ctx.strokeStyle = guideGrad;
          ctx.lineWidth = 1.75;
          ctx.stroke();

          // Subtle terminal contact dot on surface/orb
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(aimX, guideEndY, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(31, 30, 27, 0.24)';
          ctx.fill();
          ctx.restore();
        }

        const appearMs = lastDropAtRef.current === 0
          ? 90
          : Math.min(90, now - lastDropAtRef.current - DROP_COOLDOWN_MS);
        const appearT = Math.max(0, Math.min(1, appearMs / 90));
        const appearScale = 0.86 + 0.14 * (1 - Math.pow(1 - appearT, 2));
        const appearOpacity = 0.4 + 0.56 * appearT;

        drawSphere(aimX, SPAWN_Y, 0, tierIndex, appearScale, appearOpacity);
      }

      // Render active physics spheres with smooth visual-only scale-in animation
      for (const body of bodies) {
        if (body.label !== 'sphere') continue;
        const meta = metaMap.get(body.id);
        if (!meta) continue;

        // Smooth visual-only scale-in animation on merge (physics radius stays constant)
        let scale = 1;
        if (meta.popProgress < 1) {
          meta.popProgress = Math.min(1, meta.popProgress + dt / 220);
          const eased = 1 - Math.pow(1 - meta.popProgress, 3);
          scale = 0.65 + 0.35 * eased;
        }

        drawSphere(
          body.position.x,
          body.position.y,
          body.angle,
          meta.tier,
          scale,
          1
        );
      }

      // Render concentric merge ripples (~300ms smooth expansion & fade)
      const nextRipples: RippleEffect[] = [];
      for (const ripple of ripplesRef.current) {
        ripple.elapsedMs += dt;
        const t = Math.min(1, ripple.elapsedMs / ripple.durationMs);
        if (t < 1) {
          const eased = 1 - Math.pow(1 - t, 2);
          const currentRadius =
            ripple.startRadius + (ripple.maxRadius - ripple.startRadius) * eased;
          const alpha = ripple.initialAlpha * (1 - t);
          ctx.save();
          ctx.beginPath();
          ctx.arc(ripple.x, ripple.y, currentRadius, 0, Math.PI * 2);
          ctx.strokeStyle = ripple.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = ripple.lineWidth;
          ctx.stroke();
          ctx.restore();
          nextRipples.push(ripple);
        }
      }
      ripplesRef.current = nextRipples;

      // Render Tier 10 pop burst particles
      const nextParticles: BurstParticle[] = [];
      for (const p of particlesRef.current) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha -= dt * 0.0016;
        if (p.alpha > 0.02) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = p.alpha;
          ctx.fill();
          ctx.restore();
          nextParticles.push(p);
        }
      }
      particlesRef.current = nextParticles;

      // Render subtle merge score popups
      const nextPopups: ScorePopup[] = [];
      for (const pop of popupsRef.current) {
        pop.y -= dt * 0.032;
        pop.alpha -= dt * 0.0015;
        if (pop.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = pop.alpha;
          ctx.fillStyle = pop.color;
          ctx.font =
            pop.text === '+2048'
              ? '600 15px "JetBrains Mono", monospace'
              : '600 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pop.text, pop.x, pop.y);
          ctx.restore();
          nextPopups.push(pop);
        }
      }
      popupsRef.current = nextPopups;

      // Render solid architectural glass walls (Left, Right, Bottom)
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      // Left wall fill
      ctx.fillRect(0, 0, WALL_THICKNESS, WORLD_HEIGHT);
      // Right wall fill
      ctx.fillRect(WORLD_WIDTH - WALL_THICKNESS, 0, WALL_THICKNESS, WORLD_HEIGHT);
      // Bottom wall fill
      ctx.fillRect(0, WORLD_HEIGHT - WALL_THICKNESS, WORLD_WIDTH, WALL_THICKNESS);

      // Inner solid wall hairlines
      ctx.strokeStyle = 'rgba(31, 30, 27, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      // Left inner edge
      ctx.moveTo(WALL_THICKNESS - 0.5, 0);
      ctx.lineTo(WALL_THICKNESS - 0.5, WORLD_HEIGHT - WALL_THICKNESS);
      // Bottom inner edge
      ctx.lineTo(WORLD_WIDTH - WALL_THICKNESS + 0.5, WORLD_HEIGHT - WALL_THICKNESS);
      // Right inner edge
      ctx.lineTo(WORLD_WIDTH - WALL_THICKNESS + 0.5, 0);
      ctx.stroke();
      ctx.restore();
    };

    const containSpheres = () => {
      const MAX_SPEED = 14;
      const MAX_ANGULAR_SPEED = 0.18;
      const bodies = Matter.Composite.allBodies(engine.world);
      for (const body of bodies) {
        if (body.label !== 'sphere') continue;
        const meta = metaMap.get(body.id);
        if (!meta) continue;
        const r = SPHERE_TIERS[meta.tier].radius;

        let vx = body.velocity.x;
        let vy = body.velocity.y;
        const speed = Math.hypot(vx, vy);
        if (speed > MAX_SPEED) {
          const factor = MAX_SPEED / speed;
          vx *= factor;
          vy *= factor;
          Matter.Body.setVelocity(body, { x: vx, y: vy });
        }

        if (Math.abs(body.angularVelocity) > MAX_ANGULAR_SPEED) {
          Matter.Body.setAngularVelocity(
            body,
            Math.sign(body.angularVelocity) * MAX_ANGULAR_SPEED
          );
        }

        const minX = WALL_THICKNESS + r;
        const maxX = WORLD_WIDTH - WALL_THICKNESS - r;
        const maxY = WORLD_HEIGHT - WALL_THICKNESS - r;

        let px = body.position.x;
        let py = body.position.y;
        let clamped = false;

        if (px < minX) {
          px = minX;
          vx = Math.abs(vx) * 0.18;
          clamped = true;
        } else if (px > maxX) {
          px = maxX;
          vx = -Math.abs(vx) * 0.18;
          clamped = true;
        }

        if (py > maxY) {
          py = maxY;
          vy = -Math.abs(vy) * 0.18;
          clamped = true;
        }

        if (clamped) {
          Matter.Body.setPosition(body, { x: px, y: py });
          Matter.Body.setVelocity(body, { x: vx, y: vy });
        }
      }
    };

    const tick = (now: number) => {
      const frameDt = Math.min(now - lastFrameTime, 50);
      lastFrameTime = now;

      if (!isGameOverRef.current) {
        accumulator += frameDt;
        while (accumulator >= FIXED_STEP) {
          Matter.Engine.update(engine, FIXED_STEP);
          processMerges(now);
          containSpheres();
          accumulator -= FIXED_STEP;
        }
      }

      // Check overflow condition on settled orbs (ignore newly dropped orbs for 1.2s)
      let anyAboveLine = false;
      if (!isGameOverRef.current && !gameOverTriggered) {
        const bodies = Matter.Composite.allBodies(engine.world);
        for (const body of bodies) {
          if (body.label !== 'sphere') continue;
          const meta = metaMap.get(body.id);
          if (!meta) continue;
          if (now - meta.spawnedAt < SETTLE_GRACE_MS) continue;

          const spec = SPHERE_TIERS[meta.tier];
          const topEdge = body.position.y - spec.radius;
          const speed = Math.hypot(body.velocity.x, body.velocity.y);

          if (topEdge < OVERFLOW_LINE_Y && speed < 2.1) {
            anyAboveLine = true;
            break;
          }
        }

        if (anyAboveLine) {
          overflowElapsedMs += frameDt;
          if (overflowElapsedMs >= OVERFLOW_GRACE_MS) {
            gameOverTriggered = true;
            isPointerActiveRef.current = false;
            soundEngine.playGameOver();
            onGameOverRef.current();
          }
        } else {
          // Immediately cancel timer and reset danger line when orbs settle back below
          overflowElapsedMs = 0;
        }
      }

      const dangerProgress =
        !isGameOverRef.current && anyAboveLine && overflowElapsedMs > 0
          ? Math.min(1, overflowElapsedMs / OVERFLOW_GRACE_MS)
          : 0;

      renderFrame(now, frameDt, dangerProgress);
      animationFrameId = requestAnimationFrame(tick);
    };

    animationFrameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', syncCanvasResolution);
      Matter.Events.off(engine, 'collisionStart', handleCollisionStart);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
      engineRef.current = null;
    };
  }, [gameKey]);

  // Keyboard controls for accessibility
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isGameOverRef.current) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        aimXRef.current = clampAimX(aimXRef.current - 16, currentTierRef.current);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        aimXRef.current = clampAimX(aimXRef.current + 16, currentTierRef.current);
      } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
        // Avoid interfering if focus is on a header button
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'button') return;
        e.preventDefault();
        dropCurrentSphere();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Explicitly prevent mobile page scrolling while touching/dragging inside the canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const preventTouchScroll = (e: TouchEvent) => {
      e.preventDefault();
    };

    canvas.addEventListener('touchstart', preventTouchScroll, { passive: false });
    canvas.addEventListener('touchmove', preventTouchScroll, { passive: false });

    return () => {
      canvas.removeEventListener('touchstart', preventTouchScroll);
      canvas.removeEventListener('touchmove', preventTouchScroll);
    };
  }, []);

  const getLogicalX = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return WORLD_WIDTH / 2;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return WORLD_WIDTH / 2;
    return ((clientX - rect.left) / rect.width) * WORLD_WIDTH;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isGameOverRef.current) return;
    onCanvasInteractRef.current?.();
    if (activePointerIdRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    isPointerActiveRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    aimXRef.current = clampAimX(getLogicalX(e.clientX), currentTierRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isGameOverRef.current) return;
    if (
      e.pointerType === 'mouse' ||
      (isPointerActiveRef.current && activePointerIdRef.current === e.pointerId)
    ) {
      aimXRef.current = clampAimX(getLogicalX(e.clientX), currentTierRef.current);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerActiveRef.current || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    activePointerIdRef.current = null;
    isPointerActiveRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    aimXRef.current = clampAimX(getLogicalX(e.clientX), currentTierRef.current);
    dropCurrentSphere();
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === e.pointerId) {
      activePointerIdRef.current = null;
      isPointerActiveRef.current = false;
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      aria-label="Physics merge play area"
      className="game-touch-surface block w-full h-full touch-none select-none overscroll-none cursor-crosshair"
    />
  );
};
