// LOCKED LAYOUT: camera, road, coastline and buildings.
// Do not edit unless the client explicitly asks for one of these to move.
// `npm run verify` fails if anything in this file changes.
//
// Image coordinates are pixels in a 1080 x 1920 frame.

export const FRAME = { w: 1080, h: 1920 };
export const CAMERA = { height: 60, vfov: 56, horizon: 0.38 };

// The ten sea-wall points from the brief, % from left / % from top.
export const WALL_BRIEF = [
  [8, 100], [42, 79], [62, 63], [64, 57], [56, 49],
  [53, 47], [55, 44], [46, 42], [23, 41], [6.5, 40],
];

// Seaward top edge of the wall in px: brief points plus traced points between them.
export const WALL = [
  [86.4, 1920], [165, 1842], [240, 1764], [313, 1684], [388, 1597], [453.6, 1516.8],
  [510, 1445], [568, 1364], [625, 1282], [669.6, 1209.6], [689, 1155], [696, 1120],
  [691.2, 1094.4], [682, 1045], [655, 1000], [622, 960], [604.8, 940.8], [588, 921],
  [572.4, 902.4], [570, 880], [581, 860], [594, 844.8], [590, 830], [555, 815],
  [496.8, 806.4], [360, 797], [248.4, 787.2], [70.2, 768],
];

// Offsets landward from the wall, metres, as [distance along wall, offset].
export const OFFSETS = {
  kerbL: [[0, 11.3], [60, 12.3], [5000, 12.3]],
  median: [[0, 23.6], [150, 24.3], [320, 26.8], [5000, 26.8]],
  kerbR: [[0, 36.3], [60, 36.7], [250, 38.6], [5000, 39]],
  path: [[0, 45], [178, 46.4], [260, 50.5], [5000, 51]],
};

// Buildings: l / r = left and right edges, t = top, b = ground row (sets distance). px.
// kind: tower | block | deco
const T = (id, l, r, t, b, color, style = 0) => ({ id, kind: 'tower', l, r, t, b, color, style });
const B = (id, l, r, t, b, color, style = 0) => ({ id, kind: 'block', l, r, t, b, color, style });
const D = (id, l, r, t, b, color, accent) => ({ id, kind: 'deco', l, r, t, b, color, accent });

export const BUILDINGS = [
  // Tallest: 76-84 % from left, top at 21 % (from the brief)
  T('tallest', 820.8, 907.2, 403.2, 845, '#c9ae8c', 1),
  T('t01', 153, 184, 664, 774, '#b59472', 2),
  T('t02', 202, 252, 554, 773, '#a88c7c', 1),
  T('t03', 250, 293, 613, 772, '#8a776b', 0),
  T('t04', 310, 347, 645, 777, '#b59472', 0),
  T('t05', 321, 359, 689, 780, '#97836f', 2),
  T('t06', 361, 392, 660, 781, '#97836f', 1),
  T('t07', 387, 444, 506, 784, '#97836f', 1),
  T('t08', 425, 462, 616, 787, '#c4a582', 2),
  T('t09', 465, 513, 616, 789, '#c4a582', 0),
  T('t10', 528, 560, 598, 789, '#cbb08d', 1),
  T('t11', 561, 614, 572, 793, '#cbb08d', 0),
  T('t12', 601, 650, 677, 808, '#ba8768', 2),
  T('t13', 648, 678, 619, 802, '#ba8768', 1),
  T('t14', 678, 750, 500, 813, '#80736a', 1),
  T('t15', 749, 791, 498, 806, '#80736a', 0),
  T('t16', 770, 822, 575, 820, '#ba8768', 2),
  T('t18', 895, 935, 577, 822, '#c9ae8c', 0),
  T('t19', 844, 927, 623, 890, '#cbb08d', 2),
  T('t20', 920, 973, 634, 828, '#ab8d6c', 0),
  T('t21', 973, 1025, 674, 834, '#a08779', 1),
  T('t22', 1006, 1063, 603, 822, '#ab8d6c', 2),
  T('t23', 1064, 1112, 673, 830, '#a08779', 0),
  T('t24', 748, 844, 715, 852, '#a08779', 2),
  B('b01', 133, 155, 742, 772, '#a58a76'),
  B('b02', 185, 201, 702, 769, '#c4a582', 1),
  B('b03', 198, 208, 714, 770, '#ba8768'),
  B('b04', 296, 312, 721, 774, '#a08779', 1),
  B('b05', 375, 392, 722, 787, '#c4a582'),
  B('b06', 456, 468, 729, 790, '#c4a582', 1),
  B('b07', 512, 530, 685, 787, '#a08779'),
  B('b08', 557, 584, 693, 808, '#7d6d64', 1),
  B('b09', 653, 680, 753, 814, '#97836f'),
  B('b10', 737, 770, 751, 846, '#d2ba96', 1),
  B('b11', 920, 948, 821, 872, '#a58a76'),
  B('b12', 1025, 1040, 779, 838, '#c9ab87', 1),
  B('b13', 968, 1042, 815, 872, '#c0a080'),
  // Low buildings near the road: Mumbai Art Deco
  D('d01', 699, 735, 774, 858, '#dcbf98', '#a65a3c'),
  D('d02', 728, 812, 805, 905, '#cbb7a2', '#7a3f35'),
  D('d03', 823, 906, 810, 908, '#e0c49b', '#3f7a74'),
  D('d04', 960, 1024, 838, 896, '#d9b694', '#a65a3c'),
  D('d05', 832, 995, 862, 945, '#ecdcb8', '#3f7a74'),
  D('d06', 893, 1032, 916, 995, '#efe0bf', '#b5693f'),
  D('d07', 1018, 1210, 845, 1050, '#efe1c2', '#3f7a74'),
];

// Faint skyline beyond the open sea: [l, r, t] px
export const SKYLINE = [
  [-20, 21, 682], [21, 37, 701], [37, 47, 705], [47, 63, 701], [63, 74, 698],
  [74, 93, 695], [92, 117, 675], [117, 140, 689], [140, 162, 705], [-20, 12, 703],
  [12, 45, 716], [52, 82, 708], [100, 128, 712], [160, 200, 712], [196, 320, 718],
];
export const SKYLINE_BASE = 751;
export const LAND_BEHIND_TIP = [135, 753];
