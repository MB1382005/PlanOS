import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AvatarMood } from './RobotAvatar';

interface Props {
  modelUrl: string;
  mood: AvatarMood;
  isRunning: boolean;
  scale?: number;
}

const MOOD_COLORS: Record<AvatarMood, number> = {
  work: 0x818cf8,
  university: 0x38bdf8,
  self_dev: 0xc084fc,
  distraction: 0xef4444,
  idle: 0x64748b,
  neutral: 0x10b981,
  celebrate: 0xfbbf24,
};

export const Character3D: React.FC<Props> = ({
  modelUrl,
  mood,
  isRunning,
  scale = 1,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const moodRef = useRef<AvatarMood>(mood);
  const runningRef = useRef<boolean>(isRunning);
  const scaleRef = useRef<number>(scale);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    runningRef.current = isRunning;
  }, [isRunning]);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 200;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    camera.position.set(0, 1.2, 3.8);
    camera.lookAt(0, 0.9, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 1.1);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(2.5, 4, 3.5);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(MOOD_COLORS[moodRef.current], 3.5, 10);
    rimLight.position.set(-2, 2.2, -1.8);
    scene.add(rimLight);

    const ringGeo = new THREE.RingGeometry(0.7, 0.84, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: MOOD_COLORS[moodRef.current],
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    });
    const floorRing = new THREE.Mesh(ringGeo, ringMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.01;
    scene.add(floorRing);

    const root = new THREE.Group();
    scene.add(root);

    let mixer: THREE.AnimationMixer | null = null;
    const loader = new GLTFLoader();
    loader.load(modelUrl, (gltf) => {
      const model = gltf.scene;
      // Auto-normalize height to ~1.75 units and center on floor
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const normScale = 1.75 / maxDim;
      model.scale.setScalar(normScale);

      const newBox = new THREE.Box3().setFromObject(model);
      const center = newBox.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= newBox.min.y;

      root.add(model);

      // Play embedded skeletal animations if present in the GLB
      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
      }
    });

    let isDragging = false;
    let prevX = 0;
    let userYaw = 0;

    const onDown = (e: MouseEvent) => {
      isDragging = true;
      prevX = e.clientX;
    };
    const onMove = (e: MouseEvent) => {
      if (!isDragging) return;
      userYaw += (e.clientX - prevX) * 0.015;
      prevX = e.clientX;
    };
    const onUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    const clock = new THREE.Clock();
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      const t = clock.elapsedTime;
      if (mixer) mixer.update(dt);

      const targetColor = MOOD_COLORS[moodRef.current] || 0x10b981;
      rimLight.color.setHex(targetColor);
      ringMat.color.setHex(targetColor);

      const s = scaleRef.current;
      root.scale.setScalar(s);

      if (runningRef.current) {
        const orbit = t * 1.6;
        root.position.x = Math.sin(orbit) * 0.4;
        root.position.z = Math.cos(orbit) * 0.2;
        root.position.y = Math.abs(Math.sin(t * 10)) * 0.14;
        root.rotation.y = orbit + Math.PI / 2 + userYaw;
        root.rotation.x = 0.16;
      } else {
        root.position.x *= 0.88;
        root.position.z *= 0.88;
        root.position.y = Math.sin(t * 2.2) * 0.03;
        root.rotation.x = 0;
        root.rotation.y = userYaw + Math.sin(t * 0.7) * 0.2;
      }

      floorRing.rotation.z = t * 0.5;
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(frameId);
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      renderer.dispose();
    };
  }, [modelUrl]);

  return (
    <div
      ref={mountRef}
      style={{ width: 190, height: 210, flexShrink: 0, userSelect: 'none' }}
      title="اسحب بالماوس عشان تلف الموديل الـ 3D بزاوية 360°"
    />
  );
};
