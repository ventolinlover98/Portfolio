// Blender coordinates, in metres. Only the camera and CRT light change at runtime.
async function createRoomRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const vertex = `#version 300 es
    layout(location=0) in vec3 point;
    layout(location=1) in vec2 uv;
    layout(location=2) in vec2 lightUV;
    layout(location=3) in vec3 normal;
    layout(location=4) in float id;
    uniform mat4 projection;
    out vec3 pos, norm;
    out vec2 tex, baked;
    flat out int material;
    void main() {
      pos = point / 6000.;
      norm = normal;
      tex = uv / 2048.;
      baked = lightUV;
      material = int(id);
      gl_Position = projection * vec4(pos, 1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 pos, norm;
    in vec2 tex, baked;
    flat in int material;
    uniform vec3 camera;
    uniform float power;
    uniform sampler2D surfaces, light;
    out vec4 pixel;

    // Integer origins and square sizes of Blender's original surface maps.
    const ivec3 slots[15] = ivec3[](
      ivec3(512,512,256), ivec3(0,0,512), ivec3(768,512,128),
      ivec3(512,0,512), ivec3(768,640,64), ivec3(832,640,64),
      ivec3(616,792,1), ivec3(632,792,1), ivec3(0,512,512),
      ivec3(664,792,1), ivec3(680,792,1), ivec3(696,792,1),
      ivec3(896,512,128), ivec3(728,792,1), ivec3(744,792,1)
    );
    void main() {
      ivec3 tile = slots[material];
      ivec2 at = tile.xy + ivec2(fract(tex * vec2(1., -1.)) * float(tile.z));
      vec3 albedo = texelFetch(surfaces, at, 0).rgb;
      vec4 irradiance = texture(light, baked);
      vec3 n = normalize(norm);
      vec3 eye = normalize(camera - pos);
      vec3 ray = reflect(-eye,n);
      vec3 color = albedo * irradiance.rgb / .72;
      // Soft highlights on the bevels, with a much smoother reflection in the CRT.
      float key = max(dot(ray, normalize(vec3(-1.,-.91,.94))), 0.);
      float fill = max(dot(ray, normalize(vec3(1.,-1.,.51))), 0.);
      vec3 warm = vec3(1.,.68,.46);
      vec3 cool = vec3(.43,.64,1.);
      if (material == 9) {
        color = vec3(.031,.039,.061) + warm * .24 * pow(key, 9.)
              + cool * .17 * pow(fill, 6.) + vec3(.04,.04,.055) * pow(1.-abs(n.y),.6);
      } else {
        color += (.061*warm*pow(key,5.) + .056*cool*pow(fill,5.)) * (material==0 ? .13 : 1.);
        // Alpha stores a second, independently shadowed area light at the glass.
        float spill = max(0., (irradiance.a - .251) / .749);
        float bounce = exp(-3.1*length(pos-vec3(0.,.70,1.05)));
        if (material == 0) color *= vec3(.79,.80,.85);
        color += power * vec3(.26,.64,1.) * (spill*(.39+.47*albedo) + bounce*.35*albedo);
        if (material==11) color += power * vec3(.06,.68,.38);
      }
      pixel = vec4(color,1.);
    }`;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = name => gl.getUniformLocation(program, name);
  const camera = uniform('camera'), projection = uniform('projection'), power = uniform('power');

  async function image(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
  const [geometry, surfaces, light] = await Promise.all([
    fetch('./assets/room/room.bin').then(r => r.arrayBuffer()),
    image('./assets/room/surfaces.webp'), image('./assets/room/light.webp')
  ]);
  const [vertices, count] = new Uint32Array(geometry, 0, 2);
  // One interleaved buffer and one draw call for the whole room.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(geometry, 8, 18*vertices), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geometry, 8 + 18*vertices, count), gl.STATIC_DRAW);
  function attribute(index, size, type, offset, normalized = false) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, type, normalized, 18, offset);
  }
  attribute(0, 3, gl.SHORT, 0);
  attribute(1, 2, gl.SHORT, 6);
  attribute(2, 2, gl.UNSIGNED_SHORT, 10, true);
  attribute(3, 3, gl.BYTE, 14, true);
  attribute(4, 1, gl.UNSIGNED_BYTE, 17);

  function texture(slot, name, img, sampling) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sampling);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sampling);
    gl.uniform1i(uniform(name), slot);
  }
  texture(0, 'surfaces', surfaces, gl.NEAREST);
  texture(1, 'light', light, gl.LINEAR);

  return (view, strength, width, height) => {
    const scale = Math.min(devicePixelRatio, 1440/width, 1080/height);
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(projection, false, view.matrix);
    gl.uniform3fv(camera, view.eye);
    gl.uniform1f(power, strength);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };
}
