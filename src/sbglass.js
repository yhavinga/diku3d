/**
 * Leaded glass with a room behind it: storybook's window shader
 * (../storybook src/world/arch.js GLASS_FRAG), on a three MeshStandardMaterial
 * so it takes diku3d's sun, sky and tone curve like every other surface.
 *
 * The storybook kit (src/sb) draws a pane as a quad with
 *   uv     metres across and up the pane from its lower left corner,
 *   color  (pane width, pane height, what is behind: 1 a room, 0.5 a shop
 *          window, 0 an open doorway),
 *   aSb    (the hour at which the household lights its lamp, its seed)
 * and bridge.js keeps all three through the Batcher. The shader carries the
 * line of sight through the pane into a room that is not built -- floor,
 * ceiling, side walls, a back wall with panelling and a picture, a lamp on a
 * table, curtains drawn back, a shop's wares on shelves -- and lights it when
 * the evening reaches the household's hour. Diamond quarries of old glass
 * each catch their own piece of sky, so an unlit window shimmers and never
 * reads as a hole.
 *
 * The evening is diku3d's: `setHour` is called from main.js wherever the sun
 * is set, with how dark it is (0 day .. 1 night) and the exposure of the hour.
 * Storybook's evening runs from golden hour to night only; its `windowGlow`
 * (0.35 golden hour, 0.6 sunset, 0.9 dusk, 1 night) is mapped onto the sun's
 * elevation here, so that at noon no pane is lit and by night about two
 * thirds are (arch.js cityHour).
 */

import * as THREE from 'three';
import { honourEnv } from './textures.js';

const FRAG = /* glsl */ `
{
  vec2 sz = max( vColor.rg, vec2( 0.05 ) );
  vec2 q = vSbUv / sz;
  float gKind = vColor.b;
  float gSeed = vSbE.y;
  // A pane's hour is the evening's measure at which it lights (arch.js cityHour): past one, never.
  float on = smoothstep( vSbE.x - 0.015, vSbE.x + 0.015, uWindowGlow );
  // An open doorway shows the fire inside at any hour.
  on = max( on, 0.3 * ( 1.0 - step( 0.25, gKind ) ) );

  // The pane's own axes in view space, from how uv (metres) changes across the screen.
  vec3 gP = - vViewPosition;
  vec3 gD1 = dFdx( gP ), gD2 = dFdy( gP );
  vec2 gU1 = dFdx( vSbUv ), gU2 = dFdy( vSbUv );
  vec3 gN = nonPerturbedNormal;
  vec3 gC2 = cross( gD2, gN ), gC1 = cross( gN, gD1 );
  vec3 gT = gC2 * gU1.x + gC1 * gU2.x;
  vec3 gB = gC2 * gU1.y + gC1 * gU2.y;
  float gInv = inversesqrt( max( max( dot( gT, gT ), dot( gB, gB ) ), 1e-16 ) );
  gT *= gInv; gB *= gInv;
  vec3 gV = normalize( gP );
  // The line of sight in the pane's frame: x along the wall, y up, z out of the room.
  vec3 gR = normalize( vec3( dot( gV, gT ), dot( gV, gB ), min( dot( gV, gN ), - 0.06 ) ) ) + vec3( 1e-5, 1e-5, 0.0 );

  // The room: no two alike in depth, width and height.
  float gDepth = mix( 2.4, 4.2, fract( gSeed * 11.3 ) );
  float gWide = mix( 0.4, 1.5, fract( gSeed * 5.9 ) );
  float gFloor = gKind < 0.25 ? 1.1 : ( gKind < 0.75 ? 0.75 : 0.95 );
  float gHead = mix( 0.3, 0.7, fract( gSeed * 3.1 ) );
  vec3 gO = vec3( vSbUv, 0.0 );
  vec3 gLo = vec3( - gWide, - gFloor, - gDepth ), gHi = vec3( sz.x + gWide, sz.y + gHead, 1.0 );
  vec3 gTs = ( mix( gHi, gLo, step( gR, vec3( 0.0 ) ) ) - gO ) / gR;
  float gHit = min( gTs.x, min( gTs.y, gTs.z ) );
  vec3 gH = gO + gR * gHit;
  float gY = gH.y + gFloor;
  vec3 gPaint = mix( vec3( 0.74, 0.66, 0.52 ), mix( vec3( 0.62, 0.68, 0.6 ), vec3( 0.78, 0.6, 0.48 ), step( 0.5, fract( gSeed * 9.7 ) ) ), step( 0.45, fract( gSeed * 4.3 ) ) );
  vec3 gPanel = vec3( 0.3, 0.19, 0.11 );
  vec3 gAlb;
  if ( gTs.z <= gHit + 1e-4 ) {
    // The back wall: panelling below, plaster above, a picture on it.
    gAlb = mix( gPanel, gPaint, smoothstep( 0.92, 0.96, gY ) );
    vec2 gPd = abs( gH.xy - vec2( sz.x * ( 0.15 + 0.7 * fract( gSeed * 6.1 ) ), 1.6 - gFloor ) ) - vec2( 0.28, 0.2 + 0.15 * fract( gSeed * 2.3 ) );
    float gEdge = max( gPd.x, gPd.y );
    gAlb = mix( gAlb, mix( vec3( 0.34, 0.4, 0.3 ), vec3( 0.2, 0.13, 0.07 ), step( - 0.035, gEdge ) ), step( gEdge, 0.0 ) );
  } else if ( gTs.y <= gHit + 1e-4 ) {
    // Floor boards, or the beams of the ceiling.
    gAlb = gR.y < 0.0
      ? vec3( 0.27, 0.17, 0.1 ) * ( 0.75 + 0.25 * step( 0.06, fract( gH.x * 5.5 ) ) )
      : mix( gPaint * 0.9, vec3( 0.16, 0.1, 0.06 ), step( 0.72, fract( gH.z * 1.7 + gSeed ) ) );
  } else {
    gAlb = mix( gPanel, gPaint * 0.92, smoothstep( 0.92, 0.96, gY ) );
  }

  // A lamp on a table somewhere in the room; its flame shows where the line of sight passes it.
  vec3 gL = vec3( sz.x * mix( 0.2, 0.8, fract( gSeed * 7.7 ) ), 1.15 - gFloor + 0.5 * fract( gSeed * 8.9 ), - gDepth * mix( 0.3, 0.6, fract( gSeed * 1.9 ) ) );
  vec3 gToL = gL - gH;
  float gFall = 1.0 / ( 1.0 + dot( gToL, gToL ) * 0.5 );
  vec3 gFromO = gL - gO;
  float gAlong = dot( gFromO, gR );
  vec3 gPerp = gFromO - gR * gAlong;
  float gFlame = exp( - dot( gPerp, gPerp ) * 90.0 ) * step( 0.0, gAlong ) * step( gAlong, gHit );

  // A shop sets its wares out on shelves behind the glass.
  float gWares = 0.0;
  if ( gKind > 0.25 && gKind < 0.75 ) {
    vec3 gS = gO + gR * ( 0.35 / - gR.z );
    float gRow = floor( gS.y / 0.5 );
    float gUp = gS.y - 0.5 * gRow - 0.06;
    float gCell = gS.x * 3.3 + gRow * 0.37;
    float gWhich = fract( floor( gCell ) * 0.618 + gSeed );
    vec2 gSize = vec2( 0.06 + 0.05 * fract( gWhich * 5.3 ), 0.07 + 0.09 * fract( gWhich * 9.1 ) );
    float gJar = step( length( vec2( ( fract( gCell ) - 0.5 ) / 3.3, gUp - gSize.y ) / gSize ), 1.0 ) * step( 0.2, gWhich );
    float gBoard = step( abs( gUp + 0.015 ), 0.015 );
    gWares = max( gJar, gBoard ) * step( 0.0, gS.x ) * step( gS.x, sz.x ) * step( 0.0, gS.y ) * step( gS.y, sz.y );
    vec3 gWareCol = mix( mix( vec3( 0.62, 0.36, 0.2 ), vec3( 0.78, 0.7, 0.52 ), step( 0.5, fract( gWhich * 3.7 ) ) ), vec3( 0.36, 0.44, 0.3 ), step( 0.78, fract( gWhich * 7.9 ) ) );
    gAlb = mix( gAlb, mix( gWareCol, vec3( 0.22, 0.14, 0.08 ), gBoard ), gWares );
    gFall = mix( gFall, 0.13, gWares );
    gH.z = mix( gH.z, - 0.35, gWares );
  }

  // Curtains hang in the plane of the glass, drawn back to the sides.
  float gSide = abs( q.x - 0.5 );
  float gDrawn = mix( 0.18, 0.36, fract( gSeed * 12.1 ) );
  float gCurt = step( 0.75, gKind ) * step( 0.3, fract( gSeed * 5.3 ) ) * smoothstep( gDrawn, gDrawn + 0.03, gSide + 0.012 * sin( q.y * 23.0 + gSeed * 40.0 ) );
  float gFold = 0.72 + 0.28 * sin( vSbUv.x * 70.0 + sin( q.y * 9.0 ) );
  vec3 gCloth = mix( vec3( 0.75, 0.7, 0.6 ), mix( vec3( 0.58, 0.4, 0.34 ), vec3( 0.46, 0.52, 0.44 ), step( 0.5, fract( gSeed * 2.9 ) ) ), step( 0.6, fract( gSeed * 6.7 ) ) ) * gFold;

  vec2 m = vSbUv / uGlass.y;
  float dl = min( abs( fract( m.x + m.y ) - 0.5 ), abs( fract( m.x - m.y ) - 0.5 ) );
  float gGlass = step( 0.25, gKind );
  float lead = mix( 1.0, smoothstep( 0.035, 0.075, dl ), gGlass );
  // A candle, a lamp, or a fire and a lamp: two rooms in five are dim and deep orange, a few blaze.
  float gSrc = fract( gSeed * 3.17 );
  float bright = gSrc < 0.4 ? mix( 0.3, 0.52, gSrc * 2.5 ) : ( gSrc < 0.86 ? mix( 0.62, 1.0, ( gSrc - 0.4 ) / 0.46 ) : mix( 1.25, 1.8, ( gSrc - 0.86 ) / 0.14 ) );
  bright *= 1.0 + ( gSrc < 0.4 ? 0.14 : 0.03 ) * sin( uTime * ( 4.0 + 7.0 * fract( gSeed * 8.3 ) ) + gSeed * 50.0 ) * sin( uTime * 1.7 + gSeed * 31.0 );
  vec3 gWarm = gSrc < 0.4 ? vec3( 1.0, 0.38, 0.08 ) : ( gSrc < 0.86 ? mix( vec3( 1.0, 0.50, 0.14 ), vec3( 1.0, 0.66, 0.28 ), fract( gSeed * 4.9 ) ) : vec3( 1.0, 0.46, 0.14 ) );
  vec3 gRoomLit = gAlb * gWarm * ( 0.1 + 2.4 * gFall ) + vec3( 1.0, 0.8, 0.5 ) * ( gFlame * 5.0 * ( 1.0 - gWares ) );
  vec3 gLit = mix( gRoomLit, gCloth * gWarm * 0.55, gCurt );
  // Old glass is neither clear nor clean: a lit pane glows of itself. Seen along the wall, or from
  // across a street, that glow is most of what shows of the room; from far off, all of it.
  float gGraze = 1.0 + gR.z, gAway = length( vViewPosition );
  gLit = mix( gLit, gWarm * 0.26, min( 0.22 + 0.6 * gGraze * gGraze + 0.4 * smoothstep( 8.0, 40.0, gAway ), 1.0 ) );
  float gFar = smoothstep( 40.0, 230.0, gAway );
  gLit = mix( gLit, pow( gWarm, vec3( 1.5 ) ) * 0.11, gFar ) * ( 1.0 + uGlass.z * gFar );
  totalEmissiveRadiance += gLit * ( on * bright * uGlass.x * ( 0.25 + 0.75 * lead ) );

  // By day the room is dim, darker the deeper one looks; curtains catch the light outside.
  vec3 gDay = gAlb * ( 0.05 + 0.3 * exp( gH.z * 0.45 ) );
  diffuseColor.rgb = mix( vec3( 0.03 ), mix( gDay, gCloth * 0.5, gCurt ), lead );
  // The sun on the pane does not light the room behind it as it lights the wall beside it: unlit glass is dark.
  diffuseColor.rgb *= mix( 0.4, 1.0, gCurt );
  // The leads are dull: seen along the wall they must not shine paler than the glass they hold.
  roughnessFactor = mix( 0.9, mix( 1.0, 0.06, gGlass ), lead );

  // Every quarry sits at its own small angle and catches its own piece of sky.
  float gQuarry = fract( sin( dot( floor( vec2( m.x + m.y, m.x - m.y ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  normal = normalize( normal + ( gT * ( gQuarry - 0.5 ) + gB * ( fract( gQuarry * 7.3 ) - 0.5 ) ) * ( 0.07 * gGlass ) );
  float gFres = pow( 1.0 - abs( dot( gV, gN ) ), 3.0 );
  totalEmissiveRadiance += uFogColor * ( gGlass * lead * ( 0.06 + 0.5 * gFres ) * ( 0.55 + 0.9 * gQuarry ) * ( 1.0 - 0.7 * on ) );
}`;

const uniforms = {
  // x: how bright a lit room is, y: the size of a quarry (m), z: how much brighter a window is from far off.
  uGlass: { value: new THREE.Vector4(1.0, 0.12, 2.6, 0) },
  uWindowGlow: { value: 0 },
  uTime: { value: 0 },
  uFogColor: { value: new THREE.Color(0.1, 0.11, 0.13) },
};

function makeGlass() {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.07, metalness: 0, envMapIntensity: 1.5,
  });
  material.name = 'sbglass';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSb;\nvarying vec2 vSbE;\nvarying vec2 vSbUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSbE = aSb;\n\tvSbUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uGlass;\nuniform float uWindowGlow;\nuniform float uTime;\nuniform vec3 uFogColor;\nvarying vec2 vSbE;\nvarying vec2 vSbUv;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG}`);
    if (!shader.fragmentShader.includes('gQuarry')) throw new Error('sbglass: the glass injection missed');
  };
  material.customProgramCacheKey = () => 'sbglass';
  // The pane's (w, h, kind) ride in the vertex colour, which three would
  // multiply into the albedo: the shader sets the albedo itself.
  material.userData.uvScale = 1;
  material.userData.sbglass = true;
  return honourEnv(material);
}

export const sbGlass = makeGlass();

/**
 * The hour, as diku3d's sky has it. `elevation` the sun's, degrees; `exposure`
 * the hour's tone-mapping exposure; `haze` the hour's horizon colour.
 *
 * windowGlow: nothing above 14 degrees of sun, storybook's golden hour (0.35)
 * at 8, its sunset (0.6) at 3, dusk (0.9) at -3 and night (1) from -6 down.
 * The brightness of a lit room follows the exposure down, so the panes keep
 * about one brightness on the screen through the evening and stay amber
 * (storybook World._applyLamps does the same).
 */
export function setSbGlassHour({ elevation, exposure, haze }) {
  // Mapped to diku3d's sun presets: noon 58° (0 lit), dusk 9.5° (~48% lit),
  // dawn 8° (~52% lit), night -8° (~68% lit, matching arch.js cityHour).
  const pts = [[18, 0], [13.5, 0.36], [9.5, 0.82], [3, 0.92], [-4, 1]];
  let g = elevation >= pts[0][0] ? 0 : 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [e0, g0] = pts[i], [e1, g1] = pts[i + 1];
    if (elevation <= e0 && elevation >= e1) { g = g0 + ((g1 - g0) * (e0 - elevation)) / (e0 - e1); break; }
  }
  uniforms.uWindowGlow.value = g;
  uniforms.uGlass.value.x = SB_GLASS_GAIN / Math.max(0.05, exposure);
  if (haze !== undefined) uniforms.uFogColor.value.set(haze).multiplyScalar(0.35);
}

/** How bright a lit room is against the exposure (calibrated against diku3d's own lit panes & ACES curve). */
export let SB_GLASS_GAIN = 0.88;
export function setSbGlassGain(k) { SB_GLASS_GAIN = k; }

export function tickSbGlass(seconds) { uniforms.uTime.value = seconds; }

/**
 * The glass of a lantern that lights nothing but itself: a festoon's jars, a
 * candle hanging from a stall's awning (storybook props.js litGlass). The
 * vertex colour is the glass by day and its light by night; `aSb.y` is how
 * far the evening must have come before its flame is lit, so a string of
 * them comes on jar by jar.
 */
const festoonUniforms = { uNight: { value: 0 }, uFestoon: { value: 1 }, uTime: uniforms.uTime };
function makeFestoon() {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0 });
  material.name = 'sbfestoon';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, festoonUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSb;\nvarying vec2 vSbE;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSbE = aSb;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uFestoon;\nuniform float uTime;\nvarying vec2 vSbE;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float sbLit = smoothstep( vSbE.y, vSbE.y + 0.07, uNight );
        float sbSeed = fract( dot( floor( vViewPosition * 3.0 ), vec3( 0.13, 0.71, 0.37 ) ) );
        float sbFlame = 0.88 + 0.12 * sin( uTime * ( 4.0 + 5.0 * sbSeed ) + sbSeed * 40.0 );
        totalEmissiveRadiance += diffuseColor.rgb * ( sbLit * sbFlame * uFestoon );
        // Unlit it is a piece of coloured glass in the shade of its own cap.
        diffuseColor.rgb *= 0.5;
      }`);
  };
  material.customProgramCacheKey = () => 'sbfestoon';
  material.userData.uvScale = 1;
  return honourEnv(material);
}
export const sbFestoon = makeFestoon();

/**
 * The same leaded glass seen from inside the room: daylight. Midgaard's
 * storybook rooms are solid boxes, so a window on the inner wall is a pane
 * with nothing behind it, and what it must show is the day -- bright sky in
 * the upper quarries, the warmer, dimmer fronts across the street in the
 * lower ones, every diamond of old glass a little brighter or duller than
 * its neighbour, the leads dark. By night it goes to a faint cool sheen.
 * `color` carries (pane width, pane height, 0) and `uv` metres, as a
 * storybook pane does; `uDay` and `uDayCol` follow the hour (setSbHour).
 */
const dayUniforms = {
  uDay: { value: 1 },
  uDayCol: { value: new THREE.Color(1.6, 1.7, 1.85) },
};
function makeDayPane() {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.1, metalness: 0, envMapIntensity: 0.6 });
  material.name = 'sbdaypane';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, dayUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSbUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSbUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDay;\nuniform vec3 uDayCol;\nvarying vec2 vSbUv;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec2 sz = max( vColor.rg, vec2( 0.05 ) );
        vec2 q = vSbUv / sz;
        vec2 m = vSbUv / 0.12;
        float dl = min( abs( fract( m.x + m.y ) - 0.5 ), abs( fract( m.x - m.y ) - 0.5 ) );
        float lead = smoothstep( 0.035, 0.075, dl );
        float quarry = fract( sin( dot( floor( vec2( m.x + m.y, m.x - m.y ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        // Through bottle glass the street is a blur: sky above a soft line, the fronts opposite below it.
        float hz = smoothstep( 0.22, 0.58, q.y + ( quarry - 0.5 ) * 0.1 );
        vec3 sky = uDayCol * mix( 0.9, 1.12, q.y );
        vec3 fronts = uDayCol * vec3( 0.62, 0.54, 0.44 );
        vec3 seen = mix( fronts, sky, hz ) * ( 0.78 + 0.44 * quarry );
        // The edge of every pane is a little darker: the reveal shades it.
        float rim = smoothstep( 0.0, 0.08, min( min( q.x, 1.0 - q.x ), min( q.y, 1.0 - q.y ) ) );
        totalEmissiveRadiance += seen * lead * uDay * ( 0.72 + 0.28 * rim );
        totalEmissiveRadiance += vec3( 0.012, 0.016, 0.026 ) * lead * ( 1.0 - uDay ) * ( 0.6 + 0.8 * quarry );
        diffuseColor.rgb = mix( vec3( 0.03, 0.028, 0.026 ), vec3( 0.05, 0.06, 0.07 ), lead );
        roughnessFactor = mix( 0.9, 0.08, lead );
      }`);
    if (!shader.fragmentShader.includes('uDayCol')) throw new Error('sbglass: the daylight pane injection missed');
  };
  material.customProgramCacheKey = () => 'sbdaypane';
  material.userData.uvScale = 1;
  return honourEnv(material);
}
export const sbDayPane = makeDayPane();

const setGlassHour = setSbGlassHour;
/** The lanterns follow the same evening as the windows. */
export function setSbHour(o) {
  setGlassHour(o);
  // Lanterns & festoons come on through golden hour / dusk (9.5° -> ~0.31,
  // lighting all street & wall lanterns with aSb.y = 0.08) and stay off by day.
  festoonUniforms.uNight.value = Math.min(1, Math.max(0, (15 - o.elevation) / 18));
  festoonUniforms.uFestoon.value = 1.15 / Math.max(0.05, o.exposure);
  // Daylight through a pane seen from indoors: full by midday (15°+), softer twilight at dusk (9.5°), gone by -3°.
  const day = Math.min(1, Math.max(0, (o.elevation + 3) / 18));
  dayUniforms.uDay.value = day;
  const k = SB_DAY_GAIN / Math.max(0.05, o.exposure);
  if (o.haze !== undefined) dayUniforms.uDayCol.value.set(o.haze);
  else dayUniforms.uDayCol.value.setRGB(0.8, 0.85, 0.92);
  dayUniforms.uDayCol.value.multiplyScalar(k);
}

/** How bright daylight through a pane is, seen from inside (against the exposure). */
export let SB_DAY_GAIN = 1.45;
export function setSbDayGain(k) { SB_DAY_GAIN = k; }
