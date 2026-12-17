import * as T from 'three';
import { seedRandom } from '../../../shared/World.js';

// One tiny repeating noise lookup shared by the atmospheres, Veil and Rift.
// Lookup coordinates vary continuously with direction across all six sky faces.
export function clouds() {
  const pixels = new Uint8Array(256 * 256);
  const random = seedRandom(793);
  for (let i = 0; i < pixels.length; i++) pixels[i] = random() * 256;
  const tex = new T.DataTexture(pixels, 256, 256, T.RedFormat);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const noise = /* glsl */ `
  uniform sampler2D grain;
  uniform float time;
  float n(vec2 p) { return texture2D(grain,p/256.).r; }
  float cloud(vec2 p) {
    mat2 r = mat2(1.53,-1.48,1.48,1.53);
    float v = .5*n(p);
    p = r*p; v+=.25*n(p);
    p = r*p; v+=.125*n(p);
    p = r*p; v+=.0625*n(p);
    p = r*p; v+=.03125*n(p);
    return v;
  }
`;
const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const sky = /* glsl */ `
  varying vec3 ray;
  uniform float edge;
  uniform float fog;
  uniform float darkness;
  uniform vec3 parallax;
  ${noise}
  vec3 orb(vec3 bg,vec3 d,vec3 center,float r,bool broken) {
    vec3 pos = center + parallax;
    float b = dot(pos,d);
    if (b<0.) return bg;
    vec3 hit = (d*b-pos)/r;
    float h = length(hit);
    vec3 tilt = normalize(vec3(-.35,.93,.19));
    float nearSide = -sqrt(max(0.,1.-h*h));
    vec3 point = hit + d*nearSide;
    vec3 sun = normalize(vec3(-.64,.8,-.3));
    vec3 tint = broken?vec3(.96,.19,.04):vec3(.084,.57,1.);
    float light = clamp(.26+.96*dot(point,sun),.018,1.);
    if (h<1.39) bg += tint*exp(-abs(h-1.)*21.)*.24*(light+.09);
    if (h<1.) {
      vec2 p = point.xy + point.z*vec2(-.45,.4);
      if (broken) {
        float fissure = abs(dot(point,tilt)-.11+cloud(p*6.)*.38);
        float debris = cloud(floor(p*84.)/12.);
        if (fissure>.033 && (p.x<.29 || debris>.45)) {
          bg = mix(vec3(.035,.017,.06),vec3(.18,.101,.125),debris)*light;
          bg += tint*(.028/max(.018,fissure-.033)+max(0.,debris-.62)*.65);
        }
      } else {
        float v = dot(tilt,point);
        float turbulence = cloud(p*18.+time*.001);
        float stripes = cloud(vec2(v*31.+turbulence*.9,2.+p.x*.85));
        float thin = n(vec2(v*178.+turbulence*4.,2.));
        bg = mix(vec3(.029,.03,.11),vec3(.21,.55,.79),stripes*stripes)*light;
        bg += vec3(.30,.24,.29)*thin*stripes*light*.36;
        bg += vec3(.52,.22,.29)*smoothstep(.66,.82,stripes)*light;
        float shadow = length(point-sun*dot(point,tilt)/dot(sun,tilt));
        if (v<0. && shadow>1.2 && shadow<1.91) bg*=.56;
      }
      bg += tint*pow(h,11.)*(light+.055);
    }
    if (!broken && h<2.4 && abs(dot(d,tilt))>.001) {
      float offset = -dot(hit,tilt)/dot(d,tilt);
      vec3 ring = hit+d*offset;
      float u = length(ring);
      if (u>1.2 && u<2.1 && (h>1. || offset<nearSide)) {
        float bands = (.36+.64*n(vec2(u*210.,2.)))*n(vec2(u*13.,3.));
        float bright = smoothstep(1.2,1.27,u)*(1.-smoothstep(1.8,2.1,u));
        if (abs(u-1.62)<.033 || abs(u-1.83)<.021) bands*=.05;
        bg=mix(bg,mix(vec3(.08,.14,.43),vec3(.96,.68,.49),bands),bands*bright*.85);
      }
    }
    return bg;
  }
  void main() {
    vec3 d = normalize(ray);
    vec2 p = d.xy + d.z*vec2(.39,.66);
    vec2 f = p * 3. + vec2(time*.003,0.);
    float warp = cloud(f);
    float dust = cloud(f*1.9+warp*2.);
    float arm = abs(dot(d,normalize(vec3(.38,.96,.13))) + (dust-.5)*.73);
    float plume = exp(-arm*3.8) * dust*dust;
    vec3 veil = mix(vec3(.035,.28,.605),vec3(.495,.029,.395),smoothstep(.25,.74,warp));
    vec3 bg = vec3(.002,.004,.017)+veil*plume*.58;
    bg += vec3(.064,.024,.18)*max(0.,warp-.39)*.26;
    bg *= 1.-smoothstep(.43,.75,cloud(f*3.+dust))*.66;
    // Distant spiral galaxy seen obliquely.
    if (d.z>.5) {
      vec2 g = (d.xy-vec2(-.28,.35))*mat2(1.,-1.2,.6,2.2);
      float l=length(g);
      bg+=vec3(.44,.27,.53)*exp(-l*10.)*(.38+.4*sin(atan(g.x,g.y)*2.+sqrt(l)*24.+dust));
      bg+=vec3(1.,.69,.44)*exp(-l*52.)*.65;
    }
    float s = length(d-normalize(vec3(-.96,.35,-.76)));
    bg += vec3(1.,.47,.153)*(.65*exp(-s*11.)+6.*exp(-s*112.));
    bg=orb(bg,d,normalize(vec3(.95,.42,-.98)),.355,false);
    bg=orb(bg,d,normalize(vec3(-.84,-.38,.76)),.265,true);
    bg=mix(bg,vec3(.013,.19,.21),fog*(.28+dust*.72));
    bg=mix(bg,vec3(.012,.001,.038),darkness*.84);
    bg+=vec3(.12,.52,.73)*edge*pow(abs(sin(dust*18.+time+warp)),4.)*.34;
    gl_FragColor=vec4(bg,1.);
    ${output}
  }
`;

export function backdrop(uniforms) {
  const mesh = new T.Mesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
      fragmentShader: sky,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

// Stars and drifting mineral motes share a tiny point-sprite shader.
export function stars(count, radius, uniforms, motes = false) {
  const random = seedRandom(count);
  const geometry = new T.BufferGeometry();
  const positions = [],
    colors = [],
    sizes = [];
  const dir = new T.Vector3();
  const palette = motes ? [0x45fff0, 0x9076ff, 0xa3ffff] : [0xa9c9ff, 0xffbb8a, 0x807aff, 0xe1f4ff];
  const giant = new T.Vector3(0.95, 0.42, -0.98).normalize();
  const ember = new T.Vector3(-0.84, -0.38, 0.76).normalize();
  for (let i = 0; i < count; i++) {
    dir.setFromSphericalCoords(radius * (0.58 + 0.42 * random()), Math.acos(random() * 2 - 1), random() * 6.283);
    if (!motes && (dir.dot(giant) > dir.length() * 0.928 || dir.dot(ember) > dir.length() * 0.958)) {
      i--;
      continue;
    }
    positions.push(dir.x, dir.y, dir.z);
    const power = 0.1 + 0.88 * random() ** 2;
    colors.push(...new T.Color(palette[Math.floor(random() * palette.length)]).multiplyScalar(power).toArray());
    sizes.push(1.4 + random() ** 6 * 5);
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('size', new T.Float32BufferAttribute(sizes, 1));
  const points = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      vertexShader: `attribute float size; varying vec3 tint; uniform float time;
      void main(){
        tint=color*(.77+.22*sin(time*1.83+position.y));
        gl_PointSize=size;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `varying vec3 tint;uniform float darkness;uniform float fog;
      void main() {
        vec2 xy=gl_PointCoord-.5;
        float fade = 1.-smoothstep(.05,.5,length(xy));
        gl_FragColor=vec4(tint*(1.-.77*darkness-.2*fog),fade*fade);
        ${output}
      }`,
    }),
  );
  points.renderOrder = motes ? 0 : -90;
  return points;
}

// Disk surfaces face the viewer. Fragments beyond the dark core are translucent.
export function apparition(uniforms, type) {
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, haze: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    vertexShader: `varying vec2 xy;
      void main(){
        xy=position.xy*2.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying vec2 xy; uniform float haze;
      ${noise}
      void main() {
        float r=length(xy);
        if(r>1.) discard;
        float angle=atan(xy.y,xy.x);
        ${
          type === 'veil'
            ? `
          float haze=cloud(xy*3.+time*.018);
          float wisp=cloud(xy*6.+haze*2.);
          vec3 color=mix(vec3(.27,.039,.53),vec3(.04,.8,.67),smoothstep(.26,.76,haze));
          float alpha=(1.-smoothstep(.12,1.,r))*wisp*.7;
        `
            : `
          float theta=angle+time*.3-r*3.;
          float vortex=cloud(vec2(cos(theta),sin(theta))*5.+r*8.);
          float bands=abs(r-.365-vortex*.06);
          vec3 color = ${type === 'heart' ? 'mix(vec3(.02,1.,.85),vec3(.4,.073,1.),.5+.5*cos(angle*3.+time*.25))' : 'vec3(.36,.035,.87)'};
          float width=exp(-bands*8.);
          float thin=exp(-bands*126.);
          color *= (.24+vortex*vortex*1.5)*width;
          color += vec3(.86,1.,1.)*thin;
          color += vec3(.01,.31,.34)*pow(abs(sin(bands*57.+time*.73)),11.)*width;
          float alpha = (1.-smoothstep(.43,.98,r))*(.33+.67*width);
          if(r<.39){
            alpha=1.;
            color*=pow(r/.39,21.);
          }
          ${type === 'abyss' ? 'color*=vec3(.34,.07,.54);' : ''}
        `
        }
        gl_FragColor=vec4(color,alpha*haze);
        ${output}
      }`,
  });
  return new T.Mesh(new T.PlaneGeometry(1, 1), material);
}
