// Blender coordinates, in metres. Moving parts share the static room buffer.
async function createRoomRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: true
  });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const vertex = `#version 300 es
    layout(location=0) in vec3 point;
    layout(location=1) in vec2 uv;
    layout(location=2) in vec4 lighting;
    layout(location=3) in vec3 normal;
    layout(location=4) in float id;
    uniform mat4 projection;
    uniform vec2 hinge, spin;
    uniform float travel[44];
    out vec2 local;
    out vec3 pos, norm;
    out vec2 tex;
    out vec4 baked;
    flat out int material;
    void main() {
      pos = point / 6000.;
      norm = normal;
      tex = uv / 2048.;
      local = vec2(0.);
      material = int(id);
      if (id >= 64.) {
        material = 12;
        float press = travel[int(id)-64];
        pos += vec3(0., .0015, -.0085)*press;
        local.x = press;
      } else if (material == 37) {
        // Rotate the cover about the rear hinge, including its bevel normals.
        vec2 back = vec2(-.14548,.98936);
        vec2 deck = pos.xy-vec2(-.575,.437);
        local = vec2(dot(deck,vec2(back.y,-back.x)),pos.z-.81);
        mat2 turn = mat2(hinge.x,hinge.y,-hinge.y,hinge.x);
        vec2 arm = vec2(dot(deck,back)-.176,pos.z-.795);
        vec2 delta = turn*arm-arm;
        pos += vec3(back*delta.x,delta.y);
        vec2 face = vec2(dot(norm.xy,back),norm.z);
        delta = turn*face-face;
        norm += vec3(back*delta.x,delta.y);
      } else if (pos.z > .8 && (material == 35 || material == 28 || material == 39 || material == 36)) {
        vec2 spindle = vec2(-.62438,.43458);
        local = pos.xy-spindle;
        pos.xy = spindle + mat2(spin.x,-spin.y,spin.y,spin.x)*local;
      }
      // Four shared bytes encode a lightmap coordinate or per-vertex irradiance.
      baked = material < 15 ? vec4((lighting.xz + 256. * lighting.yw) / 257., 0., 0.) : lighting;
      gl_Position = projection * vec4(pos, 1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 pos, norm;
    in vec2 tex;
    in vec2 local;
    in vec4 baked;
    flat in int material;
    uniform vec3 camera;
    uniform float power, paperFocus, paperEdge;
    uniform sampler2D surfaces, light;
    out vec4 pixel;

    // Integer origins and square sizes of Blender's original surface maps.
    const ivec3 slots[21] = ivec3[](
      ivec3(512,512,256), ivec3(0,0,512), ivec3(768,512,128),
      ivec3(512,0,512), ivec3(768,640,64), ivec3(832,640,64),
      ivec3(616,792,1), ivec3(632,792,1), ivec3(0,512,512),
      ivec3(664,792,1), ivec3(680,792,1), ivec3(696,792,1),
      ivec3(896,512,128), ivec3(728,792,1), ivec3(744,792,1),
      ivec3(512,0,256), ivec3(768,0,256), ivec3(512,256,256),
      ivec3(768,256,128), ivec3(896,256,128), ivec3(768,384,128)
    );
    void main() {
      // Slots 21–50 use swatches. The decorations from slot 51 onward
      // already have UVs packed into the free space in the same atlas.
      ivec3 tile = material < 21 ? slots[material] :
                   material < 51 ? ivec3(520+16*(material-21),840,1) : ivec3(0,0,1024);
      ivec2 at = tile.xy + ivec2(fract(tex * vec2(1., -1.)) * float(tile.z));
      vec3 albedo = texelFetch(surfaces, at, 0).rgb;
      if (material == 17) {
        vec2 uv = clamp(vec2(tex.x*.69,1.-tex.y), .01, .99);
        vec3 blank = texture(surfaces, (vec2(896.) + uv*128.)/1024.).rgb;
        albedo = mix(albedo, blank, smoothstep(.015,.27,paperFocus));
      }
      if (material == 3) albedo = vec3(.183, .175, .195);
      if (material == 19 || material == 20) {
        // Soften the two prints by a couple of texels, leaving the frames sharp.
        vec2 uv = clamp(tex*vec2(1.,-1.)+vec2(0.,1.),.03,.97);
        vec2 centre = (vec2(tile.xy)+uv*float(tile.z))/1024.;
        vec2 d = vec2(2.1, .9)/1024.;
        vec2 e = vec2(-d.y,d.x);
        albedo = .24*texture(surfaces,centre).rgb + .19*(
          texture(surfaces,centre+d).rgb + texture(surfaces,centre-d).rgb +
          texture(surfaces,centre+e).rgb + texture(surfaces,centre-e).rgb);
      }
      vec4 irradiance = material < 15 ? texture(light, baked.xy) : baked;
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
        if (material == 0) color *= vec3(.74,.74,.79);
        if (material == 19 || material == 20) color = albedo * (.82 + .48*irradiance.rgb);
        if (material == 16 || material == 18 || material == 23) {
          color += vec3(.17,.18,.22) * pow(1.-abs(dot(eye,n)), 3.);
        }
        if (material == 37) {
          // A soft warm reflection across the smoked turntable cover.
          vec2 uv = local;
          float stripe = 1.-smoothstep(.015,.065,abs(uv.x+.58*uv.y-.22));
          float edge = smoothstep(.184,.207,abs(uv.x)) + smoothstep(.297,.322,uv.y);
          color = vec3(.135,.122,.151)+vec3(.09,.073,.06)*stripe
            +vec3(.1,.085,.075)*edge+uv.y*.14 + .09*abs(n.z);
        }
        if (material == 12) color *= 1.-.26*local.x;
        if (material == 35 && pos.z > .8) {
          float radius = length(local);
          float glint = smoothstep(.91,1.,abs(dot(local,vec2(.89,.456)))/radius);
          color += vec3(.91,.83,1.)*(.018+.016*cos(radius*840.)+.092*glint);
        }
        if (material == 39 && pos.z > .8 && local.x > .008 && abs(local.y) < .008) {
          // A small off-centre print makes the rotation legible even on phones.
          color = vec3(.91,.74,.5);
        }
        if (material == 16) {
          vec3 lens = pos-vec3(-.4546,-.0157,.80562);
          vec2 uv = vec2(dot(lens.xy,vec2(.802,.598)),lens.z);
          if (dot(lens.xy,vec2(.598,-.802))>-.008 && length(uv)<.041) {
            float glint = 1.-smoothstep(.0,.023,length(uv-vec2(-.014,.016)));
            color += vec3(.095,.116,.22)*glint + vec3(.035,.047,.058)*smoothstep(.019,.032,length(uv));
          }
        }
        if (material == 22 || material == 23) {
          color += vec3(.046,.044,.045) * max(0., n.z) + warm*.08*pow(key,4.);
        }
        if (material == 0) {
          // Warm bounce near the vinyl player, cool spill on the picture-frame side.
          color += vec3(.095,.036,.009)*exp(-2.2*length(pos-vec3(-.71,.94,1.25)));
        }
        color += power * vec3(.26,.64,1.) * (spill*(.39+.47*albedo) + bounce*.35*albedo);
        if (material==11) color += power * vec3(.06,.68,.38);
      }
      if (material == 17 && paperEdge > 0.) {
        // UVs cover only the paper. Measure the inset in screen pixels so
        // the foreshortened edges stay as thin as the sides at every angle.
        vec2 dx = dFdx(tex), dy = dFdy(tex);
        vec2 inset = min(tex, 1.-tex) / max(sqrt(dx*dx+dy*dy), vec2(.00001));
        float edge = min(inset.x, inset.y);
        float inside = smoothstep(paperEdge-.5, paperEdge+.5, edge);
        color = mix(vec3(1.), mix(color, vec3(.26,.145,.165), .53), inside);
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

  const paperFocus = uniform('paperFocus');
  const paperEdge = uniform('paperEdge');
  const hinge = uniform('hinge'), spin = uniform('spin'), travel = uniform('travel[0]');
  async function image(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
  const [geometry, surfaces, light] = await Promise.all([
    fetch('./assets/room/room.bin').then(r => {
      if (!r.ok) throw new Error('Missing room geometry');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }),
    image('./assets/room/surfaces.webp'), image('./assets/room/light.webp')
  ]);
  const [vertices, count] = new Uint32Array(geometry, 0, 2);
  // Tag keycaps once in the unused range of the material byte. Their original
  // UVs and baked shading stay intact. No additional mesh or network request.
  const bytes = new Uint8Array(geometry, 8, 18*vertices);
  const coords = new Int16Array(geometry, 8, 9*vertices);
  for (let i=0; i<vertices; i++) {
    if (bytes[18*i+17] !== 12) continue;
    const key = keyAt(coords[9*i]/6,coords[9*i+1]/6);
    if (key !== -1) bytes[18*i+17] = 64+key;
  }
  // One interleaved buffer and one draw call for the whole room.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geometry, 8 + 18*vertices, count), gl.STATIC_DRAW);
  function attribute(index, size, type, offset, normalized = false) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, type, normalized, 18, offset);
  }
  attribute(0, 3, gl.SHORT, 0);
  attribute(1, 2, gl.SHORT, 6);
  attribute(2, 4, gl.UNSIGNED_BYTE, 10, true);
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
  texture(0, 'surfaces', surfaces, gl.LINEAR);
  texture(1, 'light', light, gl.LINEAR);

  return (view, strength, width, height, props, region) => {
    const scale = Math.min(devicePixelRatio, 1440/width, 1080/height);
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    // Keep the rest of the last frame when only the vinyl is spinning.
    // Scissor also limits the depth clear, so the stylus stays above the disc.
    if (region) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(region.left*scale)-3, h-Math.ceil(region.bottom*scale)-3,
        Math.ceil(region.width*scale)+6, Math.ceil(region.height*scale)+6);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(projection, false, view.matrix);
    gl.uniform3fv(camera, view.eye);
    gl.uniform1f(power, strength);
    gl.uniform2f(hinge, Math.cos(props.tilt), Math.sin(props.tilt));
    gl.uniform2f(spin, Math.cos(props.angle), Math.sin(props.angle));
    gl.uniform1fv(travel, props.keys);
    gl.uniform1f(paperFocus, view.paperFocus);
    gl.uniform1f(paperEdge, view.paperHover ? Math.max(1.35, 1.8*scale) : 0);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    if (region) gl.disable(gl.SCISSOR_TEST);
  };
}
