import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { SCULPTURE } from '../config';
import type { ClosedMesh } from '../sculpture/tube';
import { toPrintSpace } from './printSpace';

/**
 * Binary STL in millimetres, Z up: drop it straight into a slicer.
 * STL has no colour, so only the shape is exported.
 */
export function exportStl(mesh: ClosedMesh): Blob {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(toPrintSpace(mesh.positions, SCULPTURE.printHeightMm), 3),
  );
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  const data = new STLExporter().parse(new THREE.Mesh(geometry), { binary: true }) as DataView;
  geometry.dispose();
  return new Blob([data.buffer as ArrayBuffer], { type: 'model/stl' });
}

/**
 * Binary glTF (GLB) with vertex colours and a PBR material: opens in Blender,
 * online viewers, and AR Quick Look / Scene Viewer after conversion.
 */
export async function exportGlb(mesh: ClosedMesh): Promise<Blob> {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  if (mesh.colors) geometry.setAttribute('color', new THREE.BufferAttribute(mesh.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 });
  const object = new THREE.Mesh(geometry, material);
  object.name = 'SoundSculpture';
  const result = await new GLTFExporter().parseAsync(object, { binary: true });
  geometry.dispose();
  material.dispose();
  return new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
}
