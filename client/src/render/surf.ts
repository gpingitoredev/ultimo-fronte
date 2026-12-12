import { asset } from '../asset';
import * as T from 'three';
import type { TerrainDef } from '@uf/shared';

/** Risacca, creste e anelli dei passi sullo stesso materiale illuminato dal cielo della scena. */
export class Surf {
  readonly mesh: T.Mesh;
  private clock = { value: 0 };
  private ripples = Array.from({ length: 10 }, () => new T.Vector4(0, 0, -5, 0));
  private cursor = 0;

  constructor(t: TerrainDef, colors = { shallow: 0x3a7f8c, deep: 0x184460, foam: 0xe6f1e6 }) {
    const level = t.seaLevel!;
    const geo = waterGrid(t, level);
    const normal = new T.TextureLoader().load(asset('textures/water_n.png'));
    normal.wrapS = normal.wrapT = T.RepeatWrapping;
    const mat = new T.MeshStandardMaterial({
      color: 0xffffff, transparent: true, depthWrite: false, roughness: .21, normalMap: normal,
      side: T.DoubleSide, forceSinglePass: true,
    });
    mat.name = 'Risacca';
    mat.onBeforeCompile = shader => {
      shader.uniforms.uSurfTime = this.clock;
      shader.uniforms.uRipples = { value: this.ripples };
      for (const [k, v] of Object.entries(colors)) shader.uniforms[`u_${k}`] = { value: new T.Color(v) };
      const common = `
        uniform float uSurfTime;
        varying vec2 vCoast;
        varying float vDepth;
        varying float vCrest;
        varying vec2 vSlope;
      `;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float bathymetry;\n' + common)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vCoast = position.xz;
          float t = uSurfTime;
          float curl = position.x * .45 + .22 * t;
          float front = position.z * 1.21 + position.x * .135 + t * 1.65 + .52 * sin(curl);
          float crossWave = position.z * 2.44 - position.x * .62 + t * 2.57;
          float longWave = position.z * .68 - position.x * .06 + t * 1.11;
          float swell = sin(front);
          float chop = sin(crossWave);
          float breaker = sin(longWave);
          float amplitude = (1.0 - smoothstep(97.0, 165.0, position.z))
                          * (1.0 - smoothstep(85.0, 155.0, abs(position.x)));
          float dy = amplitude * (.076 * swell + .026 * chop + .05 * breaker);
          // Derivate della stessa superficie, in coordinate tangenti (u = x, v = -z).
          vSlope = amplitude * (
            .076 * cos(front) * vec2(-.135 - .234 * cos(curl), 1.21) +
            .026 * cos(crossWave) * vec2(.62, 2.44) +
            .05 * cos(longWave) * vec2(.06, .68));
          transformed.y += dy;
          vDepth = bathymetry + dy;
          vCrest = (swell * .61 + chop * .22 + breaker * .17) * amplitude;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + common + 'uniform vec4 uRipples[10];\nuniform vec3 u_shallow;\nuniform vec3 u_deep;\nuniform vec3 u_foam;')
        .replace('#include <map_fragment>', `
          float t = uSurfTime;
          vec2 uv1 = vCoast * vec2(.117, .19) + t * vec2(.012, .039);
          vec2 uv2 = vec2(-vCoast.y, vCoast.x) * vec2(.353, .227) + t * vec2(-.041, .019);
          vec2 nA = texture2D(normalMap, uv1).xy * 2.0 - 1.0;
          vec2 nB = texture2D(normalMap, uv2).xy * 2.0 - 1.0;
          float flecks = clamp(.47 + nA.x*3.1 + nB.y*3.6 + nA.y*1.75, 0., 1.);
          float edge = vDepth + .108 * (flecks - .5);
          float froth = (1.0 - smoothstep(.034, .155, edge)) * (.38 + .62 * flecks);
          float peak = vCrest + .52 * (flecks - .5);
          froth += smoothstep(.58, .86, peak) * (.81 - .75 * smoothstep(.11, 1.2, edge));
          vec2 wake = vec2(0.);
          if (vCoast.y < 79.0 && abs(vCoast.x) < 79.) {
            for (int i = 0; i < 10; ++i) {
              vec4 r = uRipples[i];
              float life = (t-r.z) / 1.15;
              if (life > 0. && life < 1.) {
                vec2 delta = vCoast - r.xy;
                float dst = length(delta);
                float diff = dst - (.08 + life * r.w);
                float ring = (1.-smoothstep(.0, .068, abs(diff))) * (1.-life);
                froth += ring * (.45 + flecks);
                wake += delta / max(.05, dst) * ring;
              }
            }
          }
          froth = clamp(froth, 0., 1.);
          vec3 sea = mix(u_shallow, u_deep, smoothstep(.04, 2.8, edge));
          diffuseColor.rgb = mix(sea, u_foam, froth);
          diffuseColor.a = mix(.39, .985, smoothstep(.01, 1.08, vDepth));
          diffuseColor.a = mix(diffuseColor.a, .97, froth) * smoothstep(-.018, .027, vDepth);
        `)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.265, .74, froth);')
        .replace('#include <normal_fragment_maps>', `
          vec2 slope = vSlope + 1.25 * nA + .94 * vec2(nB.y, -nB.x) + .29 * wake;
          normal = normalize(tbn * vec3(slope, 1.0));
        `)
        .replace('#include <opaque_fragment>', `
          // Limita il picco HDR del disco solare prima del bloom, conservando il colore.
          float glint = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
          vec3 reflected = totalSpecular * (.62 / (1. + glint * .63));
          vec3 scatter = vec3(.004, .048, .067) * (1. - froth);
          outgoingLight = totalDiffuse + reflected + scatter;
          #include <opaque_fragment>
        `);
    };
    this.mesh = new T.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'sea';
    this.mesh.renderOrder = -2;
  }

  update(dt: number) {
    this.clock.value += dt;
  }

  splash(x: number, z: number, strength: number) {
    this.ripples[this.cursor].set(x, z, this.clock.value, .55 + Math.min(strength, 1) * .75);
    this.cursor = (this.cursor + 1) % this.ripples.length;
  }
}

/** Griglia densa vicino alla riva, anelli allargati fino all'orizzonte. */
function waterGrid(t: TerrainDef, level: number) {
  const edges = [94, 103, 116, 135, 160, 205, 275, 400, 675, 1250, 1950];
  const xs = [...edges].reverse().map(x => -x);
  for (let x = -90; x <= 90; x += .75) xs.push(x);
  xs.push(...edges);
  const zs: number[] = [];
  for (let z = 46; z <= 90; z += .5) zs.push(z);
  zs.push(...edges);
  const positions = [], uv = [], depth = [], indices = [];
  const n = xs.length;
  for (const z of zs) for (const x of xs) {
    const i = depth.length;
    positions.push(x, level, z);
    uv.push(x, -z);
    depth.push(z >= 95 ? 4 : level - t.height(x, z));
    if (i >= n && i % n !== 0) indices.push(i - n - 1, i - 1, i - n, i - n, i - 1, i);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('bathymetry', new T.Float32BufferAttribute(depth, 1));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
