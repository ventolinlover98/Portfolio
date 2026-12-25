// Blender coordinates, in metres. Moving parts share the static room buffer.
async function createRoomRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, powerPreference: 'low-power'
  });
  if (!gl) throw new Error('WebGL 2 unavailable');

  const vertex = `#version 300 es
    layout(location=0) in vec3 point;
    layout(location=1) in vec2 uv;
    layout(location=2) in vec4 lighting;
    layout(location=3) in vec3 normal;
    layout(location=4) in float id;
    layout(location=5) in vec2 lampIrradiance;
    uniform mat4 projection;
    uniform vec2 hinge;
    uniform mat3 arm;
    uniform vec3 pivot;
    uniform float travel[44];
    uniform float rocker, lidClosed;
    out vec2 local;
    out vec2 direct;
    out vec3 pos, norm;
    out vec2 tex;
    out vec4 baked;
    flat out int material;
    void main() {
      pos = point / 6000.;
      norm = normal;
      tex = uv / 2048.;
      local = vec2(0.);
      direct = lampIrradiance;
      material = int(id);
      if (id >= 64. && id < 108.) {
        material = 12;
        float press = travel[int(id)-64];
        pos += vec3(0., .0015, -.0085)*press;
        local.x = press;
      } else if (material == 61) {
        // Rotate the Bakelite switch about its axle, not the entire base.
        vec3 centre = vec3(.83055,.68959,.7654);
        vec3 axis = vec3(-.85169,.52404,0.);
        float a = -.56*rocker;
        vec3 v = pos-centre;
        pos = centre + v*cos(a) + cross(axis,v)*sin(a) + axis*dot(axis,v)*(1.-cos(a));
        norm = norm*cos(a) + cross(axis,norm)*sin(a) + axis*dot(axis,norm)*(1.-cos(a));
      } else if (material == 57) {
        // The opaque cover fully encloses the arm and its counterweight.
        // Keep tracking the play position in JS while the cover is shut.
        if (lidClosed >= 1.) {
          gl_Position = vec4(0.,0.,2.,1.);
          return;
        }
        // The arm and counterweight share the deck texture and bearing.
        material = 15;
        pos = pivot + arm*(pos-pivot);
        norm = arm*norm;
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
    in vec2 direct;
    in vec4 baked;
    flat in int material;
    uniform vec3 camera;
    uniform float power, paperFocus, paperEdge;
    uniform sampler2D surfaces, light, lampMap, gear;
    uniform float lamp, lidClosed;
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
      if (material == 58) albedo = vec3(.982,.931,.826);
      if (material == 59) albedo = vec3(.55,.53,.52);
      if (material == 60) albedo = vec3(.94,.91,.79);
      if (material == 61) albedo = vec3(.19,.16,.17);
      if (material == 62) albedo = vec3(.155,.14,.164);
      if (material == 63) albedo = vec3(.244,.22,.228);
      // Slots 64–107 are moving keys. The two shoes share one painted tile.
      // The upper 192 rows hold the bag and shoes. The last 96 hold
      // the record sleeve and the swatches for the tower, cord and chair.
      if (material == 108 || material == 109) {
        albedo = texture(gear,vec2(tex.x,(1.-tex.y)*192./288.)).rgb;
      }
      if (material == 141 || material == 142) albedo = texture(gear, vec2(tex.x,1.-tex.y)).rgb;
      if (material >= 124 && material <= 131) {
        // Filter within each printed card, including the half-texel inset.
        albedo = texture(surfaces, vec2(tex.x, 1.-tex.y)).rgb;
      }
      if (material == 110) albedo = vec3(.51,.302,.173);
      if (material == 111) albedo = vec3(.527,.489,.47);
      if (material == 112) albedo = vec3(.31,.28,.266);
      if (material == 113) albedo = vec3(.84,.187,.135);
      if (material == 114) albedo = vec3(.82,.812,.762);
      if (material == 115) albedo = vec3(.46,.29,.221);
      if (material == 116) albedo = vec3(.349,.532,.467);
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
        if (material == 142) color = albedo * (.43 + .82 * irradiance.rgb);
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
          // Concentric grooves are invariant under rotation.
          float radius = length(pos.xy-vec2(-.62438,.43458));
          color += vec3(.91,.83,1.)*(.018+.016*cos(radius*840.));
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
      if (lamp > 0.) {
        // Area samples ray-traced against the desk, shade, PC and props.
        // R/G correspond to the open and closed positions of the dust cover.
        vec2 irradiancePair = material < 15 ? texture(lampMap,baked.xy).rg : direct;
        float exposure = mix(irradiancePair.x,irradiancePair.y,lidClosed);
        vec3 toBulb = vec3(.83486,.68695,1.060)-pos;
        float distance2 = dot(toBulb,toBulb);
        vec3 L = toBulb*inversesqrt(max(.00001,distance2));
        float beam = smoothstep(-.04,.39,L.z);
        vec3 tungsten = vec3(1.,.763,.475);
        float falloff = .34/(distance2+.049);
        float directLight = exposure*falloff*beam;
        // Soften the brightest part of the pool on the nearby white wall.
        if (material == 0) directLight /= 1.+.39*directLight;
        // Diffuse bounce from the enamel and the pool of light on the desk.
        float indirect = .3*exp(-2.8*length(pos-vec3(.801,.602,.798)));
        indirect += .22*exp(-3.2*length(pos-vec3(.823,.961,1.025)));
        float gloss = max(0.,dot(ray,L));
        float spec = pow(gloss,material==59 || material==9 ? 26. : 9.);
        if (material == 37) {
          albedo = vec3(.27,.238,.243);
          directLight = max(dot(n,L),0.)*falloff*beam;
        }
        if (material == 9) albedo = vec3(.06,.065,.09);
        // Roll off bright enamel highlights while keeping the dark desk readable.
        float exposureScale = 1./(1.+.51*albedo.r*directLight);
        vec3 lit = color*color + albedo*albedo*tungsten*tungsten*directLight*exposureScale;
        color = mix(color,sqrt(lit),lamp);
        color += lamp*tungsten*(indirect*(.42+.68*albedo) +
          spec*(material==59 ? .44 : .15)*min(1.,directLight*2.));
        if (material==60) color = mix(color,vec3(1.,.985,.87),lamp);
        if (material==58 && pos.z>1.065) {
          color += lamp*vec3(.52,.346,.15)*(1.-smoothstep(1.065,1.102,pos.z));
        }
        // A small halo along the visible rim, occluded by objects in front.
        float depth = dot(toBulb,eye);
        if (depth > 0.) {
          vec3 halo = toBulb - eye*depth;
          vec3 tube = vec3(-.85169,.52404,0.);
          tube -= eye*dot(tube,eye);
          halo += tube*clamp(-dot(halo,tube)/max(.001,dot(tube,tube)),-.063,.063);
          color += lamp*vec3(.39,.228,.076)*exp(-29.*length(halo));
        }
      }
      // The shelf top is a single quad. Add contact shadows under the figures and books.
      if (material == 21 && pos.z > 1.397 && n.z > .99) {
        vec2 killjoy = (pos.xy - vec2(-.484,.765)) / vec2(.055,.042);
        vec2 cole = (pos.xy - vec2(-.356,.773)) / vec2(.048,.029);
        float distance2 = min(dot(killjoy,killjoy), dot(cole,cole));
        color *= .48 + .52 * smoothstep(.08,1.3,distance2);
        // In the books' local frame only the lower edge of the leaning volume touches the shelf.
        vec2 books = mat2(.9895,.1445,-.1445,.9895) * (pos.xy - vec2(-.233,.758));
        float side = min(abs(books.x+.033)-.022, abs(books.x-.041)-.003);
        float contact = length(max(vec2(side,abs(books.y-.065)-.065),0.));
        color *= .39 + .61 * smoothstep(.0,.028,contact);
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
  const hinge = uniform('hinge'), travel = uniform('travel[0]');
  const lamp = uniform('lamp'), rocker = uniform('rocker'), lidClosed = uniform('lidClosed');
  const arm = uniform('arm'), pivot = uniform('pivot');
  async function image(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
  const [geometry, surfaces, light, lampMap, gear] = await Promise.all([
    fetch('./assets/room/room.bin?v=prints-1').then(r => {
      if (!r.ok) throw new Error('Missing room geometry');
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }),
    image('./assets/room/surfaces.webp?v=prints-1'), image('./assets/room/light.webp?v=studio-1'),
    image('./assets/room/lamp.webp?v=shelf-1'), image('./assets/room/gear.webp?v=studio-1')
  ]);
  const [vertices, count] = new Uint32Array(geometry, 0, 2);
  // Tag keycaps once in the unused range of the material byte. Their original
  // UVs and baked shading stay intact. No additional mesh or network request.
  const stride = 20;
  const bytes = new Uint8Array(geometry, 8, stride*vertices);
  const coords = new Int16Array(geometry, 8, bytes.length/2);
  for (let i=0; i<vertices; i++) {
    const offset = stride*i;
    if (bytes[offset+17] !== 12) continue;
    const key = keyAt(coords[offset/2]/6,coords[offset/2+1]/6);
    if (key !== -1) bytes[offset+17] = 64+key;
  }
  // One interleaved buffer and one draw call for the whole room.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geometry, 8 + bytes.length, count), gl.STATIC_DRAW);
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
    const scale = Math.min(devicePixelRatio, 1440/width, 1080/height);
    const w = Math.round(width * scale), h = Math.round(height * scale);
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
    gl.uniform1f(lidClosed, props.tilt/1.344);
    gl.uniform2f(hinge, Math.cos(props.tilt), Math.sin(props.tilt));
    gl.uniformMatrix3fv(arm, false, props.arm);
    gl.uniform3fv(pivot, props.pivot);
    gl.uniform1fv(travel, props.keys);
    gl.uniform1f(paperFocus, view.paperFocus);
    gl.uniform1f(paperEdge, view.paperHover ? Math.max(1.35, 1.8*scale) : 0);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };
}
