import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RENDER } from '../config';
import { frameSculpture } from './framing';

const BACKGROUND = new THREE.Color('#0d1715');

/**
 * The 3D "gallery": renderer, camera, orbit controls, lighting and
 * post-processing. It knows nothing about sound; the app hands it objects to
 * show and asks it to render.
 */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  /** A light that sits at the growing edge and takes its colour. */
  readonly tipLight = new THREE.PointLight(0xffffff, 0, 6, 1.6);

  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly resizeObserver: ResizeObserver;
  private userZoomed = false;
  private readonly inset = new THREE.Vector2();
  private readonly targetInset = new THREE.Vector2();
  private readonly onUserZoom = (): void => {
    this.userZoomed = true;
  };

  constructor(
    private readonly container: HTMLElement,
    reducedMotion: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER.maxPixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'A 3D sculpture shaped by sound. Drag to orbit, scroll or pinch to zoom.');
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
    this.camera.position.set(4.2, 2.6, 5.4);

    this.scene.background = BACKGROUND;
    this.scene.fog = new THREE.Fog(BACKGROUND, 14, 40);

    // Image-based lighting from a procedural studio gives the glossy surface
    // something to reflect without shipping an HDR file.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    pmrem.dispose();

    const key = new THREE.DirectionalLight('#fff1e0', 1.3);
    key.position.set(-4, 8, 5);
    const rim = new THREE.DirectionalLight('#7fd6ff', 0.9);
    rim.position.set(5, 3, -6);
    this.scene.add(key, rim, new THREE.HemisphereLight('#b9d3cc', '#0d1715', 0.35), this.tipLight);
    this.scene.add(createFloor());

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.autoRotate = !reducedMotion;
    this.controls.autoRotateSpeed = RENDER.autoRotateSpeed;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 40;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.target.set(0, 0.6, 0);
    canvas.addEventListener('wheel', this.onUserZoom, { passive: true });
    canvas.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length > 1) this.onUserZoom();
      },
      { passive: true },
    );

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      RENDER.bloomStrength,
      RENDER.bloomRadius,
      RENDER.bloomThreshold,
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(container);
    this.resize();
  }

  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  add(...objects: THREE.Object3D[]): void {
    this.scene.add(...objects);
  }

  setAutoRotate(on: boolean): void {
    this.controls.autoRotate = on;
  }

  /**
   * Keep the sculpture centred in the part of the screen not covered by
   * panels, by shifting the camera's view window (not the camera itself, so
   * orbiting still pivots around the sculpture). Insets are in CSS pixels.
   */
  setInsets(left: number, bottom: number): void {
    this.targetInset.set(left, bottom);
  }

  /** Forget manual zoom so the camera frames a fresh sculpture again. */
  resetView(): void {
    this.userZoomed = false;
  }

  /** Ease the camera so the sculpture stays framed as it grows. */
  follow(height: number, extent: number, dt: number): void {
    // Frame for the free part of the screen, not the whole canvas.
    const width = Math.max(1, this.container.clientWidth);
    const tall = Math.max(1, this.container.clientHeight);
    const freeWidth = Math.max(0.3, 1 - this.inset.x / width);
    const freeHeight = Math.max(0.3, 1 - this.inset.y / tall);
    const framing = frameSculpture(height, extent, this.camera.fov, this.camera.aspect, freeWidth, freeHeight);
    const k = 1 - Math.exp(-dt * 2.5);
    const target = this.controls.target;
    const dy = (framing.targetY - target.y) * k;
    target.y += dy;
    this.camera.position.y += dy;
    if (!this.userZoomed) {
      const offset = this.camera.position.clone().sub(target);
      const distance = offset.length();
      offset.setLength(distance + (framing.distance - distance) * k);
      this.camera.position.copy(target).add(offset);
    }
  }

  render(): void {
    if (this.inset.distanceTo(this.targetInset) > 0.5) {
      this.inset.lerp(this.targetInset, 0.12);
      this.applyViewOffset();
    }
    this.controls.update();
    this.composer.render();
  }

  /** Render a frame and capture it as a PNG. */
  async capture(): Promise<Blob> {
    this.render();
    // toBlob must run in the same task as the render: without
    // preserveDrawingBuffer the canvas is cleared once the frame is shown.
    return new Promise((resolve, reject) => {
      this.renderer.domElement.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('capture failed'));
      }, 'image/png');
    });
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private applyViewOffset(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    if (this.inset.x < 1 && this.inset.y < 1) this.camera.clearViewOffset();
    else this.camera.setViewOffset(width, height, -this.inset.x / 2, this.inset.y / 2, width, height);
    this.camera.updateProjectionMatrix();
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.applyViewOffset();
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
  }
}

/** A soft pool of light under the sculpture, drawn into a canvas texture. */
function createFloor(): THREE.Mesh {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(170, 225, 205, 0.32)');
    gradient.addColorStop(0.35, 'rgba(120, 190, 170, 0.12)');
    gradient.addColorStop(1, 'rgba(120, 190, 170, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(6, 64),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  return floor;
}

/** The glossy, iridescent material of the sculpture. */
export function createSculptureMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.2,
    iridescence: 0.35,
    iridescenceIOR: 1.35,
    // The top is open, so the inside is visible when looking down into it.
    side: THREE.DoubleSide,
  });
}
