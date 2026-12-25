import { decodeRoomGeometry } from './room-geometry.js';
import { keyAt } from './room-props.js';
import { vertex, fragment } from './room-shaders.js';

async function loadGeometry() {
  const response = await fetch('./assets/room/room.bin?v=geometry-1');
  if (!response.ok) throw new Error('Missing room geometry');
  const raw = response.body.pipeThrough(new DecompressionStream('gzip'));
  return decodeRoomGeometry(await new Response(raw).arrayBuffer());
}

async function image(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

// Submit both shaders at once. Check their status only when the program is ready,
// so the browser can paint the room poster and respond while the driver compiles.
async function linkProgram(gl) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    if (gl.isContextLost()) throw new Error('WebGL context lost');
    await new Promise(requestAnimationFrame);
  }
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const errors = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)) ?? [];
    const log = [gl.getProgramInfoLog(program), ...errors].filter(Boolean).join('\n');
    gl.deleteProgram(program);
    throw new Error(log || 'Could not link the room shaders');
  }
  return program;
}

// Blender coordinates, in metres. Moving parts share the static room buffer.
export async function createRoomRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('WebGL 2 unavailable');

  if (!window.DecompressionStream) throw new Error('Native decompression unavailable');
  const [geometry, surfaces, light, lampMap, gear, program] = await Promise.all([
    loadGeometry(),
    image('./assets/room/surfaces.webp?v=puppy-1'),
    image('./assets/room/light.webp?v=studio-1'),
    image('./assets/room/lamp.webp?v=shelf-1'),
    image('./assets/room/gear.webp?v=studio-1'),
    linkProgram(gl),
  ]);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const camera = uniform('camera'),
    projection = uniform('projection'),
    power = uniform('power');

  const paperFocus = uniform('paperFocus');
  const paperEdge = uniform('paperEdge');
  const hinge = uniform('hinge'),
    travel = uniform('travel[0]');
  const lamp = uniform('lamp'),
    rocker = uniform('rocker'),
    lidClosed = uniform('lidClosed');
  const arm = uniform('arm'),
    pivot = uniform('pivot');
  const [vertices, count] = new Uint32Array(geometry, 0, 2);
  // Tag keycaps once in the unused range of the material byte. Their original
  // UVs and baked shading stay intact. No additional mesh or network request.
  const stride = 20;
  const bytes = new Uint8Array(geometry, 8, stride * vertices);
  const coords = new Int16Array(geometry, 8, bytes.length / 2);
  for (let i = 0; i < vertices; i++) {
    const offset = stride * i;
    if (bytes[offset + 17] !== 12) continue;
    const key = keyAt(coords[offset / 2] / 6, coords[offset / 2 + 1] / 6);
    if (key !== -1) bytes[offset + 17] = 64 + key;
  }
  // One interleaved buffer and one draw call for the whole room.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ELEMENT_ARRAY_BUFFER,
    new Uint16Array(geometry, 8 + bytes.length, count),
    gl.STATIC_DRAW
  );
  function attribute(index, size, type, offset, normalized = false) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, type, normalized, stride, offset);
  }
  attribute(0, 3, gl.SHORT, 0);
  attribute(1, 2, gl.SHORT, 6);
  attribute(2, 4, gl.UNSIGNED_BYTE, 10, true);
  attribute(3, 3, gl.BYTE, 14, true);
  attribute(4, 1, gl.UNSIGNED_BYTE, 17);
  attribute(5, 2, gl.UNSIGNED_BYTE, 18, true);

  function texture(slot, name, img, sampling) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sampling);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sampling);
    gl.uniform1i(uniform(name), slot);
  }
  texture(0, 'surfaces', surfaces, gl.LINEAR);
  texture(1, 'light', light, gl.LINEAR);
  texture(2, 'lampMap', lampMap, gl.LINEAR);
  texture(3, 'gear', gear, gl.NEAREST);

  return (view, strength, width, height, props) => {
    const scale = Math.min(devicePixelRatio, 1440 / width, 1080 / height);
    const w = Math.round(width * scale),
      h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    // Always present a complete frame. A partial clear can leave a black
    // rectangle around the record on some WebGL backends.
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(projection, false, view.matrix);
    gl.uniform3fv(camera, view.eye);
    gl.uniform1f(power, strength);
    gl.uniform1f(rocker, props.rocker);
    gl.uniform1f(lamp, props.lamp);
    gl.uniform1f(lidClosed, props.tilt / 1.344);
    gl.uniform2f(hinge, Math.cos(props.tilt), Math.sin(props.tilt));
    gl.uniformMatrix3fv(arm, false, props.arm);
    gl.uniform3fv(pivot, props.pivot);
    gl.uniform1fv(travel, props.keys);
    gl.uniform1f(paperFocus, view.paperFocus);
    gl.uniform1f(paperEdge, view.paperHover ? Math.max(1.35, 1.8 * scale) : 0);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };
}
