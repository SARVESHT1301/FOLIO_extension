import React, { useEffect, useRef } from "react";
import * as THREE from "three";

const MOOD_HEX = {
  all: 0x24478f,
  todo: 0x475569,
  progress: 0xb45309,
  done: 0x15803d,
};

export function SpatialBackdrop({ filter = "all", scrollProgress = 0, reducedMotion = false }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    targetColor: new THREE.Color(MOOD_HEX.all),
    scrollProgress: 0,
  });

  useEffect(() => {
    stateRef.current.targetColor = new THREE.Color(MOOD_HEX[filter] || MOOD_HEX.all);
  }, [filter]);

  useEffect(() => {
    stateRef.current.scrollProgress = scrollProgress;
  }, [scrollProgress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 14);

    const particleCount = 140;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const particleMat = new THREE.PointsMaterial({
      color: MOOD_HEX.all,
      size: 0.08,
      transparent: true,
      opacity: 0.26,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    const wireMat1 = new THREE.MeshBasicMaterial({
      color: MOOD_HEX.all,
      wireframe: true,
      transparent: true,
      opacity: 0.06,
    });
    const geo1 = new THREE.IcosahedronGeometry(3.6, 1);
    const mesh1 = new THREE.Mesh(geo1, wireMat1);
    mesh1.position.set(4.8, 1.6, -4);
    scene.add(mesh1);

    const wireMat2 = new THREE.MeshBasicMaterial({
      color: MOOD_HEX.all,
      wireframe: true,
      transparent: true,
      opacity: 0.045,
    });
    const geo2 = new THREE.PlaneGeometry(9, 9, 6, 6);
    const mesh2 = new THREE.Mesh(geo2, wireMat2);
    mesh2.position.set(-5.2, -2.2, -5.5);
    mesh2.rotation.set(0.6, 0.3, 0.2);
    scene.add(mesh2);

    let pointerX = 0;
    let pointerY = 0;
    let rafId = null;
    let paused = document.hidden;

    const onPointerMove = (e) => {
      pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    const animate = () => {
      if (paused || reducedMotion) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(animate);

      const t = performance.now() * 0.00025;
      const { targetColor, scrollProgress: sp } = stateRef.current;

      particleMat.color.lerp(targetColor, 0.04);
      wireMat1.color.lerp(targetColor, 0.04);
      wireMat2.color.lerp(targetColor, 0.04);

      particles.rotation.y = t * 0.35 + pointerX * 0.06;
      particles.rotation.x = pointerY * 0.04 - sp * 0.18;

      mesh1.rotation.x = t * 0.5 + sp * 0.5;
      mesh1.rotation.y = t * 0.4 + pointerX * 0.1;
      mesh2.rotation.z = -t * 0.25 + sp * 0.3;

      camera.position.x += (pointerX * 0.45 - camera.position.x) * 0.03;
      camera.position.y += (-pointerY * 0.35 - sp * 1.2 - camera.position.y) * 0.03;
      camera.lookAt(0, -sp * 0.6, 0);

      renderer.render(scene, camera);
    };

    const onVisibility = () => {
      paused = document.hidden;
      if (!paused && !rafId && !reducedMotion) animate();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    if (reducedMotion) {
      renderer.render(scene, camera);
    } else {
      animate();
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      particleGeo.dispose();
      particleMat.dispose();
      geo1.dispose();
      wireMat1.dispose();
      geo2.dispose();
      wireMat2.dispose();
      renderer.dispose();
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 h-screen w-screen pointer-events-none z-0 block"
    />
  );
}

