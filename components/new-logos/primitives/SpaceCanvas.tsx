'use client';
// components/new-logos/primitives/SpaceCanvas.tsx — A 3D SPACE, DRAWN: the solids of a space primitive, from numbers
// already worked out (lib/new-logos/space.ts), never computed here. Math axes (z up) are drawn in Three's (y up) as
// (x, z, −y). Frames are drawn only when something changes (frameloop "demand"); the camera turns only when the
// space is selected, so an unselected space never takes the pointer from the canvas.
//
// Loaded only in the browser (Space.tsx imports it with ssr: false).

import { Canvas, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { EvalSolid, Section, Vec3 } from '@/lib/new-logos/space';
import type { Axis3 } from '@/lib/new-logos/primitives';

export interface Drawn {
  es: EvalSolid;
  /** a surface's grid (math coordinates) */
  grid?: { xs: number[]; ys: number[]; z: number[][]; zmin: number; zmax: number };
  /** a solid of revolution's (or a curve's) profile [x, f(x)] */
  profile?: [number, number][];
}
export interface DrawnSection {
  section: Section;
  /** its centre, in math coordinates, and the plane's axis */
  at: Vec3;
  axis: Axis3;
  /** a rectangle's sides run along these axes */
  along?: [Axis3, Axis3];
}
export interface SpaceCanvasProps {
  solids: Drawn[];
  ghosts: Drawn[];
  slice: { axis: Axis3; at: number; sections: DrawnSection[] } | null;
  extent: number;
  axes: boolean;
  view: 'iso' | 'front' | 'top' | 'side';
  /** bump to put the camera back */
  resetKey: number;
  interactive: boolean;
  colors: { ink: string; faint: string; accent: string; fill: string; ghost: string; bg: string };
}

/** math (x, y, z), z up → three (x, z, −y) */
const T = (p: Vec3): [number, number, number] => [p[0], p[2], -p[1]];

function cameraAt(view: SpaceCanvasProps['view'], d: number): [number, number, number] {
  switch (view) {
    case 'front':
      return [0, 0.0001, d];
    case 'top':
      return [0, d, 0.0001];
    case 'side':
      return [d, 0.0001, 0];
    default:
      return [d * 0.62, d * 0.5, d * 0.78];
  }
}

function Rig({ view, extent, resetKey }: { view: SpaceCanvasProps['view']; extent: number; resetKey: number }) {
  const { camera, invalidate, controls } = useThree();
  useEffect(() => {
    const d = extent * 3.4;
    camera.position.set(...cameraAt(view, d));
    camera.near = d / 200;
    camera.far = d * 20;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    const c = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
    c?.target?.set(0, 0, 0);
    c?.update?.();
    invalidate();
  }, [view, extent, resetKey, camera, invalidate, controls]);
  return null;
}

function material(kind: 'solid' | 'ghost' | 'wire', c: SpaceCanvasProps['colors'], double = false) {
  const side = double ? THREE.DoubleSide : THREE.FrontSide;
  if (kind === 'ghost') return <meshBasicMaterial color={c.ghost} transparent opacity={0.16} depthWrite={false} side={THREE.DoubleSide} />;
  if (kind === 'wire') return <meshBasicMaterial color={c.ink} wireframe transparent opacity={0.55} side={side} />;
  return <meshStandardMaterial color={c.fill} roughness={0.55} metalness={0.05} side={side} />;
}

function arrowQuat(from: Vec3, to: Vec3): THREE.Quaternion {
  const a = new THREE.Vector3(...T(from)), b = new THREE.Vector3(...T(to));
  const dir = b.sub(a).normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.lengthSq() ? dir : new THREE.Vector3(0, 1, 0));
}

function surfaceGeometry(grid: NonNullable<Drawn['grid']>): THREE.BufferGeometry {
  const { xs, ys, z } = grid;
  const pos: number[] = [];
  const idx: number[] = [];
  const at = (i: number, j: number) => j * xs.length + i;
  for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++) pos.push(...T([xs[i], ys[j], Number.isFinite(z[j][i]) ? z[j][i] : 0]));
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      // a cell is drawn only where the function is defined at all four corners
      if (![z[j][i], z[j][i + 1], z[j + 1][i], z[j + 1][i + 1]].every(Number.isFinite)) continue;
      idx.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function latheGeometry(profile: [number, number][], turn: number): THREE.BufferGeometry | null {
  const pts = profile.filter(([, y]) => Number.isFinite(y)).map(([x, y]) => new THREE.Vector2(Math.abs(y), x));
  if (pts.length < 2 || !(turn > 0)) return null;
  // turned about Three's y, then laid along the math x-axis (Three's x)
  const g = new THREE.LatheGeometry(pts, 96, 0, turn * Math.PI * 2);
  g.rotateZ(-Math.PI / 2);
  return g;
}

function SolidMesh({ d, style, c }: { d: Drawn; style: 'solid' | 'ghost' | 'wire'; c: SpaceCanvasProps['colors'] }) {
  const s = d.es;
  const { r, h, a, w, n } = s.dims;
  const dd = s.dims.d;
  const geo = useMemo(() => {
    if (s.kind === 'surface' && d.grid) return surfaceGeometry(d.grid);
    if (s.kind === 'revolve' && d.profile) return latheGeometry(d.profile, s.dims.turn);
    return null;
  }, [s.kind, d.grid, d.profile, s.dims.turn]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (s.error) return null;
  const p = s.pos;
  switch (s.kind) {
    case 'sphere':
      return (
        <mesh position={T(p)}>
          <sphereGeometry args={[r, 48, 24]} />
          {material(style, c)}
        </mesh>
      );
    case 'cube':
    case 'box':
      return (
        <mesh position={T(p)}>
          <boxGeometry args={s.kind === 'cube' ? [a, a, a] : [w, h, dd]} />
          {material(style, c)}
        </mesh>
      );
    case 'cylinder':
    case 'prism':
      return (
        <mesh position={T([p[0], p[1], p[2] + h / 2])}>
          <cylinderGeometry args={[r, r, h, s.kind === 'prism' ? n : 48, 1, false, Math.PI / 2]} />
          {material(style, c)}
        </mesh>
      );
    case 'cone':
      return (
        <mesh position={T([p[0], p[1], p[2] + h / 2])}>
          <coneGeometry args={[r, h, 48]} />
          {material(style, c)}
        </mesh>
      );
    case 'point':
      return (
        <mesh position={T(p)}>
          <sphereGeometry args={[r, 16, 8]} />
          <meshBasicMaterial color={style === 'ghost' ? c.ghost : c.accent} transparent={style === 'ghost'} opacity={style === 'ghost' ? 0.4 : 1} />
        </mesh>
      );
    case 'vector': {
      const tip = s.tip as Vec3;
      const len = Math.hypot(tip[0] - p[0], tip[1] - p[1], tip[2] - p[2]);
      if (!(len > 0)) return null;
      const head = Math.min(len * 0.25, 0.4);
      const back: Vec3 = [tip[0] - ((tip[0] - p[0]) / len) * head, tip[1] - ((tip[1] - p[1]) / len) * head, tip[2] - ((tip[2] - p[2]) / len) * head];
      const col = style === 'ghost' ? c.ghost : c.accent;
      return (
        <group>
          <Line points={[T(p), T(back)]} color={col} lineWidth={2.5} transparent={style === 'ghost'} opacity={style === 'ghost' ? 0.4 : 1} />
          <mesh position={T([(back[0] + tip[0]) / 2, (back[1] + tip[1]) / 2, (back[2] + tip[2]) / 2])} quaternion={arrowQuat(p, tip)}>
            <coneGeometry args={[head * 0.42, head, 18]} />
            <meshBasicMaterial color={col} transparent={style === 'ghost'} opacity={style === 'ghost' ? 0.4 : 1} />
          </mesh>
        </group>
      );
    }
    case 'plane': {
      const at = s.dims.at;
      const rot: [number, number, number] = s.axis === 'z' ? [-Math.PI / 2, 0, 0] : s.axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0];
      const pos: Vec3 = s.axis === 'x' ? [at, 0, 0] : s.axis === 'y' ? [0, at, 0] : [0, 0, at];
      return (
        <mesh position={T(pos)} rotation={rot}>
          <planeGeometry args={[6, 6]} />
          <meshBasicMaterial color={c.accent} transparent opacity={style === 'ghost' ? 0.06 : 0.14} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      );
    }
    case 'surface':
    case 'revolve':
      return geo ? (
        <mesh geometry={geo}>
          {material(style, c, true)}
        </mesh>
      ) : null;
    default:
      return null;
  }
}

/** A solid of revolution's profile, and a curve: drawn as the line y = f(x) in the x–y plane. */
function ProfileLine({ d, c, faint }: { d: Drawn; c: SpaceCanvasProps['colors']; faint?: boolean }) {
  const pts = (d.profile ?? []).filter(([, y]) => Number.isFinite(y)).map(([x, y]) => T([x, y, 0]));
  if (pts.length < 2) return null;
  return <Line points={pts} color={faint ? c.faint : c.accent} lineWidth={faint ? 1.5 : 2.5} dashed={!!faint} dashSize={0.12} gapSize={0.08} />;
}

function SectionOutline({ s, c }: { s: DrawnSection; c: SpaceCanvasProps['colors'] }) {
  const sec = s.section;
  const k = s.axis;
  const centre = s.at;
  const pts: [number, number, number][] = [];
  if ((sec.shape === 'circle' || sec.shape === 'sector') && sec.r) {
    // a ring in the plane perpendicular to the axis
    const N = 96;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const u = sec.r * Math.cos(t), v = sec.r * Math.sin(t);
      const p: Vec3 = k === 'z' ? [centre[0] + u, centre[1] + v, centre[2]] : k === 'x' ? [centre[0], centre[1] + u, centre[2] + v] : [centre[0] + u, centre[1], centre[2] + v];
      pts.push(T(p));
    }
  } else if (sec.shape === 'rect' && sec.w && sec.h && s.along) {
    const [ua, va] = s.along;
    const corner = (du: number, dv: number): [number, number, number] => {
      const p: Vec3 = [...centre] as Vec3;
      const ix = (x: Axis3) => (x === 'x' ? 0 : x === 'y' ? 1 : 2);
      p[ix(ua)] += du;
      p[ix(va)] += dv;
      return T(p);
    };
    const [hw, hh] = [sec.w / 2, sec.h / 2];
    pts.push(corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh), corner(-hw, -hh));
  }
  return pts.length > 1 ? <Line points={pts} color={c.accent} lineWidth={3} /> : null;
}

function SlicePlane({ axis, at, extent, c }: { axis: Axis3; at: number; extent: number; c: SpaceCanvasProps['colors'] }) {
  const rot: [number, number, number] = axis === 'z' ? [-Math.PI / 2, 0, 0] : axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0];
  const pos: Vec3 = axis === 'x' ? [at, 0, 0] : axis === 'y' ? [0, at, 0] : [0, 0, at];
  return (
    <mesh position={T(pos)} rotation={rot}>
      <planeGeometry args={[extent * 2.4, extent * 2.4]} />
      <meshBasicMaterial color={c.accent} transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function Axes({ extent, c }: { extent: number; c: SpaceCanvasProps['colors'] }) {
  const e = extent * 1.15;
  const lines: [Vec3, Vec3, string][] = [
    [[-e, 0, 0], [e, 0, 0], 'x'],
    [[0, -e, 0], [0, e, 0], 'y'],
    [[0, 0, -e * 0.25], [0, 0, e], 'z'],
  ];
  return (
    <group>
      <gridHelper args={[extent * 2, 10, c.faint, c.faint]} material-transparent material-opacity={0.25} />
      {lines.map(([a, b, name]) => (
        <group key={name}>
          <Line points={[T(a), T(b)]} color={c.faint} lineWidth={1} />
          <Html position={T(b)} center zIndexRange={[1, 0]} style={{ pointerEvents: 'none' }}>
            <span className="nl-space-axis">{name}</span>
          </Html>
        </group>
      ))}
    </group>
  );
}

export function SpaceCanvas(p: SpaceCanvasProps) {
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div ref={wrap} className="nl-space-gl">
      <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 38, position: cameraAt(p.view, p.extent * 3.4) }} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}>
        <ambientLight intensity={0.65} />
        <directionalLight position={[4, 8, 6]} intensity={0.9} />
        <directionalLight position={[-6, -2, -4]} intensity={0.25} />
        <Rig view={p.view} extent={p.extent} resetKey={p.resetKey} />
        <OrbitControls makeDefault enabled={p.interactive} enableZoom={p.interactive} enablePan={p.interactive} enableDamping={false} />
        {p.axes ? <Axes extent={p.extent} c={p.colors} /> : null}
        {p.ghosts.map((d) => (
          <SolidMesh key={`g-${d.es.id}`} d={d} style="ghost" c={p.colors} />
        ))}
        {p.solids.map((d) => (
          <group key={d.es.id}>
            <SolidMesh d={d} style={d.es.style} c={p.colors} />
            {d.es.kind === 'revolve' || d.es.kind === 'curve' ? <ProfileLine d={d} c={p.colors} faint={d.es.kind === 'revolve'} /> : null}
          </group>
        ))}
        {p.slice ? (
          <>
            <SlicePlane axis={p.slice.axis} at={p.slice.at} extent={p.extent} c={p.colors} />
            {p.slice.sections.map((s, k) => (
              <SectionOutline key={k} s={s} c={p.colors} />
            ))}
          </>
        ) : null}
      </Canvas>
    </div>
  );
}
