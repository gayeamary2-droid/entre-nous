import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface Welcome3DSceneProps {
  className?: string;
}

export function WelcomeSvgFallback() {
  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-[#FDECE9] via-[#FDF8F5] to-[#F3E4EA]"
      role="img"
      aria-label="Illustration chaleureuse de deux silhouettes reliées par un arc doré"
    >
      <svg viewBox="0 0 320 260" className="w-full h-full max-w-[300px]" fill="none">
        <defs>
          <radialGradient id="warmGlow" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#E86452" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#FDF8F5" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="coralSculpt" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F58D7D" />
            <stop offset="55%" stopColor="#E86452" />
            <stop offset="100%" stopColor="#B84031" />
          </linearGradient>
          <linearGradient id="plumSculpt" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7C3C5E" />
            <stop offset="60%" stopColor="#4A1C33" />
            <stop offset="100%" stopColor="#26141F" />
          </linearGradient>
          <linearGradient id="brassArc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#E5B77B" />
            <stop offset="50%" stopColor="#F7D9AC" />
            <stop offset="100%" stopColor="#C88D48" />
          </linearGradient>
        </defs>
        <circle cx="160" cy="128" r="112" fill="url(#warmGlow)" />
        <ellipse cx="160" cy="222" rx="92" ry="12" fill="#4A1C33" fillOpacity="0.1" />
        {/* Orbiting golden connection ring */}
        <path
          d="M66 138 C92 64, 228 64, 254 138"
          stroke="url(#brassArc)"
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* Left Coral Sculpture */}
        <g>
          <path
            d="M84 214 C84 166, 98 142, 122 142 C146 142, 158 166, 158 214 Z"
            fill="url(#coralSculpt)"
          />
          <circle cx="121" cy="108" r="26" fill="url(#coralSculpt)" />
          <circle cx="113" cy="100" r="6" fill="#FDECE9" fillOpacity="0.38" />
        </g>
        {/* Right Plum Sculpture */}
        <g>
          <path
            d="M162 214 C162 160, 176 134, 200 134 C224 134, 238 160, 238 214 Z"
            fill="url(#plumSculpt)"
          />
          <circle cx="200" cy="102" r="25" fill="url(#plumSculpt)" />
          <circle cx="192" cy="95" r="5" fill="#FFFFFF" fillOpacity="0.22" />
        </g>
        {/* Floating brass bead */}
        <circle cx="160" cy="76" r="8" fill="url(#brassArc)" />
      </svg>
    </div>
  );
}

export const Welcome3DScene: React.FC<Welcome3DSceneProps> = ({ className = '' }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerTarget = useRef({ x: 0, y: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) {
        setWebglFailed(true);
        return;
      }
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 260;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    camera.position.set(0, 1.35, 5.2);
    camera.lookAt(0, 0.85, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Three-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0xfff5ef, 0x4a1c33, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe7d6, 1.9);
    keyLight.position.set(3.2, 5.0, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.left = -3;
    keyLight.shadow.camera.right = 3;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -3;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf6b6a8, 0.9);
    rimLight.position.set(-3.5, 2.5, -2.5);
    scene.add(rimLight);

    // Materials with distinct roughness/metalness contrast
    const coralMat = new THREE.MeshPhysicalMaterial({
      color: 0xe86452,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
    });
    const plumMat = new THREE.MeshPhysicalMaterial({
      color: 0x4a1c33,
      roughness: 0.48,
      metalness: 0.08,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      color: 0xf8ebe3,
      roughness: 0.72,
      metalness: 0.0,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe3b172,
      roughness: 0.18,
      metalness: 0.9,
    });

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [coralMat, plumMat, creamMat, brassMat];

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Soft plinth base
    const baseGeo = new THREE.CylinderGeometry(1.55, 1.65, 0.12, 48);
    disposableGeos.push(baseGeo);
    const baseMesh = new THREE.Mesh(baseGeo, creamMat);
    baseMesh.position.y = 0.06;
    baseMesh.receiveShadow = !isSoftwareGl;
    rootGroup.add(baseMesh);

    const brassTrimGeo = new THREE.TorusGeometry(1.58, 0.022, 14, 64);
    disposableGeos.push(brassTrimGeo);
    const brassTrim = new THREE.Mesh(brassTrimGeo, brassMat);
    brassTrim.rotation.x = Math.PI / 2;
    brassTrim.position.y = 0.11;
    rootGroup.add(brassTrim);

    // Build Left Coral Figure (Composite Lathe + Sphere + Collar)
    const figureA = new THREE.Group();
    const torsoPtsA = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.46, 0),
      new THREE.Vector2(0.44, 0.35),
      new THREE.Vector2(0.36, 0.72),
      new THREE.Vector2(0.24, 0.98),
      new THREE.Vector2(0.01, 1.02),
    ];
    const torsoGeoA = new THREE.LatheGeometry(torsoPtsA, 32);
    disposableGeos.push(torsoGeoA);
    const torsoMeshA = new THREE.Mesh(torsoGeoA, coralMat);
    torsoMeshA.castShadow = !isSoftwareGl;
    figureA.add(torsoMeshA);

    const headGeoA = new THREE.SphereGeometry(0.29, 32, 24);
    disposableGeos.push(headGeoA);
    const headMeshA = new THREE.Mesh(headGeoA, coralMat);
    headMeshA.position.y = 1.32;
    headMeshA.castShadow = !isSoftwareGl;
    figureA.add(headMeshA);

    const collarGeoA = new THREE.TorusGeometry(0.23, 0.04, 14, 32);
    disposableGeos.push(collarGeoA);
    const collarMeshA = new THREE.Mesh(collarGeoA, creamMat);
    collarMeshA.rotation.x = Math.PI / 2 + 0.15;
    collarMeshA.position.y = 1.01;
    figureA.add(collarMeshA);

    figureA.position.set(-0.56, 0.12, 0.12);
    figureA.rotation.y = 0.25;
    figureA.rotation.z = -0.05;
    rootGroup.add(figureA);

    // Build Right Plum Figure
    const figureB = new THREE.Group();
    const torsoPtsB = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.49, 0),
      new THREE.Vector2(0.46, 0.42),
      new THREE.Vector2(0.39, 0.85),
      new THREE.Vector2(0.25, 1.1),
      new THREE.Vector2(0.01, 1.14),
    ];
    const torsoGeoB = new THREE.LatheGeometry(torsoPtsB, 32);
    disposableGeos.push(torsoGeoB);
    const torsoMeshB = new THREE.Mesh(torsoGeoB, plumMat);
    torsoMeshB.castShadow = !isSoftwareGl;
    figureB.add(torsoMeshB);

    const headGeoB = new THREE.SphereGeometry(0.3, 32, 24);
    disposableGeos.push(headGeoB);
    const headMeshB = new THREE.Mesh(headGeoB, plumMat);
    headMeshB.position.y = 1.44;
    headMeshB.castShadow = !isSoftwareGl;
    figureB.add(headMeshB);

    const lapelGeoB = new THREE.TorusGeometry(0.24, 0.036, 14, 32);
    disposableGeos.push(lapelGeoB);
    const lapelMeshB = new THREE.Mesh(lapelGeoB, brassMat);
    lapelMeshB.rotation.x = Math.PI / 2 - 0.15;
    lapelMeshB.position.y = 1.11;
    figureB.add(lapelMeshB);

    figureB.position.set(0.56, 0.12, -0.08);
    figureB.rotation.y = -0.32;
    figureB.rotation.z = 0.05;
    rootGroup.add(figureB);

    // Connecting warm brass orbital arc + accent pearl
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.12, 0.9, 0.2),
      new THREE.Vector3(-0.55, 1.92, 0.15),
      new THREE.Vector3(0.0, 2.15, 0.05),
      new THREE.Vector3(0.55, 1.92, -0.05),
      new THREE.Vector3(1.12, 0.95, -0.15),
    ]);
    const arcGeo = new THREE.TubeGeometry(arcCurve, 44, 0.035, 12, false);
    disposableGeos.push(arcGeo);
    const arcMesh = new THREE.Mesh(arcGeo, brassMat);
    rootGroup.add(arcMesh);

    const pearlGeo = new THREE.SphereGeometry(0.11, 24, 24);
    disposableGeos.push(pearlGeo);
    const pearlMesh = new THREE.Mesh(pearlGeo, coralMat);
    pearlMesh.position.set(0, 2.15, 0.05);
    rootGroup.add(pearlMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (!prefersReducedMotion) {
        const targetRotY = pointerTarget.current.x * 0.35 + Math.sin(elapsed * 0.6) * 0.14;
        const targetRotX = pointerTarget.current.y * 0.12;
        rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, targetRotY, 4.5, dt);
        rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, targetRotX, 4.5, dt);
        pearlMesh.position.y = 2.15 + Math.sin(elapsed * 1.8) * 0.05;
        figureA.position.y = 0.12 + Math.sin(elapsed * 1.4) * 0.02;
        figureB.position.y = 0.12 + Math.cos(elapsed * 1.4) * 0.02;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else if (!prefersReducedMotion) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 260;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div className={className}>
        <WelcomeSvgFallback />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FDECE9] via-[#FDF8F5] to-[#F2E3E9] ${className}`}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerTarget.current.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        pointerTarget.current.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      }}
      onPointerLeave={() => {
        pointerTarget.current.x = 0;
        pointerTarget.current.y = 0;
      }}
      role="img"
      aria-label="Illustration 3D interactive de deux silhouettes réunies"
    >
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
};
