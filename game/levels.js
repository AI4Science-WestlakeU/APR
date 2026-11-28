const banks = (span) => [[[-60, 0], [0, 0]], [[span * 2, 0], [span * 2 + 60, 0]]];
export const LEVELS = [
  {
    id: 1,
    span: 4,
    load: 1500,
    beams: 6,
    cables: 0,
    anchors: [[0, 0], [4, 0], [0, -1], [4, -1]],
    region: { gx0: 0, gx1: 4, gy0: -2, gy1: 2 },
    ground: banks(4),
    depth: 5.4,
    top: 5.6
  },
  {
    id: 2,
    span: 6,
    load: 2e3,
    beams: 11,
    cables: 0,
    anchors: [[0, 0], [6, 0], [0, -1], [6, -1], [3, -2]],
    region: { gx0: 0, gx1: 6, gy0: -2, gy1: 2 },
    rock: [[3, -9, 3, -3]],
    spire: { gx: 3, gy: -2 },
    ground: banks(6),
    depth: 7,
    top: 5.6
  },
  {
    id: 3,
    span: 8,
    load: 2200,
    beams: 14,
    cables: 8,
    cableReach: 6,
    cartStart: -5.5,
    anchors: [[0, 0], [8, 0], [0, -1], [8, -1], [-2, 0], [10, 0]],
    region: { gx0: 0, gx1: 8, gy0: -2, gy1: 3 },
    ground: banks(8),
    depth: 6,
    top: 7.4
  }
];
