"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { THREE?: any }
}

const THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/0.152.2/three.min.js";

export function ThreeHeroScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let frame = 0;
    let renderer: any;
    let observer: ResizeObserver | undefined;
    let script = document.querySelector<HTMLScriptElement>('script[data-tapmenu-three="true"]');

    const build = () => {
      if (disposed || !host || !window.THREE) return;
      const THREE = window.THREE;
      const width = Math.max(host.clientWidth, 320);
      const height = Math.max(host.clientHeight, 360);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
      camera.position.set(0, 3.5, 9.6);
      camera.lookAt(0, 0.5, 0);
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.className = "tm-three-canvas";
      host.appendChild(renderer.domElement);

      scene.add(new THREE.HemisphereLight(0xffe8d6, 0x30121f, 2.1));
      const key = new THREE.DirectionalLight(0xffd9ad, 3.2);
      key.position.set(4, 7, 5);
      scene.add(key);
      const rim = new THREE.PointLight(0xd94f78, 34, 12);
      rim.position.set(-4, 3, -2);
      scene.add(rim);

      const floor = new THREE.Mesh(new THREE.CircleGeometry(5.8, 64), new THREE.MeshStandardMaterial({ color: 0x4c1c2d, roughness: 0.72, metalness: 0.08 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.42;
      scene.add(floor);

      const table = new THREE.Group();
      const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.2, 64), new THREE.MeshStandardMaterial({ color: 0xf4e7d8, roughness: 0.34, metalness: 0.12 }));
      tabletop.position.y = 0.62;
      table.add(tabletop);
      const tableEdge = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.045, 10, 64), new THREE.MeshStandardMaterial({ color: 0xd7ae78, metalness: 0.45, roughness: 0.3 }));
      tableEdge.rotation.x = Math.PI / 2;
      tableEdge.position.y = 0.62;
      table.add(tableEdge);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1.1, 24), new THREE.MeshStandardMaterial({ color: 0x9b5267, metalness: 0.25, roughness: 0.42 }));
      stem.position.y = 0.03;
      table.add(stem);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.86, 0.12, 32), new THREE.MeshStandardMaterial({ color: 0x341522, metalness: 0.4, roughness: 0.4 }));
      base.position.y = -0.53;
      table.add(base);
      scene.add(table);

      const plate = new THREE.Group();
      const plateMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.78, 0.08, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
      plateMesh.position.y = 0.79;
      plate.add(plateMesh);
      const plateRim = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.035, 10, 48), new THREE.MeshStandardMaterial({ color: 0xd9b77e, metalness: 0.45, roughness: 0.25 }));
      plateRim.rotation.x = Math.PI / 2;
      plateRim.position.y = 0.84;
      plate.add(plateRim);
      const foodMat = new THREE.MeshStandardMaterial({ color: 0x9c4b38, roughness: 0.55 });
      for (let i = 0; i < 7; i++) {
        const angle = i * Math.PI * 2 / 7;
        const food = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), i % 2 ? foodMat : new THREE.MeshStandardMaterial({ color: 0xc6a45f, roughness: 0.48 }));
        food.scale.set(1.2, 0.55, 0.9);
        food.position.set(Math.cos(angle) * 0.34, 0.91, Math.sin(angle) * 0.34);
        plate.add(food);
      }
      const garnish = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ color: 0x5c8b55, roughness: 0.8 }));
      garnish.position.set(0.02, 0.98, -0.04);
      plate.add(garnish);
      scene.add(plate);

      const makeCard = (color: number, x: number, y: number, z: number, rotation: number, scale: number) => {
        const group = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.88, 0.075), new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.08 }));
        group.add(body);
        const lineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
        for (let i = 0; i < 3; i++) {
          const line = new THREE.Mesh(new THREE.BoxGeometry(0.72 - i * 0.12, 0.045, 0.018), lineMat);
          line.position.set(-0.12 + i * 0.03, 0.17 - i * 0.17, 0.052);
          group.add(line);
        }
        const status = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: 0xd8b77a }));
        status.position.set(0.38, -0.31, 0.052);
        group.add(status);
        group.position.set(x, y, z);
        group.rotation.y = rotation;
        group.scale.setScalar(scale);
        scene.add(group);
        return group;
      };
      const orderCard = makeCard(0x7c304a, -2.05, 1.72, -0.3, 0.35, 0.95);
      const kitchenCard = makeCard(0x315d4c, 2.05, 1.22, -0.5, -0.35, 0.82);
      const qrCard = makeCard(0xf1e5d5, -2.5, 0.55, 1.0, 0.52, 0.7);
      qrCard.children[0].material.color.setHex(0xf1e5d5);
      const qrGrid = new THREE.Group();
      const qrMat = new THREE.MeshStandardMaterial({ color: 0x3b1a28 });
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
        if ((x * 3 + y * 5) % 4 === 0 || (x < 2 && y < 2) || (x > 2 && y > 2)) {
          const cell = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.018), qrMat);
          cell.position.set(-0.16 + x * 0.08, -0.02 + y * 0.08, 0.06);
          qrGrid.add(cell);
        }
      }
      qrCard.add(qrGrid);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.018, 8, 100), new THREE.MeshStandardMaterial({ color: 0xd8b77a, transparent: true, opacity: 0.52 }));
      ring.rotation.x = Math.PI / 2.7;
      ring.position.y = 0.2;
      scene.add(ring);

      const onResize = () => {
        if (!renderer || !host) return;
        const w = Math.max(host.clientWidth, 320);
        const h = Math.max(host.clientHeight, 360);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      observer = new ResizeObserver(onResize);
      observer.observe(host);
      const clock = new THREE.Clock();
      const render = () => {
        if (disposed) return;
        const t = clock.getElapsedTime();
        if (!reducedMotion) {
          table.rotation.y = Math.sin(t * 0.22) * 0.08;
          plate.rotation.y = Math.sin(t * 0.34) * 0.1;
          orderCard.position.y = 1.72 + Math.sin(t * 0.8) * 0.08;
          kitchenCard.position.y = 1.22 + Math.sin(t * 0.7 + 1.4) * 0.1;
          qrCard.position.y = 0.55 + Math.sin(t * 0.9 + 2.1) * 0.07;
          ring.rotation.z = t * 0.045;
          camera.position.x = Math.sin(t * 0.12) * 0.16;
          camera.lookAt(0, 0.5, 0);
        }
        renderer.render(scene, camera);
        if (!reducedMotion && document.visibilityState === "visible") frame = requestAnimationFrame(render);
      };
      render();
      const onVisibility = () => {
        cancelAnimationFrame(frame);
        if (document.visibilityState === "visible" && !reducedMotion) frame = requestAnimationFrame(render);
      };
      document.addEventListener("visibilitychange", onVisibility);
      return () => document.removeEventListener("visibilitychange", onVisibility);
    };

    let cleanupVisibility: (() => void) | undefined;
    const start = () => { cleanupVisibility = build(); };
    if (window.THREE) start();
    else {
      if (!script) {
        script = document.createElement("script");
        script.src = THREE_CDN;
        script.async = true;
        script.dataset.tapmenuThree = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", start, { once: true });
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      cleanupVisibility?.();
      renderer?.dispose();
      if (renderer?.domElement?.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [reducedMotion]);

  return <div ref={hostRef} className="tm-three-scene" aria-label="Animated three-dimensional restaurant service scene" role="img">
    <span className="tm-three-fallback" aria-hidden="true">TapMenu · Menu · Orders · Kitchen</span>
  </div>;
}
