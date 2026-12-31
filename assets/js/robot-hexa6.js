/*
 * robot-hexa6.js
 *
 * Six-legged 3D pixel spider: wide flat body, six long spindly legs in a
 * tripod gait, neck and sensor head with an amber visor. Shares the roaming
 * behaviour, camera, floor, poses and interaction from robot.js.
 */
function startHexa6Robot(listen) {
  'use strict';
  if (typeof window.createRoamingRobot !== 'function') return;

  return window.createRoamingRobot(listen, {
    camYaw: 0.62,
    camPitch: 0.34,
    targetY: 0.42,
    height: 0.56,
    duty: 0.5,
    box: { w: 1.08, h: 0.92, d: 0.62 },
    envelope: [[1.08, 0.78], [0.95, 1.0], [0.5, 1.15], [0, 1.35]],
    // Hexapod poses: sit lowers the rear, lie splays the legs with belly down,
    // stretch (bow) reaches the front legs forward, sniff leans low.
    poses: {
      sit:   { y: 0.36, pitch: 0.34,  ox: -0.08, ff: 0.08, mf: 0.02, hf: 0.14,  fz: 0.04 },
      lie:   { y: 0.18, pitch: 0,     ox: 0,     ff: 0.04, mf: 0,    hf: -0.04, fz: 0.24 },
      bow:   { y: 0.36, pitch: -0.26, ox: 0.06,  ff: 0.34, mf: 0,    hf: -0.06, fz: 0.06 },
      sniff: { y: 0.44, pitch: -0.14, ox: 0.05,  ff: 0.08, mf: 0,    hf: 0,     fz: 0.02 }
    },
    legs: (function () {
      var list = [];
      [[0.44, 0.33], [0, 0.38], [-0.44, 0.33]].forEach(function (h, i) {
        [1, -1].forEach(function (side) {
          var group = (i + (side > 0 ? 0 : 1)) % 2;
          list.push({
            hx: h[0], hy: -0.03, hz: h[1] * side, side: side, row: i,
            fx: h[0] * 1.55 + (i === 0 ? 0.12 : i === 2 ? -0.12 : 0),
            fz: (h[1] + 0.62) * side,
            offset: group * 0.5
          });
        });
      });
      return list;
    })(),
    build: function (g) {
      var BODY = g.roundedBox(2600, 0.62, 0.15, 0.36, 4.2, function (x, y, z) {
        if (Math.abs(y) < 0.18 && Math.abs(x) < 0.85) {
          if (Math.abs(Math.abs(z) - 0.98) < 0.06 && Math.abs(x) < 0.6 && ((x * 14) | 0) % 2 === 0) return g.M_VENT;
        }
        if (Math.abs(Math.abs(x) - 0.35) < 0.035 && y > -0.2) return g.M_SEAM;
        if (Math.abs(y + 0.55) < 0.06) return g.M_SEAM;
        if (y < -0.7) return g.M_DARK;
        return g.M_PLAIN;
      });
      var DECK = g.roundedBox(900, 0.38, 0.05, 0.24, 3, function (x, y) {
        if (y > 0.6 && Math.abs(x) < 0.5) return g.M_SEAM;
        return g.M_PLAIN;
      });
      var HEAD = g.roundedBox(1500, 0.2, 0.12, 0.22, 3.6, function (x, y, z) {
        if (x > 0.72 && Math.abs(y) < 0.32 && Math.abs(z) < 0.72) return g.M_LENS;
        if (x > 0.55 && Math.abs(y) < 0.5) return g.M_DARK;
        if (Math.abs(x) < 0.08) return g.M_SEAM;
        return g.M_PLAIN;
      });
      var NECK = g.tube(8, 12, 0.055, 0.05, g.M_DARK);
      var FEMUR = g.tube(26, 10, 0.05, 0.038, g.M_PLAIN);
      var TIBIA = g.tube(34, 9, 0.036, 0.018, g.M_PLAIN);
      var KNEE = g.sphere(140, 0.062, g.M_JOINT);
      var HIP = g.sphere(140, 0.075, g.M_JOINT);
      var FOOT = g.sphere(50, 0.03, g.M_FOOT);
      var L1 = 0.56, L2 = 0.8;

      return {
        draw: function (a) {
          var B = a.B, O = a.O, clamp = a.clamp;
          a.dl(BODY, B[0], B[1], B[2], O);
          a.dl(DECK, B[0], B[1], B[2], a.toWorld(B, O, -0.05, 0.17, 0));

          var Ts = a.duty / a.gaitF;
          var lift = 0.16 * clamp(a.gaitMag / 0.25, 0, 1);
          for (var i = 0; i < a.legs.length; i++) {
            var L = a.legs[i];
            var ph = (a.phase + L.offset) % 1;
            var fdx = -(a.bot.v + a.bot.w * L.fz) * Ts;
            var fdz = a.bot.w * L.fx * Ts;
            var fl = Math.hypot(fdx, fdz);
            if (fl > 0.52) { fdx *= 0.52 / fl; fdz *= 0.52 / fl; }
            var u, fy = 0;
            if (ph < a.duty) {
              u = 0.5 - ph / a.duty;
            } else {
              var sw = (ph - a.duty) / (1 - a.duty);
              u = -0.5 + sw * sw * (3 - 2 * sw);
              fy = lift * Math.sin(Math.PI * sw);
            }
            var fx = L.fx + a.legFx[i] - fdx * u;
            var fz = L.fz + a.legFz[i] + L.side * a.crouch * 0.05 - fdz * u;
            var hip = a.toWorld(B, O, L.hx, L.hy, L.hz);
            var foot = [fx, fy + a.legLift[i] + 0.03, fz];

            // Two-link inverse kinematics in the vertical plane through hip and foot,
            // knee arched upward like a spider.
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
            a.dl(KNEE, a.IDENT_A, a.IDENT_B, a.IDENT_C, knee);
            a.dl(FOOT, a.IDENT_A, a.IDENT_B, a.IDENT_C, foot);
          }

          // Neck and head with amber sensor visor
          var neckBase = a.toWorld(B, O, 0.46, 0.13, 0);
          var neckTop = a.toWorld(B, O, 0.6, 0.33, 0);
          var nb = a.segBasis(neckBase, neckTop);
          a.dl(NECK, nb[0], nb[1], nb[2], neckBase);
          var cyh = Math.cos(a.headYaw), syh = Math.sin(a.headYaw);
          var cph = Math.cos(a.headPitch), sph = Math.sin(a.headPitch);
          var ha = [cph * cyh, sph, -cph * syh];
          var hb = [-sph * cyh, cph, sph * syh];
          var hc = [syh, 0, cyh];
          var hcen = [neckTop[0] + ha[0] * 0.05, neckTop[1] + 0.05, neckTop[2] + ha[2] * 0.05];
          a.setHead(a.pw(hcen));
          a.dl(HEAD, ha, hb, hc, hcen);
        }
      };
    }
  });
}
