import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { cityTraffic, rideControls } from './traffic.mjs';

function box(west, south, east, north) {
  return new THREE.Box2(new THREE.Vector2(west, south), new THREE.Vector2(east, north));
}

function distance(bounds, point, nearest) {
  return bounds.clampPoint(point, nearest).distanceTo(point);
}

function disposeScene(object) {
  const resources = new Set();
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    resources.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
    if (mesh.isInstancedMesh) resources.add(mesh);
  });
  object.removeFromParent();
  for (const resource of resources) resource.dispose();
}

function animateCanopy(material, uniforms) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform vec2 grovePhase;
      uniform vec2 baseGroveWind;
      uniform float groveGust;
      ${shader.vertexShader}`.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec3 root = (modelMatrix * instanceMatrix[3]).xyz;
      vec2 site = vec2(root.x, -root.z) + baseGroveWind * 0.4;
      float front = grovePhase.x + 6.2831853 * dot(site, vec2(0.85, 0.53)) / 43.0;
      float eddy = grovePhase.y + 6.2831853 * dot(site, vec2(-0.39, 0.92)) / 16.0;
      float surge = 0.5 + 0.35 * sin(front) + 0.15 * sin(eddy);
      float scale = groveGust / max(length(baseGroveWind), 1.5);
      vec2 wind = baseGroveWind * (1.0 + surge * scale)
        + vec2(-baseGroveWind.y, baseGroveWind.x) * (0.24 * scale * surge * sin(eddy));
      float speed = length(wind);
      float reach = length(instanceMatrix[1].xyz) * position.y * position.y * 0.215 * tanh(speed * speed / 290.0);
      vec3 motion = vec3(wind.x, 0.0, -wind.y) * (reach / max(speed, 0.001));
      mvPosition += viewMatrix * vec4(motion, 0.0);
      gl_Position = projectionMatrix * mvPosition;
      `);
  };
}

function growWoodland(plants, uniforms) {
  const grove = new THREE.Group();
  const colors = [0x315339, 0x4c723b, 0x677c46];
  const pose = new THREE.Object3D();
  for (const [kind, tint] of colors.entries()) {
    const group = plants.filter(plant => plant[0] === kind);
    if (!group.length) continue;
    const log = new THREE.CylinderGeometry(0.025, 0.04, 0.64, 7, 4).translate(0, 0.32, 0);
    const crown = kind === 0
      ? new THREE.ConeGeometry(0.245, 0.76, 8, 5).translate(0, 0.62, 0)
      : new THREE.IcosahedronGeometry(0.5, 1).scale(kind === 1 ? 0.82 : 1.15, 0.76, 0.78).translate(0, 0.62, 0);
    for (const [geometry, color] of [[log, 0x514130], [crown, tint]]) {
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
      animateCanopy(material, uniforms);
      const batch = new THREE.InstancedMesh(geometry, material, group.length);
      for (const [index, [, east, north, up, height, yaw]] of group.entries()) {
        pose.position.set(east, up, -north);
        pose.rotation.y = yaw;
        pose.scale.setScalar(height);
        pose.updateMatrix();
        batch.setMatrixAt(index, pose.matrix);
      }
      batch.computeBoundingSphere();
      batch.boundingSphere.radius += 3;
      grove.add(batch);
    }
  }
  return grove;
}

export async function landscape(scene, geography, grid, foliage, waterLevel) {
  const origin = geography?.placement ?? { east: 0, north: 0, up: 0, span: 56 };
  const water = box(-origin.span / 2, -(geography ? origin.span : 34) / 2, origin.span / 2, (geography ? origin.span : 34) / 2);
  const localBounds = bounds => box(bounds.westMeters - origin.east, origin.north - bounds.northMeters,
    bounds.eastMeters - origin.east, origin.north - bounds.southMeters);
  const bounds = geography ? localBounds(geography.landscape?.bounds ?? grid) : water.clone().expandByScalar(4);
  const offset = new THREE.Vector3(-origin.east, -origin.up, origin.north);
  const tiles = [];
  const loader = new GLTFLoader();
  const colliders = new Set();
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const down = new THREE.Vector3(0, -1, 0);
  const rayOrigin = new THREE.Vector3();
  const point = new THREE.Vector2();
  const nearest = new THREE.Vector2();
  const uniforms = { grovePhase: { value: new THREE.Vector2() }, baseGroveWind: { value: new THREE.Vector2() }, groveGust: { value: 0 } };
  let pending = false;
  let unavailable = 0;
  let buoy;
  const buoyPoint = new THREE.Vector2();
  let beach;
  let shadeGround;

  function dressTerrain(tile, mesh) {
    if (!shadeGround || !tile.ground) return;
    // A combined district can have many building meshes beside the terrain.
    if (tile.path === 'district.glb') {
      const signature = geography.city.terrainMesh;
      const geometry = mesh.geometry;
      if (geometry.attributes.position.count !== signature.vertices || geometry.index?.count !== signature.indices) return;
      geometry.computeBoundingBox();
      if (geometry.boundingBox.min.distanceTo(new THREE.Vector3(...signature.min)) >= .03 ||
          geometry.boundingBox.max.distanceTo(new THREE.Vector3(...signature.max)) >= .03) return;
    }
    shadeGround(mesh);
  }

  function describe(path, grid, ground) {
    const limits = localBounds(grid);
    return { path, limits, keep: limits.intersectsBox(water.clone().expandByScalar(2)), ground, meshes: [] };
  }

  async function load(tile) {
    const { scene: model } = await loader.loadAsync('./' + tile.path);
    const root = new THREE.Group();
    root.position.copy(offset);
    root.add(model);
    if (tile.street) {
      try {
        root.add((await loader.loadAsync('./' + tile.street)).scene);
      } catch (error) {
        disposeScene(model);
        throw error;
      }
    }
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      if (!mesh.geometry.boundsTree) mesh.geometry.boundsTree = new MeshBVH(mesh.geometry, { indirect: true });
      mesh.raycast = acceleratedRaycast;
      dressTerrain(tile, mesh);
      tile.meshes.push(mesh);
      colliders.add(mesh);
    });
    const plants = foliage?.groups.find(group => group.model === tile.path)?.plants;
    if (plants?.length) root.add(growWoodland(plants, uniforms));
    scene.add(root);
    root.updateMatrixWorld(true);
    tile.node = root;
    if (tile.overview) tile.overview.visible = false;
  }

  async function loadOverview(record) {
    const { scene: model } = await loader.loadAsync('./' + record.file);
    const bindings = record.tiles.map(({ model: path, node }) => [tiles.find(tile => tile.ground && tile.path === path), model.getObjectByName(node)]);
    if (bindings.length !== tiles.filter(tile => tile.ground).length || new Set(bindings.map(([tile]) => tile)).size !== bindings.length ||
        new Set(bindings.map(([, mesh]) => mesh)).size !== bindings.length || bindings.some(([tile, mesh]) => !tile || !mesh?.isMesh)) {
      disposeScene(model);
      throw new Error('The terrain overview does not match the saved landscape.');
    }
    for (const [tile, mesh] of bindings) tile.overview = mesh;
    model.position.copy(offset);
    scene.add(model);
  }

  if (geography) {
    tiles.push(describe(geography.city && !geography.city.chunks ? 'district.glb' : 'terrain.glb', grid, true));
    for (const neighbor of geography.landscape?.neighbors ?? []) tiles.push(describe(neighbor.model, neighbor.grid, true));
    for (const street of geography.city?.streets?.models ?? []) tiles[street.tile - 1].street = street.model;
    for (const chunk of geography.city?.chunks ?? []) tiles.push(describe(chunk.model, chunk.bounds, false));
    const overview = geography.landscape?.overview;
    if (overview) await loadOverview(overview).catch(error => console.warn('Terrain overview unavailable. ' + error.message));
    for (const tile of tiles.filter(tile => tile.keep)) await load(tile);
  } else {
    const sand = new THREE.Mesh(new THREE.BoxGeometry(55.8, 0.85, 5), new THREE.MeshStandardMaterial({ color: 0x99896c }));
    sand.position.set(0, waterLevel - 0.06, -15.8);
    scene.add(sand);
    beach = sand;
    sand.updateMatrixWorld(true);
    colliders.add(sand);
  }
  const rayHeight = Math.max(waterLevel, geography?.elevation.max ?? 0,
    (geography?.city?.highestRoof ?? -Infinity) - origin.up) + 20;
  const ground = tiles.filter(tile => tile.ground);
  const traffic = geography?.traffic && cityTraffic(scene, (await loader.loadAsync('./traffic.glb')).scene,
    geography.traffic, (x, z) => {
      point.set(x, z);
      return ground.some(tile => tile.street && tile.node && tile.limits.containsPoint(point));
    }, rideControls(geography.traffic.count));
  const relief = ground.length === 1 ? ground[0].meshes.map(mesh => mesh.geometry)
    : ground.every(tile => tile.overview) ? ground.map(tile => tile.overview.geometry) : [];

  return {
    beach,
    shadeTerrain(paint) {
      shadeGround = paint;
      for (const tile of ground) {
        if (tile.overview) paint(tile.overview);
        for (const mesh of tile.meshes) dressTerrain(tile, mesh);
      }
    },
    origin, bounds, water, relief, highPoint: rayHeight - 20 - waterLevel,
    reserveShot(samples) {
      // Hold the corridor and the subject across the take so moving through a
      // tile seam cannot evict either. Release on close, review or manual mode.
      if (!samples) { this.shot = null; return; }
      const required = tiles.filter(tile => samples.some(({ east, north }) =>
        distance(tile.limits, point.set(east, -north), nearest) <= 350));
      for (const tile of required) {
        if (tile.failed) { tile.failed = false; unavailable--; }
      }
      this.shot = { required, focus: { x: samples[0].east, z: -samples[0].north } };
      return () => required.some(tile => tile.failed) ? 'failed' :
        required.every(tile => tile.node) ? 'ready' : 'loading';
    },
    traffic,
    trackBuoy(position) { buoy = position; },
    loadedAt(x, z) {
      point.set(x, z);
      return tiles.every(tile => tile.node || !tile.limits.containsPoint(point));
    },
    destination(x, z) {
      point.set(x, z);
      const required = tiles.filter(tile => tile.limits.containsPoint(point));
      if (!required.some(tile => tile.ground)) return null;
      for (const tile of required) {
        if (tile.failed) { tile.failed = false; unavailable--; }
      }
      return required;
    },
    height(x, z) {
      rayOrigin.set(x, rayHeight, z);
      ray.set(rayOrigin, down);
      return ray.intersectObjects([...colliders], false)[0]?.point.y ?? -Infinity;
    },
    landingHeight(x, z, destination) {
      const exact = this.height(x, z);
      if (Number.isFinite(exact)) return exact;
      // Float32 mesh edges may lie up to 5 mm inside their saved grid. Only move
      // the fallback ray into the tile, leaving the requested camera position intact.
      const { min, max } = destination.find(tile => tile.ground).limits;
      const insideX = THREE.MathUtils.clamp(x, min.x + 0.01, max.x - 0.01);
      const insideZ = THREE.MathUtils.clamp(z, min.y + 0.01, max.y - 0.01);
      return this.height(insideX, insideZ);
    },
    resident(x, z) {
      point.set(x, z);
      return !geography || tiles.some(tile => tile.ground && tile.node && tile.limits.containsPoint(point));
    },
    stream(focus, destination = []) {
      if (this.shot) {
        focus = this.shot.focus;
        destination = this.shot.required;
      } else if (traffic?.camera.focus) focus = traffic.camera.focus;
      point.set(focus.x, focus.z);
      if (buoy) buoyPoint.set(buoy.x, buoy.z);
      // Keep the current view resident until the new ground and any overlapping city chunks are ready.
      let next = destination.find(tile => !tile.node && !tile.failed);
      let nearestDistance = next ? 0 : 580;
      for (const tile of tiles) {
        if (tile.keep || tile.failed || destination.includes(tile)) continue;
        const range = distance(tile.limits, point, nearest);
        if (buoy && tile.node && distance(tile.limits, buoyPoint, nearest) < 8) continue;
        if (tile.node && range > 770) {
          for (const mesh of tile.meshes) colliders.delete(mesh);
          tile.meshes.length = 0;
          disposeScene(tile.node);
          tile.node = null;
          if (tile.overview) tile.overview.visible = true;
        }
        if (!tile.node && range < nearestDistance) {
          next = tile;
          nearestDistance = range;
        }
      }
      if (next && !pending) {
        pending = true;
        load(next).catch(() => {
          next.failed = true;
          unavailable++;
        }).finally(() => { pending = false; });
      }
      return { pending, unavailable, failed: destination.some(tile => tile.failed), ready: destination.every(tile => tile.node) };
    },
    wind(profile, state) {
      traffic?.update(profile.keyframes, state.time);
      const x = origin.east - state.windDriftEast;
      const y = origin.north - state.windDriftNorth;
      const phase = profile.seed % 997 / 997 * Math.PI * 2;
      uniforms.grovePhase.value.set(((0.85 * x + 0.53 * y) * Math.PI * 2 / 43 + phase) % (Math.PI * 2),
        ((-0.39 * x + 0.92 * y) * Math.PI * 2 / 16 - phase) % (Math.PI * 2));
      uniforms.baseGroveWind.value.set(state.baseWindEast, state.baseWindNorth);
      uniforms.groveGust.value = state.gustStrength;
    }
  };
}
