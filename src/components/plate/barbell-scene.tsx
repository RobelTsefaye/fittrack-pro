"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ScenePlate = { id: string; hue: string; label: string };

/** Everything the running scene needs from React, read once per frame. */
type Live = { plates: ScenePlate[]; next: ScenePlate | null; launch: boolean };

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 4);

/**
 * The week as a real barbell: every finished training is a plate on the bar, the
 * planned one hangs in the air in front of it. Drag to turn it. `launch` slides the
 * waiting plate on (used when a workout starts).
 *
 * It only draws while something moves, stops when off screen, and frees its WebGL
 * context on unmount (iOS allows only a few). Without WebGL it stays empty and the
 * layout around it still works.
 */
export function BarbellScene({
  plates,
  next = null,
  launch = false,
  className,
  label,
}: {
  plates: ScenePlate[];
  next?: ScenePlate | null;
  launch?: boolean;
  className?: string;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<Live>({ plates, next, launch });
  const wake = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);

  const key = JSON.stringify([plates, next]);
  useEffect(() => {
    live.current = { plates, next, launch };
    wake.current();
    // `key` stands for plates/next by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, launch]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dead = false;
    let cleanup = () => {};
    void mountScene(el, live, wake, () => dead)
      .then((stop) => {
        if (dead) return stop();
        cleanup = stop;
        setReady(true);
      })
      .catch(() => {});
    return () => {
      dead = true;
      cleanup();
    };
  }, []);

  return (
    <div
      ref={host}
      role="img"
      aria-label={label}
      className={cn("barbell-scene", className)}
      data-ready={ready || undefined}
    />
  );
}

async function mountScene(
  el: HTMLDivElement,
  live: { current: Live },
  wake: { current: () => void },
  isDead: () => boolean,
): Promise<() => void> {
  const [THREE, kitModule] = await Promise.all([import("three"), import("./plate-3d")]);
  await document.fonts?.ready;
  if (isDead()) return () => {};
  const { createPlateKit, studioEnvironment, PLATE_WIDTH, PLATE_GAP } = kitModule;

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  el.append(canvas);

  const scene = new THREE.Scene();
  const env = studioEnvironment(THREE, renderer);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(3.2, 5.2, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -3;
  key.shadow.camera.right = key.shadow.camera.top = 3;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 6;
  scene.add(key);

  const kit = createPlateKit(THREE);
  const rig = new THREE.Group(); // turned by drag
  const load = new THREE.Group(); // bar + plates, centred on the rig
  rig.add(load);
  scene.add(rig);
  load.add(kit.bar());
  const collar = kit.collar();
  load.add(collar);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);

  type Item = { group: import("three").Group; born: number; from: number; at: number };
  const onBar = new Map<string, Item>();
  let ghost: { id: string; group: import("three").Group } | null = null;
  const slot = (i: number) => PLATE_WIDTH / 2 + i * (PLATE_WIDTH + PLATE_GAP);

  let launchedAt = 0;
  let impact = 0; // time of the last plate hitting home, shakes the bar
  let signature = "";
  const t0 = performance.now();

  function sync(now: number) {
    const { plates, next, launch } = live.current;
    const sig = JSON.stringify([plates, next]);
    if (sig !== signature) {
      const first = signature === "";
      signature = sig;
      const wanted = new Set(plates.map((p) => p.id));
      for (const [id, item] of onBar) {
        if (!wanted.has(id)) {
          load.remove(item.group);
          onBar.delete(id);
        }
      }
      plates.forEach((p, i) => {
        const known = onBar.get(p.id);
        if (known) {
          known.at = slot(i);
          return;
        }
        const group = kit.plate(p.hue, p.label);
        group.rotation.x = (i * 0.9) % (Math.PI * 2);
        load.add(group);
        onBar.set(p.id, {
          group,
          born: still ? -1e6 : now + (first ? 120 + i * 130 : 0),
          from: slot(i) + 3.4,
          at: slot(i),
        });
      });
      if (ghost && ghost.id !== next?.id) {
        load.remove(ghost.group);
        ghost = null;
      }
      if (next && !ghost) {
        const group = kit.plate(next.hue, next.label);
        load.add(group);
        ghost = { id: next.id, group };
      }
    }
    if (launch && !launchedAt) launchedAt = now;
    if (!launch) launchedAt = 0;
  }

  // ── Turning it by hand ──
  const rest = { y: -0.86, x: 0.2 };
  const turn = { y: rest.y, x: rest.x, vy: 0, vx: 0 };
  let dragging: { id: number; x: number; y: number } | null = null;
  const down = (e: PointerEvent) => {
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    run();
  };
  const move = (e: PointerEvent) => {
    if (!dragging || dragging.id !== e.pointerId) return;
    turn.vy = (e.clientX - dragging.x) * 0.0075;
    turn.vx = (e.clientY - dragging.y) * 0.004;
    turn.y += turn.vy;
    turn.x = Math.max(-0.5, Math.min(0.8, turn.x + turn.vx));
    dragging.x = e.clientX;
    dragging.y = e.clientY;
    run();
  };
  const up = (e: PointerEvent) => {
    if (dragging?.id === e.pointerId) dragging = null;
    run();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  // ── Size: fit the loaded sleeve into whatever box the page gives us ──
  function resize() {
    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const fitH = 1.34 / Math.tan((camera.fov * Math.PI) / 360);
    const fitW = 1.62 / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    camera.position.set(0, 0.1, Math.max(fitH, fitW));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    run();
  }

  let frame = 0;
  let visible = true;
  let last = performance.now();

  /** One step of the choreography. Returns whether anything is still moving. */
  function step(now: number): boolean {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    sync(now);
    let moving = false;

    const n = onBar.size;
    for (const item of onBar.values()) {
      const p = (now - item.born) / 620;
      item.group.visible = p > 0;
      const e = p >= 1 ? 1 : Math.pow(Math.max(0, p), 2.4); // slides on, hits hard
      const x = item.from + (item.at - item.from) * e;
      if (p < 1) {
        moving = true;
        item.group.rotation.x -= dt * 5 * (1 - e);
      } else if (item.born > 0) {
        impact = now;
        item.born = -1e6;
      }
      item.group.position.x = x;
    }

    let reach = slot(n);
    if (ghost) {
      const g = ghost.group;
      const home = slot(n);
      if (launchedAt) {
        const p = still ? 1 : (now - launchedAt) / 460;
        const e = p >= 1 ? 1 : Math.pow(p, 2.6);
        const from = home + 0.62;
        g.position.x = from + (home - from) * e;
        g.rotation.x += dt * 7 * (1 - e);
        g.position.y = 0;
        if (p < 1) moving = true;
        else if (launchedAt > 0 && impact < launchedAt) impact = now;
      } else {
        const arrive = still ? 1 : easeOut((now - t0 - 200 - n * 130) / 900);
        const breathe = still ? 0 : Math.sin((now - t0) / 1150) * 0.035;
        g.visible = arrive > 0;
        g.position.x = home + 0.62 + breathe + (1 - arrive) * 2.6;
        g.rotation.x = -0.35 + (1 - arrive) * 3;
        if (!still) moving = true;
      }
      reach = home + 0.75;
    }
    collar.position.x = slot(n) - PLATE_WIDTH / 2 + 0.09;
    collar.visible = !ghost && n > 0;

    // The bar rings for a moment after each hit.
    const since = (now - impact) / 1000;
    const ring = impact && since < 0.5 && !still ? Math.exp(-since * 9) * Math.sin(since * 58) : 0;
    if (ring || (impact && since < 0.5)) moving = true;

    load.position.x = -reach * 0.5;
    load.rotation.z = ring * 0.012;

    if (!dragging) {
      turn.y += turn.vy;
      turn.vy *= 0.93;
      turn.y += (rest.y - turn.y) * Math.min(1, dt * 1.6);
      turn.x += (rest.x - turn.x) * Math.min(1, dt * 2.4);
      if (Math.abs(turn.y - rest.y) > 0.002 || Math.abs(turn.x - rest.x) > 0.002) moving = true;
    }
    const swing = still ? 1 : easeOut((now - t0) / 1500);
    if (swing < 1) moving = true;
    rig.rotation.set(turn.x, turn.y + (1 - swing) * 0.9, 0, "XYZ");
    return moving || !!dragging;
  }

  function loop(now: number) {
    frame = 0;
    const moving = step(now);
    renderer.render(scene, camera);
    if (moving && visible && !document.hidden) frame = requestAnimationFrame(loop);
  }
  function run() {
    if (!frame && visible && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }
  wake.current = run;

  const sizes = new ResizeObserver(resize);
  sizes.observe(el);
  const seen = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    run();
  });
  seen.observe(el);
  document.addEventListener("visibilitychange", run);
  resize();

  return () => {
    wake.current = () => {};
    cancelAnimationFrame(frame);
    sizes.disconnect();
    seen.disconnect();
    document.removeEventListener("visibilitychange", run);
    kit.dispose();
    env.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
