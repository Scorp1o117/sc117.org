// The mountain, in WebGL: one photo, shown at four levels of precision, with a slanted wipe
// between two of them. Returns null when WebGL is missing; the plain picture stays then.

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision highp float;
uniform sampler2D photo;
uniform vec2 screen,size;
uniform float from,to,wipe,dpr,edge,fade;
float bayer2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}
float bayer(vec2 a){return (bayer2(a*.25)*.25+bayer2(a*.5))*.25+bayer2(a);}
// the photo, cropped like object-fit: cover and shaded where the text sits
vec3 shot(vec2 f){
  vec2 u=vec2(f.x/screen.x,1.-f.y/screen.y);
  float rs=screen.x/screen.y,ri=size.x/size.y,wide=step(1.,rs);
  vec2 c=rs>ri?vec2(1.,ri/rs):vec2(rs/ri,1.);
  vec2 k=rs>ri?vec2(0.,.62):vec2(.92,0.);
  float shade=mix(mix(.30,1.,smoothstep(.12,.34,abs(u.y-.42))),mix(.20,1.,smoothstep(.22,.74,u.x+abs(u.y-.36)*.35)),wide);
  shade*=mix(.42,1.,smoothstep(.0,.17,u.y));
  return texture2D(photo,u*c+(1.-c)*k).rgb*shade;
}
// level 0 is the photo, 1 to 3 have fewer and fewer tones in bigger and bigger cells
vec3 look(float level,vec2 f){
  if(level<.5)return shot(f);
  float n=level<1.5?9.:level<2.5?5.:level<3.5?3.:2.,cell=(level<1.5?1.:level<2.5?2.:3.)*dpr;
  vec2 c=floor(f/cell);
  vec3 o=shot((c+.5)*cell);
  if(level<1.5)return floor(o*(n-1.)+bayer(c))/(n-1.);
  float l=pow(dot(o,vec3(.3,.55,.15)),.72);
  l=clamp((l-.06)*1.12,0.,1.);
  float q=clamp(floor(l*(n-1.)+bayer(c)+.01)/(n-1.),0.,1.);
  vec3 dark=vec3(.024,.07,.137),mid=vec3(.133,.349,.811),light=vec3(.86,.94,1.);
  vec3 duo=q<.5?mix(dark,mid,q*2.):mix(mid,light,q*2.-1.);
  if(n<2.5)duo=mix(dark,vec3(.36,.72,.97),q);
  return mix(duo,o*1.05,level<2.5?.35:0.);
}
void main(){
  vec2 f=gl_FragCoord.xy;
  float x=(f.x+f.y*.65)/(screen.x+screen.y*.65);
  vec3 o=look(mix(from,to,step(x,wipe)),f);
  // the foot of the mountain dissolves into the paper, one dot at a time
  float z=3.*dpr;
  vec2 q=floor(f/z);
  float k=1.-smoothstep(edge-6.*dpr,edge+fade,(q.y+.5)*z);
  k=k*k*(3.-2.*k);
  if(k>=bayer(q)+.012)o=vec3(1.);
  gl_FragColor=vec4(o,1.);
}`;

export function mountain(canvas, photo) {
  const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  const at = Object.fromEntries(['screen', 'size', 'from', 'to', 'wipe', 'dpr', 'edge', 'fade'].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.uniform2f(at.size, photo.naturalWidth, photo.naturalHeight);

  // edge: height in CSS pixels, from the bottom, at which the paper begins
  // fade: how far above it the picture starts to dissolve
  return function draw(from, to, wipe, edge, fade) {
    const dpr = Math.min(1.5, devicePixelRatio);
    const w = (canvas.clientWidth * dpr) | 0, h = (canvas.clientHeight * dpr) | 0;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(at.screen, w, h);
      gl.uniform1f(at.dpr, Math.max(1, dpr));
    }
    gl.uniform1f(at.from, from);
    gl.uniform1f(at.to, to);
    gl.uniform1f(at.wipe, wipe);
    gl.uniform1f(at.edge, edge * dpr);
    gl.uniform1f(at.fade, fade * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
