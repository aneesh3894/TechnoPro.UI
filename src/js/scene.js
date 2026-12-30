/*
  The 3D site model behind the page (Three.js).
  One board carries three plots: construction, HVAC & MEP, landscaping. Each service in the
  text has its own part of the model, and the camera travels to it as the visitor scrolls.

  This is a classic script (not a module) so the page also works when opened from disk.
*/
(function () {
  'use strict';

  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.min.js';
  var root = document.documentElement;
  var stage = document.querySelector('.stage');
  var canvas = stage.querySelector('canvas');
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var stacked = matchMedia('(orientation: portrait)');

  function give() { root.classList.add('no3d'); }

  import(THREE_URL).then(start).catch(function (error) {
    console.warn('3D model unavailable, showing the still image instead.', error);
    give();
  });

  function start(T) {
    var small = Math.min(screen.width, screen.height) < 700;
    var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    var dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    var scene = new T.Scene();
    var camera = new T.PerspectiveCamera(28, 1, 1, 260);

    scene.add(new T.HemisphereLight(0xffffff, 0xb9cdec, 2.1));
    var sun = new T.DirectionalLight(0xfff4e2, 2.5);
    sun.position.set(-22, 40, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2560);
    sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
    sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -26;
    sun.shadow.camera.near = 5; sun.shadow.camera.far = 110;
    sun.shadow.normalBias = 0.06;
    scene.add(sun);

    /* ---------- Materials ---------- */
    function mat(color, rough, metal, extra) {
      return new T.MeshStandardMaterial(Object.assign({ color: color, roughness: rough == null ? 0.8 : rough, metalness: metal || 0 }, extra));
    }
    var M = {
      board: mat(0xf4f8fe, 0.95), rim: mat(0x0b2f78, 0.6), line: mat(0xc4d8f4, 1),
      concrete: mat(0xdde5f0, 0.95), white: mat(0xffffff, 0.75), block: mat(0xc3d0e2, 0.95),
      navy: mat(0x0b2f78, 0.55), blue: mat(0x1f6fe0, 0.45), sky: mat(0x8fbcf6, 0.4),
      steel: mat(0x9fb0c8, 0.45, 0.25), dark: mat(0x24375c, 0.6), glass: mat(0x5f9bea, 0.16, 0.3),
      green: mat(0x4c9a63, 0.9), leaf: mat(0x3c8a58, 0.8, 0, { side: T.DoubleSide }), moss: mat(0x6fb37a, 0.95),
      trunk: mat(0xb49a7c, 0.95), soil: mat(0x9c7f63, 1), sand: mat(0xe5d8bf, 1), skin: mat(0xd9b08c, 0.9), skinB: mat(0x9a6b4a, 0.9),
      petalA: mat(0xffffff, 0.8), petalB: mat(0x7c9cf0, 0.8), petalC: mat(0xf2c14e, 0.8),
      glow: new T.MeshBasicMaterial({ color: 0xbfe0ff }), lamp: new T.MeshBasicMaterial({ color: 0x46d68c })
    };

    /* ---------- Building blocks (y is the underside of each part) ---------- */
    function group(parent, x, y, z) {
      var g = new T.Group();
      g.position.set(x || 0, y || 0, z || 0);
      g.userData.home = g.position.clone();
      g.userData.moves = true;
      parent.add(g);
      return g;
    }
    function put(geometry, material, parent, x, y, z) {
      var mesh = new T.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }
    function box(parent, material, w, h, d, x, y, z) {
      return put(new T.BoxGeometry(w, h, d), material, parent, x || 0, (y || 0) + h / 2, z || 0);
    }
    function rod(parent, material, r, h, x, y, z, axis, sides, r2) {
      var mesh = put(new T.CylinderGeometry(r2 == null ? r : r2, r, h, sides || 14), material, parent, x, y, z);
      if (axis === 'x') mesh.rotation.z = Math.PI / 2;
      else if (axis === 'z') mesh.rotation.x = Math.PI / 2;
      else mesh.position.y += h / 2;
      return mesh;
    }
    function strut(parent, material, a, b, thick) {
      var from = new T.Vector3().fromArray(a), to = new T.Vector3().fromArray(b);
      var mesh = put(new T.BoxGeometry(thick, thick, from.distanceTo(to)), material, parent, 0, 0, 0);
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      var up = Math.abs(to.x - from.x) + Math.abs(to.z - from.z) < 1e-4 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
      mesh.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(from, to, up));
      return mesh;
    }
    /* A pipe through a list of points, with a rounded elbow at each corner */
    function pipe(parent, material, points, r, bend) {
      var p = points.map(function (q) { return new T.Vector3().fromArray(q); });
      var path = new T.CurvePath(), last = p[0];
      for (var i = 1; i < p.length; i++) {
        if (i === p.length - 1) { path.add(new T.LineCurve3(last, p[i])); break; }
        var into = p[i].clone().sub(p[i - 1]).normalize().multiplyScalar(bend || r * 2.4);
        var out = p[i + 1].clone().sub(p[i]).normalize().multiplyScalar(bend || r * 2.4);
        var a = p[i].clone().sub(into), b = p[i].clone().add(out);
        path.add(new T.LineCurve3(last, a));
        path.add(new T.QuadraticBezierCurve3(a, p[i], b));
        last = b;
      }
      put(new T.TubeGeometry(path, 22 * p.length, r, 12), material, parent, 0, 0, 0);
      return path;
    }

    /* Join the still parts of a group into one mesh per material, to keep the drawing work small */
    function bake(top) {
      var parts = new Map(), moving = [], drop = [];
      top.updateMatrixWorld(true);
      var back = top.matrixWorld.clone().invert();
      (function walk(node) {
        node.children.forEach(function (child) {
          if (child.userData.moves) { moving.push(child); return; }
          if (child.isMesh && !child.isInstancedMesh) {
            var g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
            g.applyMatrix4(back.clone().multiply(child.matrixWorld));
            if (!parts.has(child.material)) parts.set(child.material, []);
            parts.get(child.material).push(g);
            drop.push(child);
          }
          walk(child);
        });
      }(top));
      drop.forEach(function (mesh) { mesh.removeFromParent(); });
      parts.forEach(function (list, material) {
        var size = list.reduce(function (n, g) { return n + g.attributes.position.array.length; }, 0);
        var pos = new Float32Array(size), nor = new Float32Array(size), at = 0;
        list.forEach(function (g) {
          pos.set(g.attributes.position.array, at);
          nor.set(g.attributes.normal.array, at);
          at += g.attributes.position.array.length;
          g.dispose();
        });
        var joined = new T.BufferGeometry();
        joined.setAttribute('position', new T.BufferAttribute(pos, 3));
        joined.setAttribute('normal', new T.BufferAttribute(nor, 3));
        var mesh = new T.Mesh(joined, material);
        mesh.castShadow = !material.isMeshBasicMaterial;
        mesh.receiveShadow = true;
        top.add(mesh);
      });
      moving.forEach(bake);
    }

    function person(parent, x, z, turn, hat, vest) {
      var g = group(parent, x, 0, z);
      g.rotation.y = turn || 0;
      box(g, M.navy, 0.26, 0.95, 0.3, -0.18, 0, 0);
      box(g, M.navy, 0.26, 0.95, 0.3, 0.18, 0, 0);
      rod(g, vest, 0.36, 0.95, 0, 0.9, 0, 'y', 12, 0.42);
      rod(g, M.white, 0.41, 0.12, 0, 1.25, 0, 'y', 12);
      var left = rod(g, vest, 0.12, 0.9, -0.52, 0.95, 0.05, 'y', 8); left.rotation.z = -0.16;
      var right = rod(g, vest, 0.12, 0.9, 0.52, 0.95, 0.05, 'y', 8); right.rotation.z = 0.16;
      put(new T.SphereGeometry(0.27, 14, 10), x * 7 % 2 > 0 ? M.skin : M.skinB, g, 0, 2.12, 0);
      put(new T.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat, g, 0, 2.18, 0);
      rod(g, hat, 0.42, 0.06, 0, 2.17, 0.05, 'y', 16);
      return g;
    }

    /* ---------- The board ---------- */
    var world = new T.Group();
    scene.add(world);
    var base = group(world);
    (function () {
      function plate(w, d, r, h, material, y) {
        var s = new T.Shape(), x = -w / 2, z = -d / 2;
        s.moveTo(x + r, z); s.lineTo(x + w - r, z); s.quadraticCurveTo(x + w, z, x + w, z + r);
        s.lineTo(x + w, z + d - r); s.quadraticCurveTo(x + w, z + d, x + w - r, z + d);
        s.lineTo(x + r, z + d); s.quadraticCurveTo(x, z + d, x, z + d - r);
        s.lineTo(x, z + r); s.quadraticCurveTo(x, z, x + r, z);
        var mesh = put(new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 8 }), material, base, 0, y, 0);
        mesh.rotation.x = -Math.PI / 2;
      }
      plate(54, 31, 2.4, 0.5, M.board, -0.5);
      plate(54.3, 31.3, 2.5, 0.7, M.rim, -1.2);
      for (var x = -24; x <= 24; x += 4) box(base, M.line, 0.05, 0.015, 29, x, 0, 0);
      for (var z = -12; z <= 12; z += 4) box(base, M.line, 52, 0.015, 0.05, 0, 0, z);
      /* Service road along the front */
      box(base, M.block, 51, 0.06, 2.4, 0, 0, 13.4);
      for (var d = -24; d < 25; d += 3) box(base, M.white, 1.4, 0.08, 0.14, d, 0, 13.4);
    }());
    var table = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ color: 0x0b2f78, opacity: 0.16 }));
    table.rotation.x = -Math.PI / 2; table.position.y = -1.25; table.receiveShadow = true;
    scene.add(table);

    /* Each entry: fn(apart 0..1, here 0..1, seconds, step) */
    var parts = {};

    /* ---------- Construction ---------- */
    /* Building Construction & Civil Works: concrete frame that goes up floor by floor, with a tower crane */
    (function () {
      var site = group(world, -17, 0, -5.5), floors = [];
      box(site, M.concrete, 12, 0.3, 10, 0, 0, 0);
      for (var f = 0; f < 5; f++) {
        var g = group(site, 0, 0.3 + f * 2.9, 0), h = f < 4 ? 2.55 : 1.5;
        [-4.6, -1.55, 1.55, 4.6].forEach(function (x) {
          [-3.6, 0, 3.6].forEach(function (z) {
            box(g, M.concrete, 0.5, h, 0.5, x, 0, z);
            if (f === 4) [-0.13, 0.13].forEach(function (a) { [-0.13, 0.13].forEach(function (b) { rod(g, M.dark, 0.035, 0.9, x + a, h, z + b, 'y', 5); }); });
          });
        });
        if (f < 4) box(g, M.white, 10.6, 0.34, 8.6, 0, h, 0);
        if (f < 3) {
          for (var c = 0; c < 3; c++) if (c + f < 4) {
            box(g, M.block, 2.5, f === 0 ? h : 1.5, 0.22, -3.07 + c * 3.07, 0, 3.6);
          }
          box(g, M.block, 0.22, h, 6.8, -4.6, 0, 0);
        }
        /* Scaffold on the right-hand face */
        if (f < 4) {
          [-4, -1.35, 1.35, 4].forEach(function (z) { rod(g, M.blue, 0.055, 2.9, 5.9, 0, z, 'y', 6); rod(g, M.blue, 0.055, 2.9, 6.8, 0, z, 'y', 6); });
          box(g, M.trunk, 1, 0.08, 8.4, 6.35, 2.5, 0);
          strut(g, M.blue, [6.8, 0, -4], [6.8, 2.8, -1.35], 0.07);
          strut(g, M.blue, [6.8, 0, 4], [6.8, 2.8, 1.35], 0.07);
        }
        floors.push(g);
      }

      var crane = group(world, -25, 0, -6);
      box(crane, M.concrete, 2.4, 0.5, 2.4, 0, 0, 0);
      var top = 21, w = 0.55;
      [[-w, -w], [w, -w], [w, w], [-w, w]].forEach(function (c, i, all) {
        box(crane, M.blue, 0.16, top, 0.16, c[0], 0.4, c[1]);
        var n = all[(i + 1) % 4];
        for (var y = 0.6; y < top - 1; y += 1.7) strut(crane, M.blue, [c[0], y, c[1]], [n[0], y + 1.7, n[1]], 0.08);
      });
      var slew = group(crane, 0, top + 0.4, 0);
      rod(slew, M.navy, 0.75, 0.4, 0, 0, 0, 'y', 18);
      box(slew, M.white, 1.1, 1.3, 1.1, 0.2, 0.4, 0.95);
      box(slew, M.glass, 1.12, 0.6, 0.9, 0.24, 0.95, 1.1);
      box(slew, M.blue, 0.3, 3.4, 0.3, 0, 0.4, 0);
      [-0.45, 0.45].forEach(function (z) { box(slew, M.blue, 16, 0.13, 0.13, 7.6, 0.5, z); box(slew, M.blue, 5, 0.13, 0.13, -2.8, 0.5, z); });
      box(slew, M.blue, 15.6, 0.13, 0.13, 7.6, 1.5, 0);
      for (var j = 0; j < 15; j++) {
        strut(slew, M.blue, [j, 0.55, -0.45], [j + 0.5, 1.55, 0], 0.07);
        strut(slew, M.blue, [j + 0.5, 1.55, 0], [j + 1, 0.55, 0.45], 0.07);
      }
      strut(slew, M.dark, [0, 3.8, 0], [11, 1.6, 0], 0.05);
      strut(slew, M.dark, [0, 3.8, 0], [-4.8, 0.6, 0], 0.05);
      box(slew, M.navy, 1.5, 1.5, 1.2, -4.6, -0.8, 0);
      var trolley = group(slew, 9, 0, 0);
      box(trolley, M.navy, 0.8, 0.25, 1.1, 0, 0.25, 0);
      var rope = group(trolley, 0, 0.3, 0);
      box(rope, M.dark, 0.05, 1, 0.05, 0, -1, 0);
      var load = group(trolley, 0, -5, 0);
      strut(load, M.dark, [0, 1.1, 0], [-1.1, 0.25, 0], 0.05);
      strut(load, M.dark, [0, 1.1, 0], [1.1, 0.25, 0], 0.05);
      box(load, M.white, 3, 0.25, 1.5, 0, 0, 0);

      parts.c1 = function (apart, here, time) {
        floors.forEach(function (g, i) { g.position.y = g.userData.home.y + apart * (i + 0.4) * 1.25; });
        slew.rotation.y = -0.35 + Math.sin(time * 0.22) * 0.75;
        trolley.position.x = 9 + Math.sin(time * 0.31) * 3;
        var drop = 4.6 + Math.sin(time * 0.4) * 1 - apart * 2.4;
        rope.scale.y = drop - 0.8; load.position.y = 0.3 - drop;
      };
    }());

    /* Structural & Mechanical Piping Fabrication: a spool in the yard, a pipe rack and a steel platform */
    (function () {
      var yard = group(world, -18.5, 0, 6.2), pieces = [];
      box(yard, M.concrete, 13, 0.12, 6.4, 0, 0, 0);
      [-3.2, 0, 2.6].forEach(function (x) {
        strut(yard, M.dark, [x, 0.1, 0.4], [x, 1.35, 1], 0.12); strut(yard, M.dark, [x, 0.1, 1.6], [x, 1.35, 1], 0.12);
      });
      function flange(g, x, axis, y, z) {
        rod(g, M.navy, 0.72, 0.16, x, y == null ? 1.75 : y, z == null ? 1 : z, axis || 'x', 22);
      }
      var a = group(yard), b = group(yard), c = group(yard), d = group(yard);
      rod(a, M.steel, 0.42, 2.4, -4, 1.75, 1, 'x', 20); flange(a, -5.2); flange(a, -2.75);
      rod(b, M.steel, 0.42, 2.6, -1.25, 1.75, 1, 'x', 20); flange(b, -2.55);
      rod(b, M.steel, 0.3, 1.1, -1.25, 1.8, 1, 'y', 16); rod(b, M.navy, 0.52, 0.14, -1.25, 2.9, 1, 'y', 20);
      pipe(c, M.steel, [[0.05, 1.75, 1], [2.6, 1.75, 1], [2.6, 3.7, 1]], 0.42, 1);
      flange(c, 2.6, 'y', 3.6, 1);
      rod(d, M.steel, 0.42, 1.3, 2.6, 3.78, 1, 'y', 20); rod(d, M.navy, 0.72, 0.16, 2.6, 3.78, 1, 'y', 22);
      rod(d, M.blue, 0.5, 0.5, 2.6, 5, 1, 'y', 18); rod(d, M.blue, 0.75, 0.09, 2.6, 5.9, 1, 'y', 20); rod(d, M.dark, 0.08, 0.5, 2.6, 5.45, 1, 'y', 8);
      pieces.push([a, -1.7, 0, 0], [b, 0, 0.7, 0.4], [c, 1.5, 0, 0], [d, 1.5, 1.7, 0]);

      /* Stock pipes */
      for (var r = 0; r < 9; r++) {
        var row = r < 4 ? 0 : r < 7 ? 1 : 2, at = r < 4 ? r : r < 7 ? r - 4 : r - 7;
        rod(yard, r % 3 ? M.steel : M.sky, 0.26, 6, -2.4, 0.45 + row * 0.46, -2.5 + at * 0.54 + row * 0.27, 'x', 14);
      }
      box(yard, M.dark, 0.16, 0.18, 2.4, -4.4, 0.08, -1.7); box(yard, M.dark, 0.16, 0.18, 2.4, -0.4, 0.08, -1.7);

      /* Steel access platform with stairs */
      [[3.6, -2.6], [6, -2.6], [3.6, -0.6], [6, -0.6]].forEach(function (p) { box(yard, M.navy, 0.18, 2.3, 0.18, p[0], 0, p[1]); rod(yard, M.blue, 0.05, 1, p[0], 2.4, p[1], 'y', 6); });
      box(yard, M.steel, 2.8, 0.14, 2.4, 4.8, 2.3, -1.6);
      box(yard, M.blue, 2.5, 0.07, 0.07, 4.8, 3.35, -2.6); box(yard, M.blue, 0.07, 0.07, 2, 6, 3.35, -1.6);
      strut(yard, M.navy, [3.6, 0.1, -2.6], [6, 2.2, -2.6], 0.08);
      for (var s = 0; s < 6; s++) box(yard, M.steel, 0.9, 0.08, 0.36, 4.4, 0.25 + s * 0.36, 1.35 - s * 0.34);

      person(yard, -1.6, 2.5, Math.PI - 0.5, M.white, M.blue);

      var sparks = makePoints(46, 0xffc45a, 0.2);
      yard.add(sparks.points);
      parts.c2 = function (apart, here, time) {
        pieces.forEach(function (p) { p[0].position.set(p[1] * apart, p[2] * apart, p[3] * apart); });
        var arc = Math.max(0, here - apart * 1.6);
        sparks.points.visible = arc > 0.05 && !calm.matches;
        if (sparks.points.visible) sparks.each(function (i, out) {
          var life = (time * 1.6 + i * 0.137) % 1, ang = i * 2.399, v = 0.6 + (i % 5) * 0.28;
          out.set(-2.65 + Math.cos(ang) * v * life, 2.05 + (1.5 * life - 3 * life * life) * v, 1.45 + Math.abs(Math.sin(ang)) * v * life * 1.4);
        });
      };
    }());

    /* Industrial Maintenance: a vessel whose bolted cover comes off and goes back on */
    (function () {
      var plant = group(world, -8.4, 0, 5.6), i;
      box(plant, M.concrete, 5.6, 0.2, 6.4, 0, 0, 0);
      box(plant, M.navy, 0.5, 1.2, 1.9, 0, 0.2, -1.6); box(plant, M.navy, 0.5, 1.2, 1.9, 0, 0.2, 0.8);
      rod(plant, M.white, 1.25, 4.4, 0, 2.4, -0.5, 'z', 32);
      put(new T.SphereGeometry(1.25, 28, 16), M.white, plant, 0, 2.4, -2.7).scale.z = 0.5;
      [-2, 0.4].forEach(function (z) { rod(plant, M.blue, 1.29, 0.14, 0, 2.4, z, 'z', 32); });
      rod(plant, M.navy, 1.5, 0.18, 0, 2.4, 1.72, 'z', 32);
      rod(plant, M.steel, 0.28, 1, 0, 3.5, -1.6, 'y', 14); rod(plant, M.navy, 0.45, 0.12, 0, 4.5, -1.6, 'y', 16);
      pipe(plant, M.steel, [[0, 4.6, -1.6], [0, 5.6, -1.6], [2.2, 5.6, -1.6], [2.2, 0.2, -1.6]], 0.24, 0.6);
      var cover = group(plant, 0, 2.4, 1.92), bolts = [];
      rod(cover, M.navy, 1.5, 0.18, 0, 0, 0, 'z', 32);
      put(new T.SphereGeometry(1.2, 28, 14), M.white, cover, 0, 0, 0.05).scale.z = 0.4;
      box(cover, M.blue, 0.9, 0.12, 0.12, 0, -0.06, 0.6);
      for (i = 0; i < 10; i++) {
        var bolt = group(plant, Math.cos(i / 10 * 6.283) * 1.36, 2.4 + Math.sin(i / 10 * 6.283) * 1.36, 2.06);
        rod(bolt, M.blue, 0.13, 0.16, 0, 0, 0, 'z', 6); rod(bolt, M.steel, 0.06, 0.6, 0, 0, -0.2, 'z', 8);
        bolts.push(bolt);
      }
      person(plant, 2, 2.6, -2.3, M.blue, M.sky);
      parts.c3 = function (apart, here, time) {
        cover.position.z = cover.userData.home.z + apart * 1.5;
        bolts.forEach(function (b, n) {
          var e = Math.min(1, Math.max(0, apart * 1.5 - n * 0.05));
          b.position.z = b.userData.home.z + e * 2.7; b.rotation.z = e * 9;
        });
      };
    }());

    /* Technical Manpower Supply: the crew */
    (function () {
      var crew = group(world, -13.2, 0.02, 11.1), hats = [M.white, M.blue, M.navy, M.white, M.sky, M.blue, M.white], team = [];
      hats.forEach(function (hat, i) {
        var g = person(crew, (i - 3) * 1.35, -Math.abs(i - 3) * 0.22, (3 - i) * 0.1, hat, i % 2 ? M.navy : M.blue);
        team.push(g);
      });
      parts.c4 = function (apart, here, time) {
        team.forEach(function (g, i) {
          var e = Math.min(1, Math.max(0, apart * 2 - i * 0.16));
          g.scale.setScalar(Math.max(0.001, 1 - e));
          g.position.y = e * 2 + Math.max(0, Math.sin(time * 2 - i * 0.7)) * 0.1 * here;
        });
      };
    }());

    /* ---------- HVAC & MEP ---------- */
    var ROOF = 6.4;
    (function () {
      var hall = group(world, 2, 0, -4.6);
      box(hall, M.white, 14, ROOF, 9.4, 0, 0, 0);
      box(hall, M.navy, 14.1, 0.5, 9.5, 0, 0, 0);
      box(hall, M.concrete, 14.5, 0.25, 9.9, 0, ROOF, 0);
      [[0, 4.85, 14.5, 0.2], [0, -4.85, 14.5, 0.2], [7.15, 0, 0.2, 9.9], [-7.15, 0, 0.2, 9.9]].forEach(function (p) { box(hall, M.white, p[2], 0.55, p[3], p[0], ROOF + 0.25, p[1]); });
      for (var i = 0; i < 6; i++) if (i !== 1) { box(hall, M.glass, 1.5, 1.3, 0.12, -5.6 + i * 2.24, 3.9, 4.7); box(hall, M.glass, 1.5, 1.3, 0.12, -5.6 + i * 2.24, 1.5, 4.7); }
      for (i = 0; i < 4; i++) box(hall, M.glass, 0.12, 1.3, 1.4, 7, 3.9, -3.3 + i * 2.2);

      /* HVAC & Chiller Systems: two rooftop chillers with turning fans */
      var fans = [], decks = [], sides = [];
      [-2.4, 2.4].forEach(function (z) {
        var c = group(hall, 0.6, ROOF + 0.25, z * 0.92);
        box(c, M.navy, 9.4, 0.3, 2.9, 0, 0.1, 0);
        box(c, M.dark, 8.9, 1.5, 1.6, 0, 0.4, 0);
        [-3.2, -0.6, 2].forEach(function (x) { rod(c, M.blue, 0.42, 1.8, x, 0.95, 0, 'x', 18); });
        [-1, 1].forEach(function (s) {
          var panel = group(c, 0, 0, s * 1.35);
          box(panel, M.white, 9.2, 0.12, 0.14, 0, 0.4, 0); box(panel, M.white, 9.2, 0.12, 0.14, 0, 1.85, 0);
          for (var n = 0; n < 5; n++) box(panel, M.white, 0.14, 1.5, 0.16, -4.55 + n * 2.275, 0.42, 0);
          for (n = 0; n < 8; n++) box(panel, M.sky, 9, 0.07, 0.07, 0, 0.58 + n * 0.16, 0);
          sides.push([panel, s]);
        });
        var deck = group(c, 0, 2, 0);
        box(deck, M.white, 9.4, 0.22, 2.9, 0, 0, 0);
        for (var f = 0; f < 4; f++) {
          rod(deck, M.navy, 0.98, 0.42, -3.45 + f * 2.3, 0.2, 0, 'y', 26);
          rod(deck, M.sky, 0.86, 0.03, -3.45 + f * 2.3, 0.61, 0, 'y', 26);
          var fan = group(deck, -3.45 + f * 2.3, 0.68, 0);
          rod(fan, M.navy, 0.2, 0.14, 0, 0, 0, 'y', 14);
          for (var b = 0; b < 5; b++) {
            var arm = new T.Group(); arm.rotation.y = b * 1.2566; fan.add(arm);
            var blade = box(arm, M.white, 0.68, 0.04, 0.34, 0.48, 0.05, 0); blade.rotation.x = 0.35;
          }
          fans.push(fan);
        }
        decks.push(deck);
      });
      parts.h1 = function (apart, here, time, step) {
        decks.forEach(function (d) { d.position.y = 2 + apart * 2.1; });
        sides.forEach(function (s) { s[0].position.z = s[0].userData.home.z + s[1] * apart * 0.95; });
        fans.forEach(function (f, i) { f.rotation.y += step * (i % 2 ? 7 : -7); });
      };

      /* Chilled Water Piping & Ducting: supply and return up the front wall, duct along the roof edge */
      var paths = [
        pipe(hall, M.blue, [[-3.9, 1.3, 10.2], [-3.9, 1.3, 5.6], [-3.9, ROOF + 1.5, 5.6], [-5.6, ROOF + 1.5, 5.6], [-5.6, ROOF + 1.5, 2.2], [-3.8, ROOF + 1.5, 2.2]], 0.27, 0.7),
        pipe(hall, M.steel, [[-2.8, 1.3, 10.2], [-2.8, 1.3, 5.6], [-2.8, ROOF + 0.95, 5.6], [-6.4, ROOF + 0.95, 5.6], [-6.4, ROOF + 0.95, -2.2], [-3.8, ROOF + 0.95, -2.2]], 0.27, 0.7)
      ];
      [2.6, 4.9].forEach(function (y) { box(hall, M.navy, 1.9, 0.14, 0.9, -3.35, y, 5.15); });
      [-3.9, -2.8].forEach(function (x) { rod(hall, M.navy, 0.44, 0.14, x, 1.3, 7.2, 'z', 18); rod(hall, M.navy, 0.44, 0.14, x, 1.3, 9, 'z', 18); });
      rod(hall, M.blue, 0.4, 0.07, -2.8, 2.05, 8.1, 'y', 18); rod(hall, M.dark, 0.07, 0.6, -2.8, 1.5, 8.1, 'y', 8); rod(hall, M.navy, 0.4, 0.5, -2.8, 1.3, 8.1, 'z', 16);

      var ducts = [];
      for (i = 0; i < 4; i++) {
        var duct = group(hall, 0.9 + i * 1.55, 5, 5.5);
        box(duct, M.steel, 1.42, 0.95, 1.15, 0, 0, 0);
        [-0.7, 0.7].forEach(function (x) { box(duct, M.white, 0.09, 1.12, 1.32, x, -0.08, 0); });
        if (i % 2) { box(duct, M.white, 0.8, 0.3, 0.8, 0, -0.3, 0); box(duct, M.navy, 1.05, 0.08, 1.05, 0, -0.38, 0); }
        ducts.push(duct);
      }
      var fall = group(hall, 6.9, 0, 5.5);
      box(fall, M.steel, 1.05, 4.2, 1.1, 0, 1.75, 0);
      [2.9, 4.6, 5.95].forEach(function (y) { box(fall, M.white, 1.2, 0.09, 1.28, 0, y, 0); });
      ducts.push(fall);

      var pulses = new T.InstancedMesh(new T.TorusGeometry(0.33, 0.085, 8, 18), M.glow, 26);
      pulses.frustumCulled = false; pulses.userData.moves = true;
      hall.add(pulses);
      var dummy = new T.Object3D(), ahead = new T.Vector3();
      parts.h2 = function (apart, here, time) {
        ducts.forEach(function (d, n) { d.position.x = d.userData.home.x + (n - 1.5) * apart * 0.62; d.position.z = d.userData.home.z + apart * (0.5 + n % 2 * 0.7); });
        for (var n = 0; n < 26; n++) {
          var way = n % 2, u = (Math.floor(n / 2) / 13 + time * 0.045) % 1;
          if (way) u = 1 - u;
          paths[way].getPointAt(u, dummy.position);
          paths[way].getTangentAt(u, ahead);
          dummy.lookAt(ahead.add(dummy.position));
          dummy.scale.setScalar(0.92 + 0.22 * here);
          dummy.updateMatrix(); pulses.setMatrixAt(n, dummy.matrix);
        }
        pulses.instanceMatrix.needsUpdate = true;
      };
    }());

    /* Compressors, Pumps & Control Panels: pump skid and switchgear */
    (function () {
      var skid = group(world, -0.8, 0, 7.8), doors = [], motors = [], guards = [], i;
      box(skid, M.concrete, 8, 0.25, 5.4, 0.6, 0, 0);
      [-1.7, -0.2, 1.3].forEach(function (x) {
        var g = group(skid, x, 0.25, 0.7);
        box(g, M.navy, 1, 0.22, 2.9, 0, 0, 0);
        rod(g, M.blue, 0.42, 1.2, 0, 0.75, 0.7, 'z', 20);
        for (i = 0; i < 6; i++) rod(g, M.navy, 0.47, 0.05, 0, 0.75, 0.25 + i * 0.18, 'z', 20);
        rod(g, M.white, 0.58, 0.55, 0, 0.75, -0.85, 'z', 22);
        rod(g, M.steel, 0.22, 0.75, 0, 1.2, -0.85, 'y', 14); rod(g, M.navy, 0.36, 0.1, 0, 1.95, -0.85, 'y', 16);
        rod(g, M.steel, 0.09, 1, 0, 0.75, -0.2, 'z', 8);
        var spin = group(g, 0, 0.75, -0.2); box(spin, M.sky, 0.5, 0.12, 0.2, 0, -0.06, 0); motors.push(spin);
        var guard = group(g, 0, 0.75, 1.42); rod(guard, M.white, 0.44, 0.16, 0, 0, 0, 'z', 20); guards.push(guard);
      });
      pipe(skid, M.steel, [[-2.3, 2.45, -0.15], [2, 2.45, -0.15]], 0.24);
      [2.9, 4].forEach(function (x, n) {
        var c = group(skid, x, 0.25, -0.2);
        box(c, M.white, 1.02, 2.5, 0.12, 0, 0, -0.55); box(c, M.white, 0.08, 2.5, 1.1, -0.47, 0, 0); box(c, M.white, 0.08, 2.5, 1.1, 0.47, 0, 0);
        box(c, M.white, 1.02, 0.08, 1.1, 0, 2.42, 0); box(c, M.navy, 1.04, 0.14, 1.14, 0, 0, 0);
        for (i = 0; i < 4; i++) { box(c, M.dark, 0.72, 0.34, 0.12, 0, 0.35 + i * 0.5, -0.42); box(c, i % 2 ? M.blue : M.sky, 0.16, 0.2, 0.1, -0.2 + (i % 3) * 0.2, 0.42 + i * 0.5, -0.33); }
        var door = group(c, -0.5, 0, 0.56);
        box(door, M.white, 1, 2.42, 0.07, 0.5, 0.04, 0); box(door, M.navy, 0.07, 0.36, 0.09, 0.86, 1.1, 0.03);
        box(door, M.glass, 0.5, 0.36, 0.05, 0.5, 1.75, 0.03);
        [0.36, 0.5, 0.64].forEach(function (lx) { put(new T.SphereGeometry(0.05, 8, 6), M.lamp, door, lx, 1.55, 0.06); });
        doors.push(door);
      });
      parts.h3 = function (apart, here, time, step) {
        doors.forEach(function (d, n) { d.rotation.y = -Math.max(0, here - n * 0.12) * 1.75; });
        motors.forEach(function (m) { m.rotation.z += step * 9; });
        guards.forEach(function (g, n) { g.position.z = 1.42 + apart * (0.9 + n * 0.25); });
      };
    }());

    /* Preventive & Corrective Maintenance: air handling unit with its filters pulled out */
    (function () {
      var g = group(world, 7.5, 0, 6.8), filters = [], i;
      box(g, M.concrete, 5.4, 0.2, 4.6, 0, 0, 0);
      box(g, M.navy, 4.4, 0.25, 2.1, 0, 0.2, -0.7);
      box(g, M.white, 4.4, 0.12, 2.1, 0, 2.45, -0.7); box(g, M.white, 4.4, 2, 0.1, 0, 0.45, -1.7);
      box(g, M.white, 0.1, 2, 2.1, -2.15, 0.45, -0.7); box(g, M.white, 1.5, 2, 2.1, 1.45, 0.45, -0.7);
      rod(g, M.navy, 0.62, 0.1, 1.45, 1.45, 0.38, 'z', 24); rod(g, M.sky, 0.5, 0.12, 1.45, 1.45, 0.39, 'z', 24);
      var wheel = group(g, 1.45, 1.45, 0.47);
      for (i = 0; i < 6; i++) { var arm = new T.Group(); arm.rotation.z = i * 1.0472; wheel.add(arm); box(arm, M.navy, 0.38, 0.12, 0.03, 0.24, -0.06, 0); }
      for (i = 0; i < 3; i++) {
        var f = group(g, -1.65 + i * 0.85, 0.5, -0.7);
        box(f, M.navy, 0.72, 1.85, 0.08, 0, 0, 0.98); box(f, M.navy, 0.72, 0.1, 1.9, 0, 0, 0); box(f, M.navy, 0.72, 0.1, 1.9, 0, 1.75, 0);
        for (var n = 0; n < 9; n++) box(f, M.sky, 0.6, 1.65, 0.06, 0, 0.1, -0.85 + n * 0.21);
        box(f, M.white, 0.3, 0.09, 0.1, 0, 0.9, 1.06);
        filters.push(f);
      }
      person(g, 0.7, 1.8, 3.6, M.white, M.navy);
      parts.h4 = function (apart, here, time, step) {
        filters.forEach(function (f, n) { f.position.z = -0.7 + Math.max(0, here - n * 0.22) * 1.75; });
        wheel.rotation.z += step * 4 * (1 - here * 0.8);
      };
    }());

    /* ---------- Landscaping ---------- */
    (function () {
      /* The corporate tower the garden belongs to */
      var tower = group(world, 18.5, 0, -8.6), f;
      box(tower, M.navy, 8.4, 0.4, 6.8, 0, 0, 0);
      for (f = 0; f < 6; f++) { box(tower, M.glass, 7.4, 1.75, 5.8, 0, 0.4 + f * 2.1, 0); box(tower, M.white, 7.8, 0.35, 6.2, 0, 2.15 + f * 2.1, 0); }
      for (f = 0; f < 7; f++) box(tower, M.white, 0.12, 12.6, 0.14, -3.6 + f * 1.2, 0.4, 2.93);
      box(tower, M.white, 2.6, 0.2, 1.8, 0, 2.2, 3.8); rod(tower, M.navy, 0.08, 2.2, -1.1, 0, 4.5, 'y', 8); rod(tower, M.navy, 0.08, 2.2, 1.1, 0, 4.5, 'y', 8);

      function palm(parent, x, z, h, lean) {
        var g = group(parent, x, 0, z), k;
        var trunk = new T.QuadraticBezierCurve3(new T.Vector3(), new T.Vector3(lean * 0.2, h * 0.55, 0), new T.Vector3(lean, h, 0));
        put(new T.TubeGeometry(trunk, 10, 0.17, 8), M.trunk, g, 0, 0, 0);
        for (k = 1; k < 9; k++) { var p = trunk.getPoint(k / 9); rod(g, M.soil, 0.2, 0.06, p.x, p.y, p.z, 'y', 8); }
        var crown = group(g, lean, h, 0);
        for (k = 0; k < 11; k++) {
          var turn = k / 11 * 6.283, up = k % 2 ? 0.95 : 0.35, verts = [], len = k % 2 ? 1.9 : 2.3, segs = 7;
          var at = function (t, side) {
            var w = Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * 0.36 * side;
            var out = len * t, y = up * t * 1.5 - 2.3 * t * t - Math.abs(side) * 0.13;
            return [Math.cos(turn) * out - Math.sin(turn) * w, y, Math.sin(turn) * out + Math.cos(turn) * w];
          };
          for (var s = 0; s < segs; s++) [-1, 1].forEach(function (side) {
            var a = at(s / segs, 0), b = at((s + 1) / segs, 0), c = at(s / segs, side), d = at((s + 1) / segs, side);
            verts.push.apply(verts, [].concat(a, b, c, b, d, c));
          });
          var geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3)); geo.computeVertexNormals();
          put(geo, M.leaf, crown, 0, 0, 0);
        }
        put(new T.SphereGeometry(0.26, 10, 8), M.trunk, crown, 0, -0.05, 0);
        g.userData.crown = crown;
        return g;
      }
      function tree(parent, x, z, size) {
        var g = group(parent, x, 0, z);
        rod(g, M.trunk, 0.16 * size, 1.7 * size, 0, 0, 0, 'y', 8, 0.1 * size);
        [[0, 2.5, 0, 1.15], [0.7, 2.1, 0.3, 0.8], [-0.65, 2.15, -0.25, 0.85], [0.1, 2, 0.75, 0.7]].forEach(function (b, i) {
          put(new T.IcosahedronGeometry(b[3] * size, 2), i % 2 ? M.moss : M.green, g, b[0] * size, b[1] * size, b[2] * size).scale.y = 0.85;
        });
        return g;
      }
      function shrub(parent, x, z, r) { var g = group(parent, x, 0, z); put(new T.IcosahedronGeometry(r, 2), M.green, g, 0, r * 0.55, 0).scale.y = 0.8; return g; }
      function flowers(parent, x, z, w, d) {
        var g = group(parent, x, 0, z), petals = [M.petalA, M.petalB, M.petalC];
        box(g, M.white, w + 0.24, 0.2, d + 0.24, 0, 0, 0); box(g, M.soil, w, 0.06, d, 0, 0.18, 0);
        for (var i = 0, a = 0; a < w - 0.2; a += 0.36) for (var b = 0; b < d - 0.2; b += 0.36) {
          i++; put(new T.IcosahedronGeometry(0.15, 1), petals[i % 3], g, -w / 2 + 0.24 + a, 0.42 + (i % 4) * 0.04, -d / 2 + 0.24 + b);
          put(new T.IcosahedronGeometry(0.14, 0), M.green, g, -w / 2 + 0.24 + a, 0.28, -d / 2 + 0.24 + b);
        }
        return g;
      }

      /* Garden Layout & Site Preparation: four plots made of gravel, soil and turf that stack into place */
      var plots = [], plants = [], crowns = [], heads = [];
      [[-3.85, -3.7], [3.85, -3.7], [-3.85, 3.7], [3.85, 3.7]].forEach(function (c, i) {
        var g = group(world, 18.4 + c[0], 0, 3 + c[1]);
        var gravel = group(g), soil = group(g), turf = group(g);
        box(gravel, M.sand, 6.9, 0.14, 6.6, 0, 0.02, 0);
        box(soil, M.soil, 6.7, 0.2, 6.4, 0, 0.16, 0);
        box(turf, i % 3 ? M.moss : M.green, 6.7, 0.14, 6.4, 0, 0.36, 0);
        for (var s = 0; s < 4; s++) if (i === 3) box(turf, M.moss, 0.84, 0.015, 6.4, -2.52 + s * 1.68, 0.5, 0);
        var ground = group(turf, 0, 0.5, 0);
        plots.push({ soil: soil, turf: turf, ground: ground, i: i });
      });
      var g0 = plots[0].ground, g1 = plots[1].ground, g2 = plots[2].ground, g3 = plots[3].ground;

      /* Ornamental & Tropical Planting */
      plants.push(palm(g0, -2.1, -1.9, 5.4, 0.5), palm(g0, 1.9, -2.2, 4.5, -0.4), tree(g0, -0.2, 0.6, 0.95), shrub(g0, -2.4, 1, 0.62), shrub(g0, -2.5, 2.2, 0.5), shrub(g0, 2.4, 1.7, 0.55),
        palm(g1, 2.1, -2, 5.6, -0.6), tree(g1, -1.5, -1.6, 1.05), shrub(g1, 2.4, 0.4, 0.6), flowers(g1, -1.2, 2.2, 3.2, 1.2), shrub(g1, 1.7, 2.3, 0.5),
        flowers(g2, 1.2, -2.2, 3.2, 1.2), palm(g2, -2.2, 1.9, 4.8, 0.5), flowers(g2, -2.3, -1.3, 1.1, 2.2), shrub(g2, 2.5, 2.4, 0.55));
      plants.forEach(function (p) { if (p.userData.crown) crowns.push(p.userData.crown); });

      /* Paved walk between the plots */
      var walk = group(world, 18.4, 0, 3);
      for (f = -7; f <= 7; f += 0.98) { box(walk, M.white, 0.78, 0.16, 0.86, 0, 0, f); if (Math.abs(f) > 0.6) box(walk, M.white, 0.86, 0.16, 0.7, f, 0, 0); }

      /* Irrigation Systems */
      [[g2, 0.3, 1.1], [g0, 1, -0.6], [g3, 2.6, -2.5], [g1, 0.6, 0.4]].forEach(function (h) {
        var s = group(h[0], h[1], 0, h[2]);
        rod(s, M.navy, 0.09, 0.42, 0, 0, 0, 'y', 8); rod(s, M.blue, 0.15, 0.12, 0, 0.42, 0, 'y', 12);
        heads.push(s);
      });
      var PER = small ? 90 : 130, water = makePoints(heads.length * PER, 0xeaf5ff, 0.3), spot = new T.Vector3();
      water.points.material.opacity = 0.95;
      scene.add(water.points);

      /* Routine Grounds Maintenance: mowing the striped lawn */
      var mower = group(g3, 0, 0, 0);
      box(mower, M.blue, 0.9, 0.36, 1.15, 0, 0.16, 0); box(mower, M.navy, 0.5, 0.26, 0.5, 0, 0.5, 0.05);
      [[-0.5, 0.42], [0.5, 0.42], [-0.5, -0.42], [0.5, -0.42]].forEach(function (w) { rod(mower, M.dark, 0.19, 0.12, w[0], 0.19, w[1], 'x', 14); });
      strut(mower, M.dark, [-0.36, 0.45, -0.5], [-0.36, 1.2, -1.35], 0.06); strut(mower, M.dark, [0.36, 0.45, -0.5], [0.36, 1.2, -1.35], 0.06); box(mower, M.dark, 0.8, 0.07, 0.07, 0, 1.17, -1.35);
      person(mower, 0, -1.8, 0, M.white, M.blue);

      function sway(time) { crowns.forEach(function (c, i) { c.rotation.set(Math.sin(time * 0.9 + i) * 0.05, 0, Math.cos(time * 0.7 + i * 2) * 0.06); }); }

      parts.l1 = function (apart, here, time) {
        plots.forEach(function (p) {
          var e = Math.min(1, Math.max(0, apart * 1.45 - p.i * 0.15));
          p.soil.position.y = e * 1.1; p.turf.position.y = e * 2.3;
        });
        sway(time);
      };
      parts.l2 = function (apart) {
        plants.forEach(function (p, i) { p.scale.setScalar(Math.max(0.001, 1 - Math.min(1, Math.max(0, apart * 1.9 - (i % 6) * 0.16)))); });
      };
      parts.l3 = function (apart, here, time) {
        var reach = 0.55 + 0.45 * here;
        water.each(function (n, out) {
          var h = heads[Math.floor(n / PER)], k = n % PER, life = (k / PER * 3 + time * 0.75) % 1;
          h.getWorldPosition(spot);
          var ang = Math.sin(time * 0.8 + spot.x) * 1.4 + (k % 3) * 2.094 + ((k * 7) % 11 - 5) * 0.035, v = (1.9 + (k % 7) * 0.17) * reach;
          out.set(spot.x + Math.cos(ang) * v * life, spot.y + 0.5 + (3.4 * life - 3.9 * life * life) * reach, spot.z + Math.sin(ang) * v * life);
        });
      };
      parts.l4 = function (apart, here, time) {
        var lap = (time * 0.11) % 1 * 4, lane = Math.floor(lap), t = lap - lane, down = lane % 2 === 0;
        var turn = Math.min(1, Math.max(0, (t - 0.88) / 0.12)), run = Math.min(1, t / 0.88), next = lane === 3 ? 0 : lane + 1;
        mower.position.set(-2.52 + (lane + (next - lane) * turn) * 1.68, 0, (down ? -1 : 1) * (1.6 - run * 3.2));
        mower.rotation.y = (down ? 0 : Math.PI) + turn * Math.PI;
      };
    }());

    /* On phones, tiny pieces skip the shadow pass: nobody sees their shadows, but each one costs time */
    function lights() {
      world.traverse(function (mesh) {
        if (!mesh.isMesh || mesh.isInstancedMesh) return;
        mesh.geometry.computeBoundingSphere();
        if (mesh.geometry.boundingSphere.radius < 0.75) mesh.castShadow = false;
      });
    }

    /* Soft round particles, for weld sparks and water */
    function makePoints(count, color, size) {
      var dot = document.createElement('canvas'); dot.width = dot.height = 32;
      var ctx = dot.getContext('2d'), grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
      grad.addColorStop(0, '#fff'); grad.addColorStop(0.55, 'rgba(255,255,255,.85)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 32, 32);
      var geo = new T.BufferGeometry(), data = new Float32Array(count * 3), v = new T.Vector3();
      geo.setAttribute('position', new T.BufferAttribute(data, 3));
      var points = new T.Points(geo, new T.PointsMaterial({ color: color, size: size, map: new T.CanvasTexture(dot), transparent: true, depthWrite: false }));
      points.frustumCulled = false; points.userData.moves = true;
      return { points: points, each: function (fn) {
        for (var i = 0; i < count; i++) { fn(i, v); data[i * 3] = v.x; data[i * 3 + 1] = v.y; data[i * 3 + 2] = v.z; }
        geo.attributes.position.needsUpdate = true;
      } };
    }

    bake(world);
    if (small) lights();

    /* ---------- Camera stops: target, radius to keep in view, bearing and height in degrees ---------- */
    var VIEWS = {
      overview: [-3, 4, 0, 25, -22, 25], divisions: [-1, 3, 0, 25, 20, 32],
      construction: [-17.5, 6.5, -1, 13, -34, 16],
      c1: [-18.5, 10.5, -5.5, 13, 27, 13], c2: [-18.6, 2.3, 6.6, 6, -14, 17], c3: [-8.2, 2.5, 6.6, 4.6, 34, 14], c4: [-13.2, 1.5, 11, 5.8, 12, 10],
      'construction-out': [-15.5, 6, 0, 14.5, 24, 24],
      hvac: [2, 5, -1, 11.5, 28, 24],
      h1: [2.6, 8, -4.6, 6.8, 36, 32], h2: [-0.6, 5, 0.8, 7.2, -28, 14], h3: [0.3, 1.5, 7.9, 4.4, 14, 15], h4: [7.3, 1.5, 7, 3.7, -20, 13],
      'hvac-out': [2.5, 4.5, 0, 12.5, -22, 26],
      landscaping: [18.4, 4, 0, 11.5, 26, 22],
      l1: [18.4, 1.6, 3, 9, 34, 34], l2: [16, 2.8, 1.2, 6.3, -16, 15], l3: [16, 1.3, 4.6, 5, 24, 20], l4: [21.8, 1.2, 6.8, 4.4, 38, 24],
      'landscaping-out': [18, 4, 0, 12.5, -20, 22]
    };
    var SERVICES = ['c1', 'c2', 'c3', 'c4', 'h1', 'h2', 'h3', 'h4', 'l1', 'l2', 'l3', 'l4'];

    var stops = Array.prototype.map.call(document.querySelectorAll('[data-stop]'), function (el) {
      return { el: el, view: VIEWS[el.dataset.stop], name: el.dataset.stop, y: 0 };
    });

    var width = 0, height = 0, shift = 0;
    function measure() {
      width = stage.clientWidth; height = stage.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      /* Beside the text on wide screens: aim the camera at the middle of the free space */
      shift = stacked.matches ? 0 : 0.19;
      if (shift) camera.setViewOffset(width, height, -width * shift, 0, width, height); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      /* Nearly square view on phones: step back so the whole board fits */
      var tight = stacked.matches && camera.aspect < 1.3;
      VIEWS.overview[0] = stacked.matches ? 0 : -3; VIEWS.overview[3] = tight ? 28.5 : 25;
      VIEWS.divisions[0] = stacked.matches ? 0 : -1; VIEWS.divisions[3] = tight ? 28.5 : 25;
      stops.forEach(function (s) { var r = s.el.getBoundingClientRect(); s.y = r.top + scrollY + r.height / 2; });
      wake();
    }

    function smooth(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }

    /* Where the visitor is, as a position in the list of stops (2.5 = halfway from stop 2 to 3) */
    function place() {
      var box = stage.getBoundingClientRect();
      var line = scrollY + (stacked.matches ? (box.bottom + innerHeight) / 2 : box.top + box.height / 2);
      if (line <= stops[0].y) return 0;
      for (var i = 1; i < stops.length; i++) if (line < stops[i].y) return i - 1 + (line - stops[i - 1].y) / (stops[i].y - stops[i - 1].y);
      return stops.length - 1;
    }

    var view = VIEWS.overview.slice(), from = [], aim = new T.Vector3();
    var at = 0, focus = null, pull = 0, focusView = VIEWS.overview, drag = 0, dragGoal = 0, tiltX = 0, tiltY = 0, mouseX = 0, mouseY = 0;
    var intro = calm.matches ? 1 : 0;

    function look(time) {
      var i = Math.min(stops.length - 1, Math.floor(at)), t = smooth(0.12, 0.72, at - i);
      var a = stops[i].view, b = (stops[i + 1] || stops[i]).view;
      for (var k = 0; k < 6; k++) { from[k] = a[k] + (b[k] - a[k]) * t; view[k] = from[k] + (focusView[k] - from[k]) * pull; }
      var travel = Math.hypot(b[0] - a[0], b[2] - a[2]);
      var radius = view[3] + Math.sin(t * Math.PI) * Math.min(4, travel * 0.12) * (1 - pull);
      var v = camera.fov * Math.PI / 360, h = Math.atan(Math.tan(v) * camera.aspect * (shift ? 0.6 : 1));
      var dist = radius / Math.sin(Math.min(v, h)) * (h < v ? 0.86 : 0.95);
      var idle = calm.matches ? 0 : Math.sin(time * 0.16) * 5;
      var az = (view[4] + idle + tiltX * 5 + drag + (1 - intro) * -38) * Math.PI / 180;
      var el = (view[5] - tiltY * 3 + (1 - intro) * 10) * Math.PI / 180;
      aim.set(view[0], view[1], view[2]);
      dist *= 1 + (1 - intro) * 0.35;
      camera.position.set(aim.x + Math.sin(az) * Math.cos(el) * dist, aim.y + Math.sin(el) * dist, aim.z + Math.cos(az) * Math.cos(el) * dist);
      camera.lookAt(aim);
    }

    /* Parts separate as the camera arrives at a service, then come together while it is being read */
    var rested = {};
    function pose(time, step) {
      SERVICES.forEach(function (name, n) {
        var index = stops.findIndex(function (s) { return s.name === name; }), d = at - index;
        var apart = calm.matches ? 0 : smooth(-0.8, -0.42, d) * (1 - smooth(-0.28, -0.02, d));
        var here = smooth(-0.55, -0.1, d) * (1 - smooth(0.4, 0.8, d));
        apart = Math.max(apart, 1 - smooth(0.1 + (n % 4) * 0.07 + Math.floor(n / 4) * 0.12, 0.6 + (n % 4) * 0.07 + Math.floor(n / 4) * 0.06, intro));
        /* A service that is far from view, and already together, can keep its last pose */
        var near = Math.abs(d) < 3 || at < 2.5 || pull > 0.01 || intro < 1 || calm.matches;
        if (near || !rested[name]) parts[name](apart, here * (1 - pull), time, step);
        rested[name] = !near;
      });
    }

    var running = false, visible = true, before = 0, clock = 0, frame = 0, slow = 0, seen = 0;
    function draw(now) {
      if (!visible || document.hidden) { running = false; return; }
      var raw = before ? (now - before) / 1000 : 0.016, step = Math.min(0.05, raw);
      before = now; clock += step; frame++;
      var ease = function (rate) { return calm.matches ? 1 : 1 - Math.exp(-step * rate); };
      var goal = place();
      at += ((calm.matches ? Math.round(goal) : goal) - at) * ease(5);
      if (intro < 1) intro = Math.min(1, intro + step / 3);
      pull += ((focus ? 1 : 0) - pull) * ease(4);
      drag += (dragGoal - drag) * ease(8);
      tiltX += (mouseX - tiltX) * ease(3); tiltY += (mouseY - tiltY) * ease(3);
      var time = calm.matches ? 3 : clock;
      pose(time, calm.matches ? 0 : step);
      look(time);
      if (frame % (small ? 5 : 2) === 1 || calm.matches) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      if (frame === 1) root.classList.add('ready3d');

      /* If the device struggles, draw fewer pixels rather than drop frames */
      if (raw < 0.25 && frame > 30) { seen++; if (raw > 0.027) slow++; }
      if (seen === 90) {
        if (slow > 45 && dpr > 0.8) { dpr = Math.max(0.8, dpr * 0.75); measure(); }
        seen = slow = 0;
      }
      if (calm.matches) { running = false; return; }
      requestAnimationFrame(draw);
    }
    function wake() { if (!running && visible) { running = true; before = 0; requestAnimationFrame(draw); } }

    /* ---------- Input ---------- */
    new IntersectionObserver(function (list) { visible = list[list.length - 1].isIntersecting; wake(); }).observe(stage);
    document.addEventListener('visibilitychange', wake);
    addEventListener('scroll', wake, { passive: true });
    new ResizeObserver(measure).observe(document.body);
    new ResizeObserver(measure).observe(stage);
    if (document.fonts) document.fonts.ready.then(measure);

    document.querySelectorAll('[data-focus]').forEach(function (link) {
      function on() { focus = link; focusView = VIEWS[link.dataset.focus]; wake(); }
      function off() { if (focus === link) focus = null; wake(); }
      link.addEventListener('pointerenter', function (event) { if (event.pointerType === 'mouse') on(); });
      link.addEventListener('pointerleave', off);
      link.addEventListener('click', off);
    });

    addEventListener('pointermove', function (event) {
      if (event.pointerType !== 'mouse') return;
      mouseX = event.clientX / innerWidth * 2 - 1; mouseY = event.clientY / innerHeight * 2 - 1;
    }, { passive: true });

    /* Drag or swipe sideways to turn the model; it settles back when released */
    var grab = null;
    canvas.addEventListener('pointerdown', function (event) { grab = event.clientX; canvas.setPointerCapture(event.pointerId); stage.classList.add('held'); });
    canvas.addEventListener('pointermove', function (event) { if (grab !== null) { dragGoal = Math.max(-75, Math.min(75, (grab - event.clientX) / Math.max(280, width * 0.5) * 120)); wake(); } });
    ['pointerup', 'pointercancel'].forEach(function (type) { canvas.addEventListener(type, function () { grab = null; dragGoal = 0; stage.classList.remove('held'); }); });

    canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); visible = false; give(); });

    measure();
  }
}());
