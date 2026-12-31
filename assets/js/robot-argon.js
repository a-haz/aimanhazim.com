/*
 * robot-argon.js
 *
 * True 3D Argon glyph walker: heavy wide-stance four-legged mech with an
 * hourglass chassis, burnt-orange thermal processor core, orange front knee
 * actuators, and pivoting sensor turret. Rendered in the cell grid using
 * monospace letter and symbol glyphs instead of solid squares, sharing the
 * roaming behaviour, camera, floor and poses from robot.js.
 */
function startArgonRobot(listen) {
  'use strict';
  if (typeof window.createRoamingRobot !== 'function') return;

  return window.createRoamingRobot(listen, {
    camYaw: 0.72,
    camPitch: 0.44,
    targetY: 0.44,
    height: 0.62,
    duty: 0.75,
    glyphMode: true,
    zoom: 0.82,
    box: { w: 1.12, h: 0.96, d: 0.64 },
    envelope: [[1.08, 0.78], [0.95, 1.0], [0.6, 1.05], [0, 1.25]],
    poses: {
      sit:   { y: 0.42, pitch: 0.34,  ox: -0.08, ff: 0.06, mf: 0, hf: 0.16,  fz: 0.04 },
      lie:   { y: 0.22, pitch: 0,     ox: 0,     ff: 0.04, mf: 0, hf: -0.04, fz: 0.20 },
      bow:   { y: 0.42, pitch: -0.26, ox: 0.06,  ff: 0.30, mf: 0, hf: -0.04, fz: 0.05 },
      sniff: { y: 0.50, pitch: -0.14, ox: 0.05,  ff: 0.06, mf: 0, hf: 0,     fz: 0.02 }
    },
    legs: [
      { hx:  0.42, hy: -0.02, hz:  0.34, side:  1, row: 0, fx:  0.66, fz:  0.88, offset: 0.25 },
      { hx:  0.42, hy: -0.02, hz: -0.34, side: -1, row: 0, fx:  0.66, fz: -0.88, offset: 0.75 },
      { hx: -0.42, hy: -0.02, hz:  0.34, side:  1, row: 2, fx: -0.66, fz:  0.88, offset: 0.0  },
      { hx: -0.42, hy: -0.02, hz: -0.34, side: -1, row: 2, fx: -0.66, fz: -0.88, offset: 0.5  }
    ],
    build: function (g) {
      // Hourglass mechanical chassis: front thermal-core housing, narrow spine waist, rear battery block.
      var FRONT = g.roundedBox(2400, 0.32, 0.15, 0.36, 4.0, function (x, y, z) {
        if (y > 0.3 && Math.abs(x) < 0.52 && Math.abs(z) < 0.48) {
          return Math.abs(x) < 0.22 && Math.abs(z) < 0.22 ? g.M_CORE_HOT : g.M_CORE;
        }
        if (Math.abs(z) > 0.82) return g.M_SEAM;
        if (y < -0.55) return g.M_DARK;
        return g.M_PLAIN;
      });
      var WAIST = g.roundedBox(700, 0.16, 0.10, 0.15, 4.5, function () { return g.M_WAIST; });
      var REAR = g.roundedBox(2000, 0.30, 0.14, 0.34, 4.0, function (x, y, z) {
        if (y > 0.35 && Math.abs(x) < 0.55 && Math.abs(z) < 0.55) return g.M_JOINT;
        if (Math.abs(z) > 0.82) return g.M_SEAM;
        if (y < -0.55) return g.M_DARK;
        return g.M_PLAIN;
      });
      // Pivoting sensor turret with thermal aperture (M_LENS dims when resting) & stereo optics.
      var NECK = g.tube(8, 12, 0.06, 0.055, g.M_WAIST);
      var HEAD = g.roundedBox(1600, 0.20, 0.13, 0.24, 4.2, function (x, y, z) {
        if (x > 0.65 && Math.abs(y) < 0.38 && Math.abs(z) < 0.34) return g.M_LENS;
        if (x > 0.60 && Math.abs(z) > 0.55 && Math.abs(y) < 0.42) return g.M_FOOT;
        if (y > 0.45 && z < -0.25 && x > 0) return g.M_OPTIC;
        if (y < -0.5) return g.M_DARK;
        return g.M_PLAIN;
      });
      // Heavy articulated legs: thick struts, orange front knee housings, chunky foot pads.
      var FEMUR = g.tube(24, 12, 0.068, 0.054, g.M_VENT);
      var TIBIA = g.tube(28, 10, 0.052, 0.036, g.M_VENT);
      var HIP = g.sphere(140, 0.085, g.M_JOINT);
      var KNEE_FRONT = g.roundedBox(220, 0.095, 0.095, 0.095, 3.2, function () { return g.M_CORE; });
      var KNEE_REAR = g.roundedBox(220, 0.095, 0.095, 0.095, 3.2, function () { return g.M_JOINT; });
      var FOOT = g.roundedBox(180, 0.085, 0.055, 0.085, 3.0, function () { return g.M_FOOT; });
      var L1 = 0.56, L2 = 0.68;

      return {
        draw: function (a) {
          var B = a.B, O = a.O, clamp = a.clamp;
          a.dl(FRONT, B[0], B[1], B[2], a.toWorld(B, O, 0.30, 0, 0));
          a.dl(WAIST, B[0], B[1], B[2], a.toWorld(B, O, -0.02, -0.01, 0));
          a.dl(REAR, B[0], B[1], B[2], a.toWorld(B, O, -0.34, 0, 0));

          var Ts = a.duty / a.gaitF;
          var lift = 0.16 * clamp(a.gaitMag / 0.25, 0, 1);
          for (var i = 0; i < a.legs.length; i++) {
            var L = a.legs[i];
            var ph = (a.phase + L.offset) % 1;
            var fdx = -(a.bot.v + a.bot.w * L.fz) * Ts;
            var fdz = a.bot.w * L.fx * Ts;
            var fl = Math.hypot(fdx, fdz);
            if (fl > 0.55) { fdx *= 0.55 / fl; fdz *= 0.55 / fl; }
            var u, fy = 0;
            if (ph < a.duty) {
              u = 0.5 - ph / a.duty;
            } else {
              var sw = (ph - a.duty) / (1 - a.duty);
              u = -0.5 + sw * sw * (3 - 2 * sw);
              fy = lift * Math.sin(Math.PI * sw);
            }
            var fx = L.fx + a.legFx[i] - fdx * u;
            var fz = L.fz + a.legFz[i] + L.side * a.crouch * 0.04 - fdz * u;
            var hip = a.toWorld(B, O, L.hx, L.hy, L.hz);
            var foot = [fx, fy + a.legLift[i] + 0.055, fz];

            // Wide heavy mech IK: knees arch upward and outward
            var vx = foot[0] - hip[0], vz = foot[2] - hip[2], vy = foot[1] - hip[1];
            var d = Math.sqrt(vx * vx + vz * vz);
            var r = Math.min(L1 + L2 - 0.01, Math.sqrt(d * d + vy * vy));
            var a1 = Math.atan2(vy, d) + Math.acos(clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1));
            var hxn = vx / (d || 1), hzn = vz / (d || 1);
            var knee = [
              hip[0] + hxn * Math.cos(a1) * L1,
              hip[1] + Math.sin(a1) * L1,
              hip[2] + hzn * Math.cos(a1) * L1
            ];
            var fb = a.segBasis(hip, knee), tb = a.segBasis(knee, foot);
            a.dl(FEMUR, fb[0], fb[1], fb[2], hip);
            a.dl(TIBIA, tb[0], tb[1], tb[2], knee);
            a.dl(HIP, a.IDENT_A, a.IDENT_B, a.IDENT_C, hip);
            a.dl(L.row === 0 ? KNEE_FRONT : KNEE_REAR, a.IDENT_A, a.IDENT_B, a.IDENT_C, knee);
            a.dl(FOOT, a.IDENT_A, a.IDENT_B, a.IDENT_C, foot);
          }

          // Pivoting turret head
          var neckBase = a.toWorld(B, O, 0.50, 0.10, 0);
          var neckTop = a.toWorld(B, O, 0.60, 0.24, 0);
          var nb = a.segBasis(neckBase, neckTop);
          a.dl(NECK, nb[0], nb[1], nb[2], neckBase);
          var cyh = Math.cos(a.headYaw), syh = Math.sin(a.headYaw);
          var cph = Math.cos(a.headPitch), sph = Math.sin(a.headPitch);
          var ha = [cph * cyh, sph, -cph * syh];
          var hb = [-sph * cyh, cph, sph * syh];
          var hc = [syh, 0, cyh];
          var hcen = [neckTop[0] + ha[0] * 0.06, neckTop[1] + 0.04, neckTop[2] + ha[2] * 0.06];
          a.setHead(a.pw(hcen));
          a.dl(HEAD, ha, hb, hc, hcen);
        }
      };
    }
  });
}
