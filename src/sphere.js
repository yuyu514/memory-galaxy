import * as THREE from 'three';
import { photos } from './photos.js';

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;

function roundedPlane(width, height, radius = 0.075) {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  const geometry = new THREE.ShapeGeometry(shape, 5);
  const positions = geometry.attributes.position;
  const uvs = geometry.attributes.uv;
  for (let i = 0; i < positions.count; i += 1) {
    uvs.setXY(i, (positions.getX(i) - x) / width, (positions.getY(i) - y) / height);
  }
  uvs.needsUpdate = true;
  return geometry;
}

export function createSphere(container, { onSelect, onProgress, onReady, onContextMenu }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 60);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(0xf5f5f2, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Drag to look around the gallery. Click a photograph to open it.');

  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress?.(loaded / total);
  const loader = new THREE.TextureLoader(manager);

  const aspects = photos.map(() => 1);
  let doneCount = 0;
  const totalTextures = photos.length;

  const textures = photos.map((photo, i) => {
    const texture = loader.load(
      photo.src,
      (tex) => {
        const img = tex.image;
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w && h) aspects[i] = w / h;
        onOneTextureDone();
      },
      undefined,
      () => onOneTextureDone(),
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  });

  const sceneGroup = new THREE.Group();
  scene.add(sceneGroup);

  const radius = 8;
  const rowHeight = 3;
  const gapX = 0.15;
  const startLat = 45;
  const endLat = -45;

  const totalPhotos = photos.length;
  const BASE_COUNT = 30;

  const BASE_RANGES = [
    [16, 26],
    [1, 12],
    [13, 27],
    [18, 30],
    [5, 16],
  ];

  const rows = BASE_RANGES.map(([from, to]) => {
    const order = [];
    for (let n = from; n <= to; n += 1) {
      const idx = (n - 1) % BASE_COUNT;
      if (idx < totalPhotos) order.push(idx);
    }
    return { order };
  });

  if (totalPhotos > BASE_COUNT) {
    for (let i = BASE_COUNT; i < totalPhotos; i += 1) {
      const rowIdx = Math.floor(Math.random() * rows.length);
      const order = rows[rowIdx].order;
      const insertAt = Math.floor(Math.random() * (order.length + 1));
      order.splice(insertAt, 0, i);
    }
  }

  const rowGroups = [];
  const latStep = (startLat - endLat) / (rows.length - 1);

  rows.forEach((config, rowIndex) => {
    const rowGroup = new THREE.Group();
    const currentLat = startLat - rowIndex * latStep;
    const phi = THREE.MathUtils.degToRad(currentLat);
    const physicalHeight = rowHeight * Math.cos(phi);
    rowGroup.userData = {
      phi,
      physicalHeight,
      config,
    };
    rowGroups.push({ group: rowGroup, autoSpeed: (rowIndex % 2 === 0 ? 1 : -1) * 0.0015 });
    sceneGroup.add(rowGroup);
  });

  function disposeGroupChildren(group) {
    while (group.children.length) {
      const child = group.children.pop();
      child.geometry.dispose();
      child.material.dispose();
    }
  }

  function rebuildRow(rowIndex) {
    const rowGroup = rowGroups[rowIndex].group;
    const { phi, physicalHeight, config } = rowGroup.userData;

    disposeGroupChildren(rowGroup);

    let totalRowWidth = 0;
    config.order.forEach((photoIndex) => {
      totalRowWidth += physicalHeight * aspects[photoIndex];
    });
    totalRowWidth += gapX * config.order.length;
    const angleWeight = TAU / totalRowWidth;

    let cursorAngle = 0;

    const addTile = (photoIndex) => {
      const tileW = physicalHeight * aspects[photoIndex];
      const segmentAngle = tileW * angleWeight;
      if (cursorAngle >= TAU) return false;

      const isLastTile = cursorAngle + segmentAngle > TAU;
      const finalSegmentAngle = isLastTile ? TAU - cursorAngle : segmentAngle;
      const theta = cursorAngle + finalSegmentAngle / 2;

      const geometry = roundedPlane(tileW, physicalHeight);
      const material = new THREE.MeshBasicMaterial({ map: textures[photoIndex] });
      const tile = new THREE.Mesh(geometry, material);
      tile.position.set(
        radius * Math.sin(theta) * Math.cos(phi),
        radius * Math.sin(phi),
        -radius * Math.cos(theta) * Math.cos(phi),
      );
      tile.lookAt(0, 0, 0);
      tile.userData.photoIndex = photoIndex;
      tile.userData.rowIndex = rowIndex;   // ← 新增：标记这张照片属于哪一行
      rowGroup.add(tile);

      cursorAngle += finalSegmentAngle + gapX * angleWeight;
      return true;
    };

    config.order.forEach((photoIndex) => addTile(photoIndex));

    let dupIndex = 0;
    while (cursorAngle < TAU - 0.01) {
      const photoIndex = config.order[dupIndex % config.order.length];
      if (!addTile(photoIndex)) break;
      dupIndex += 1;
    }
  }

  function onOneTextureDone() {
    doneCount += 1;
    if (doneCount === totalTextures) {
      rows.forEach((_, i) => rebuildRow(i));
      onReady?.();
    }
  }

  rows.forEach((_, i) => rebuildRow(i));

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const target = { x: 0 };
  const rowTargets = rowGroups.map((rg) => rg.group.rotation.y);

  let active = true;
  let hoveredRowIndex = -1;   // ← 悬停的行索引，-1 表示没有悬停
  let hoveredPhotoIndex = null;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let baseFov = 70;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const introStart = performance.now();
  let isInteracting = false;
  let mouseX = 0;
  let mouseY = 0;

  function intersections(event) {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const hits = [];
    rowGroups.forEach((rg) => {
      hits.push(...raycaster.intersectObjects(rg.group.children, false));
    });
    hits.sort((a, b) => a.distance - b.distance);
    return hits;
  }

  renderer.domElement.addEventListener('pointermove', (event) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    mouseX = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    mouseY = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  });

  function onPointerDown(event) {
    if (event.button === 2) {
      event.preventDefault();
      const hit = intersections(event)[0];
      if (hit && onContextMenu) {
        onContextMenu({
          photoIndex: hit.object.userData.photoIndex,
          x: event.clientX,
          y: event.clientY,
        });
      }
      return;
    }
    if (event.button !== 0) return;
    dragging = true;
    isInteracting = true;
    moved = false;
    startX = lastX = event.clientX;
    startY = lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.classList.add('is-dragging');
  }

  function onPointerMove(event) {
    if (!dragging) {
      const hit = intersections(event)[0];
      hoveredPhotoIndex = hit ? hit.object.userData.photoIndex : null;
      hoveredRowIndex = hit ? hit.object.userData.rowIndex : -1;   // ← 只记录行
      renderer.domElement.classList.toggle('is-over-photo', Boolean(hit));
      return;
    }
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;

    rowTargets.forEach((val, i) => { rowTargets[i] += dx * 0.0038; });
    target.x = clamp(target.x - dy * 0.0028, -0.5, 0.5);

    moved ||= Math.hypot(event.clientX - startX, event.clientY - startY) > 6;
    lastX = event.clientX;
    lastY = event.clientY;
  }

  function onPointerUp(event) {
    if (!dragging) return;
    dragging = false;
    isInteracting = false;
    renderer.domElement.classList.remove('is-dragging');
    if (renderer.domElement.hasPointerCapture(event.pointerId)) {
      renderer.domElement.releasePointerCapture(event.pointerId);
    }
    if (!moved) {
      const hit = intersections(event)[0];
      if (hit) onSelect(hit.object.userData.photoIndex);
    }
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', () => {
    dragging = false;
    isInteracting = false;
    renderer.domElement.classList.remove('is-dragging');
  });
  renderer.domElement.addEventListener('wheel', (event) => {
    event.preventDefault();
    const delta = (event.deltaY + event.deltaX) * 0.00045;
    rowTargets.forEach((val, i) => { rowTargets[i] += delta; });
  }, { passive: false });

  renderer.domElement.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') rowTargets.forEach((_, i) => rowTargets[i] -= 0.16);
    if (event.key === 'ArrowRight') rowTargets.forEach((_, i) => rowTargets[i] += 0.16);
    if (event.key === 'ArrowUp') target.x = clamp(target.x + 0.09, -0.5, 0.5);
    if (event.key === 'ArrowDown') target.x = clamp(target.x - 0.09, -0.5, 0.5);
  });

  function resize() {
    const { width, height } = container.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    baseFov = width < 700 ? 78 : 70;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function animate(now) {
    requestAnimationFrame(animate);
    if (!active) return;

    // ← 只有当前悬停的行暂停，其他行继续转
    rowGroups.forEach((rg, i) => {
      if (isInteracting || reduceMotion) return;
      if (i === hoveredRowIndex) return;
      rowTargets[i] += rg.autoSpeed;
      if (rowTargets[i] > TAU) rowTargets[i] -= TAU;
      if (rowTargets[i] < 0) rowTargets[i] += TAU;
    });

    rowGroups.forEach((rg, i) => {
      rg.group.rotation.y += (rowTargets[i] - rg.group.rotation.y) * (reduceMotion ? 1 : 0.085);
    });

    const mouseTiltY = mouseX * 0.25;
    const mouseTiltX = mouseY * 0.25;
    const finalTargetX = clamp(target.x - mouseTiltX, -0.6, 0.6);
    const finalTargetY = -mouseTiltY;

    sceneGroup.rotation.x += (finalTargetX - sceneGroup.rotation.x) * (reduceMotion ? 1 : 0.05);
    sceneGroup.rotation.y += (finalTargetY - sceneGroup.rotation.y) * (reduceMotion ? 1 : 0.05);

    if (!reduceMotion && now - introStart < 1500) {
      const progress = Math.min((now - introStart) / 1500, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      camera.fov = baseFov + (1 - eased) * 8;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  return {
    setActive(value) {
      active = value;
      if (!active) {
        hoveredRowIndex = -1;
        hoveredPhotoIndex = null;
      }
      if (active) resize();
    },
  };
}