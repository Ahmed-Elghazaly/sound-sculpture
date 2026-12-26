import * as THREE from 'three';

const VERTEX = /* glsl */ `
  attribute float life;
  attribute vec3 tint;
  varying float vLife;
  varying vec3 vTint;
  uniform float pixelRatio;
  void main() {
    vLife = life;
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // Perspective size attenuation, shrinking as the spark dies.
    gl_PointSize = pixelRatio * 26.0 * life / -mv.z;
  }
`;

const FRAGMENT = /* glsl */ `
  varying float vLife;
  varying vec3 vTint;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float glow = exp(-d * 4.0);
    // Over-bright on purpose: the bloom pass turns this into light.
    gl_FragColor = vec4(vTint * 3.0 * glow * vLife, glow * vLife);
  }
`;

/**
 * A fixed pool of glowing particles thrown off the growing edge on attacks
 * (plucks, consonants, drum hits). Simulated on the CPU, which is plenty for
 * ~1,500 points and keeps the shader trivial.
 */
export class Sparks {
  readonly object: THREE.Points;
  private readonly position: Float32Array;
  private readonly velocity: Float32Array;
  private readonly life: Float32Array;
  private readonly tint: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private cursor = 0;

  constructor(private readonly capacity: number) {
    this.position = new Float32Array(capacity * 3);
    this.velocity = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.tint = new Float32Array(capacity * 3);
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geometry.setAttribute('life', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { pixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.object = new THREE.Points(this.geometry, this.material);
    this.object.frustumCulled = false;
  }

  setPixelRatio(ratio: number): void {
    this.material.uniforms.pixelRatio!.value = ratio;
  }

  /** Emit `count` sparks from a ring of `radius` at height `y`. */
  burst(count: number, y: number, radius: number, color: THREE.Color, centerX = 0, centerZ = 0): void {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const angle = Math.random() * Math.PI * 2;
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);
      const speed = 0.4 + Math.random() * 0.9;
      this.position[i * 3] = centerX + dirX * radius;
      this.position[i * 3 + 1] = y;
      this.position[i * 3 + 2] = centerZ + dirZ * radius;
      this.velocity[i * 3] = dirX * speed;
      this.velocity[i * 3 + 1] = 0.3 + Math.random() * 0.8;
      this.velocity[i * 3 + 2] = dirZ * speed;
      this.life[i] = 0.7 + Math.random() * 0.3;
      this.tint[i * 3] = color.r;
      this.tint[i * 3 + 1] = color.g;
      this.tint[i * 3 + 2] = color.b;
    }
  }

  update(dt: number): void {
    const drag = Math.exp(-dt * 1.8);
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = Math.max(0, this.life[i]! - dt * 0.9);
      this.velocity[i * 3] = this.velocity[i * 3]! * drag;
      this.velocity[i * 3 + 1] = this.velocity[i * 3 + 1]! * drag - dt * 0.35;
      this.velocity[i * 3 + 2] = this.velocity[i * 3 + 2]! * drag;
      this.position[i * 3] = this.position[i * 3]! + this.velocity[i * 3]! * dt;
      this.position[i * 3 + 1] = this.position[i * 3 + 1]! + this.velocity[i * 3 + 1]! * dt;
      this.position[i * 3 + 2] = this.position[i * 3 + 2]! + this.velocity[i * 3 + 2]! * dt;
    }
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.attributes.life!.needsUpdate = true;
    this.geometry.attributes.tint!.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.geometry.attributes.life!.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
