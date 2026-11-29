"use client";

import { Canvas } from "@react-three/fiber";
import { ContactShadows, Environment, Float } from "@react-three/drei";
import { Suspense } from "react";

function Laptop() {
  return <Float speed={1.1} rotationIntensity={0.07} floatIntensity={0.16}>
    <group rotation={[-0.18, -0.12, 0]} position={[0, -0.16, 0]}>
      <mesh position={[0, 0.14, 0]} castShadow><boxGeometry args={[4.5, 2.85, 0.12]} /><meshStandardMaterial color="#17191c" metalness={0.78} roughness={0.25} /></mesh>
      <mesh position={[0, 0.14, 0.071]}><boxGeometry args={[4.28, 2.62, 0.012]} /><meshStandardMaterial color="#0b1012" emissive="#102a28" emissiveIntensity={0.45} roughness={0.45} /></mesh>
      <mesh position={[0, 1.43, 0.081]}><boxGeometry args={[0.88, 0.115, 0.018]} /><meshStandardMaterial color="#020303" roughness={0.2} /></mesh>
      <mesh position={[0, -1.35, -0.02]} rotation={[-0.12, 0, 0]} castShadow><boxGeometry args={[4.65, 0.12, 2.82]} /><meshStandardMaterial color="#8d9299" metalness={0.88} roughness={0.25} /></mesh>
      <mesh position={[0, -1.27, -0.32]}><boxGeometry args={[1.5, 0.02, 0.72]} /><meshStandardMaterial color="#777c83" metalness={0.5} roughness={0.45} /></mesh>
    </group>
  </Float>;
}

export default function DeviceScene() {
  return <Canvas camera={{ position: [0, 0, 7.5], fov: 35 }} dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }}>
    <ambientLight intensity={1.1} /><directionalLight position={[4, 5, 5]} intensity={2.3} castShadow />
    <Suspense fallback={null}><Laptop /><Environment preset="studio" /><ContactShadows position={[0, -2.8, 0]} opacity={0.32} scale={9} blur={2.6} /></Suspense>
  </Canvas>;
}
