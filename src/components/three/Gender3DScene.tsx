import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GenderIdentity } from '../../types/app';

interface Gender3DSceneProps {
  selectedGender: GenderIdentity;
  className?: string;
}

export const GenderOptionEmblem: React.FC<{ gender: GenderIdentity; active: boolean }> = ({
  gender,
  active,
}) => {
  return (
    <div
      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-200 ${
        active ? 'scale-105 bg-[#FDECE9]' : 'bg-[#F7EFEA]'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 48 48" className="w-9 h-9" fill="none">
        <defs>
          <linearGradient id={`grad-${gender}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop
              offset="0%"
              stopColor={
                gender === 'femme'
                  ? '#F28B7D'
                  : gender === 'homme'
                    ? '#7B3C5E'
                    : gender === 'non-binaire'
                      ? '#E5A35D'
                      : '#D96B5A'
              }
            />
            <stop
              offset="100%"
              stopColor={
                gender === 'femme'
                  ? '#D84E3C'
                  : gender === 'homme'
                    ? '#3A1428'
                    : gender === 'non-binaire'
                      ? '#5D2443'
                      : '#4A1C33'
              }
            />
          </linearGradient>
        </defs>
        {gender === 'femme' && (
          <>
            <path
              d="M12 40 C12 30, 17 26, 24 26 C31 26, 36 30, 36 40 Z"
              fill={`url(#grad-${gender})`}
            />
            <circle cx="24" cy="17" r="7" fill={`url(#grad-${gender})`} />
            <path d="M16 14 C18 9, 30 9, 32 14" stroke="#E3B172" strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}
        {gender === 'homme' && (
          <>
            <path
              d="M11 40 C11 29, 16 25, 24 25 C32 25, 37 29, 37 40 Z"
              fill={`url(#grad-${gender})`}
            />
            <circle cx="24" cy="16.5" r="7" fill={`url(#grad-${gender})`} />
            <rect x="19" y="24" width="10" height="3" rx="1.5" fill="#E3B172" />
          </>
        )}
        {gender === 'non-binaire' && (
          <>
            <circle cx="24" cy="24" r="13" stroke={`url(#grad-${gender})`} strokeWidth="4" />
            <circle cx="24" cy="24" r="6" fill="#E86452" />
            <circle cx="34" cy="14" r="3" fill="#E3B172" />
          </>
        )}
        {gender === 'personnalise' && (
          <>
            <path
              d="M24 8 L28.5 19.5 L40 24 L28.5 28.5 L24 40 L19.5 28.5 L8 24 L19.5 19.5 Z"
              fill={`url(#grad-${gender})`}
            />
            <circle cx="24" cy="24" r="4" fill="#FDF8F5" />
          </>
        )}
      </svg>
    </div>
  );
};

function GenderSvgFallback({ selectedGender }: { selectedGender: GenderIdentity }) {
  const labels: Record<GenderIdentity, string> = {
    femme: 'Illustration 3D Femme',
    homme: 'Illustration 3D Homme',
    'non-binaire': 'Illustration 3D Non-binaire',
    personnalise: 'Illustration 3D Expression libre',
  };
  return (
    <div
      className="w-full h-full flex items-center justify-center rounded-3xl bg-gradient-to-br from-[#FDECE9] via-[#FDF8F5] to-[#F3E4EA]"
      role="img"
      aria-label={labels[selectedGender]}
    >
      <div className="scale-150 transition-transform duration-300">
        <GenderOptionEmblem gender={selectedGender} active />
      </div>
    </div>
  );
}

export const Gender3DScene: React.FC<Gender3DSceneProps> = ({
  selectedGender,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<GenderIdentity>(selectedGender);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    selectedRef.current = selectedGender;
  }, [selectedGender]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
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

    const width = container.clientWidth || 300;
    const height = container.clientHeight || 160;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 1.0, 4.3);
    camera.lookAt(0, 0.72, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xfff6f0, 0x4a1c33, 0.9);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffe6d4, 1.9);
    keyLight.position.set(3, 4.5, 4);
    scene.add(keyLight);

    const coralMat = new THREE.MeshPhysicalMaterial({
      color: 0xe86452,
      roughness: 0.4,
      metalness: 0.06,
      clearcoat: 0.35,
    });
    const plumMat = new THREE.MeshPhysicalMaterial({
      color: 0x4a1c33,
      roughness: 0.45,
      metalness: 0.08,
      clearcoat: 0.3,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe3b172,
      roughness: 0.18,
      metalness: 0.92,
    });
    const creamMat = new THREE.MeshStandardMaterial({
      color: 0xf7ebe3,
      roughness: 0.7,
      metalness: 0.0,
    });

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [coralMat, plumMat, brassMat, creamMat];

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const baseGeo = new THREE.CylinderGeometry(1.1, 1.18, 0.1, 40);
    geos.push(baseGeo);
    const baseMesh = new THREE.Mesh(baseGeo, creamMat);
    baseMesh.position.y = 0.05;
    stageGroup.add(baseMesh);

    const groups: Record<GenderIdentity, THREE.Group> = {
      femme: new THREE.Group(),
      homme: new THREE.Group(),
      'non-binaire': new THREE.Group(),
      personnalise: new THREE.Group(),
    };

    // 1. Femme sculpture
    const fTorsoGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.42, 0),
        new THREE.Vector2(0.32, 0.45),
        new THREE.Vector2(0.24, 0.8),
        new THREE.Vector2(0.01, 0.84),
      ],
      32,
    );
    const fHeadGeo = new THREE.SphereGeometry(0.24, 28, 24);
    const fHaloGeo = new THREE.TorusGeometry(0.34, 0.03, 14, 36, Math.PI * 1.25);
    geos.push(fTorsoGeo, fHeadGeo, fHaloGeo);
    const fTorso = new THREE.Mesh(fTorsoGeo, coralMat);
    const fHead = new THREE.Mesh(fHeadGeo, coralMat);
    fHead.position.y = 1.1;
    const fHalo = new THREE.Mesh(fHaloGeo, brassMat);
    fHalo.position.set(0, 1.12, -0.05);
    fHalo.rotation.z = -0.3;
    groups.femme.add(fTorso, fHead, fHalo);
    groups.femme.position.y = 0.1;

    // 2. Homme sculpture
    const hTorsoGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.38, 0),
        new THREE.Vector2(0.42, 0.55),
        new THREE.Vector2(0.28, 0.86),
        new THREE.Vector2(0.01, 0.9),
      ],
      32,
    );
    const hHeadGeo = new THREE.SphereGeometry(0.25, 28, 24);
    const hRingGeo = new THREE.TorusGeometry(0.28, 0.032, 14, 32);
    geos.push(hTorsoGeo, hHeadGeo, hRingGeo);
    const hTorso = new THREE.Mesh(hTorsoGeo, plumMat);
    const hHead = new THREE.Mesh(hHeadGeo, plumMat);
    hHead.position.y = 1.16;
    const hRing = new THREE.Mesh(hRingGeo, brassMat);
    hRing.rotation.x = Math.PI / 2;
    hRing.position.y = 0.87;
    groups.homme.add(hTorso, hHead, hRing);
    groups.homme.position.y = 0.1;

    // 3. Non-binaire sculpture (interlocking balanced coral + plum rings with floating core)
    const nbOuterGeo = new THREE.TorusGeometry(0.46, 0.075, 18, 48);
    const nbInnerGeo = new THREE.TorusGeometry(0.32, 0.055, 16, 40);
    const nbCoreGeo = new THREE.SphereGeometry(0.16, 24, 24);
    geos.push(nbOuterGeo, nbInnerGeo, nbCoreGeo);
    const nbOuter = new THREE.Mesh(nbOuterGeo, plumMat);
    nbOuter.position.y = 0.78;
    nbOuter.rotation.y = 0.35;
    const nbInner = new THREE.Mesh(nbInnerGeo, coralMat);
    nbInner.position.y = 0.78;
    nbInner.rotation.x = 0.6;
    const nbCore = new THREE.Mesh(nbCoreGeo, brassMat);
    nbCore.position.y = 0.78;
    groups['non-binaire'].add(nbOuter, nbInner, nbCore);
    groups['non-binaire'].position.y = 0.1;

    // 4. Personnalise sculpture (faceted expressive prism + orbiting spheres)
    const pCoreGeo = new THREE.OctahedronGeometry(0.38, 1);
    const pRingGeo = new THREE.TorusGeometry(0.55, 0.028, 12, 48);
    const pOrbGeo = new THREE.SphereGeometry(0.085, 18, 18);
    geos.push(pCoreGeo, pRingGeo, pOrbGeo);
    const pCore = new THREE.Mesh(pCoreGeo, coralMat);
    pCore.position.y = 0.8;
    const pRing = new THREE.Mesh(pRingGeo, plumMat);
    pRing.position.y = 0.8;
    pRing.rotation.x = 1.1;
    const pOrb = new THREE.Mesh(pOrbGeo, brassMat);
    pOrb.position.set(0.54, 0.8, 0);
    pRing.add(pOrb);
    groups.personnalise.add(pCore, pRing);
    groups.personnalise.position.y = 0.1;

    Object.values(groups).forEach((g) => stageGroup.add(g));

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

      (Object.keys(groups) as GenderIdentity[]).forEach((key) => {
        const g = groups[key];
        const isCurrent = key === selectedRef.current;
        const targetScale = isCurrent ? 1 : 0.001;
        const nextScale = THREE.MathUtils.damp(g.scale.x, targetScale, 8, dt);
        g.scale.setScalar(nextScale);
        g.visible = nextScale > 0.02;
        if (g.visible && !prefersReducedMotion) {
          g.rotation.y = Math.sin(elapsed * 0.9) * 0.35;
          g.position.y = 0.12 + Math.sin(elapsed * 1.8) * 0.03;
        }
      });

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
      const w = container.clientWidth || 300;
      const h = container.clientHeight || 160;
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
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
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
        <GenderSvgFallback selectedGender={selectedGender} />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FDECE9] via-[#FDF8F5] to-[#F3E4EA] ${className}`}
      role="img"
      aria-label={`Sculpture 3D interactive illustrant le choix : ${selectedGender}`}
    >
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
};
