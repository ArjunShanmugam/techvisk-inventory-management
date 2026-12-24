export interface TreemapInput {
  id: number | null;
  name: string;
  value: number;
}

export interface TreemapRect {
  id: number | null;
  name: string;
  value: number;
  percent: number;
  percentLabel: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  bg: string;
  fg: string;
  displayMode: 'full' | 'name-pct' | 'tooltip-only';
}

const ORANGE_SHADES = [
  '#9A2C08',
  '#C2370A',
  '#E8440F',
  '#F36D3A',
  '#F99D76',
  '#FFCDB5',
];

interface NormalizedNode {
  id: number | null;
  name: string;
  value: number;
  percent: number;
  percentLabel: string;
  bg: string;
  fg: string;
}

function classifyDisplayMode(
  widthPct: number,
  heightPct: number,
): 'full' | 'name-pct' | 'tooltip-only' {
  if (widthPct >= 18 && heightPct >= 34) {
    return 'full';
  }
  if (widthPct >= 11 && heightPct >= 20) {
    return 'name-pct';
  }
  return 'tooltip-only';
}

function partitionBalanced(
  nodes: NormalizedNode[],
): [NormalizedNode[], NormalizedNode[]] {
  if (nodes.length <= 1) {
    return [nodes, []];
  }
  const total = nodes.reduce((s, n) => s + n.value, 0);
  const half = total / 2;

  let bestIdx = 1;
  let bestDiff = Infinity;
  let running = 0;

  for (let i = 0; i < nodes.length - 1; i++) {
    running += nodes[i].value;
    const diff = Math.abs(running - half);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i + 1;
    }
  }

  return [nodes.slice(0, bestIdx), nodes.slice(bestIdx)];
}

function splitRect(
  nodes: NormalizedNode[],
  x: number,
  y: number,
  w: number,
  h: number,
  canvasWidth: number,
  canvasHeight: number,
  out: TreemapRect[],
): void {
  if (nodes.length === 0) {
    return;
  }
  if (nodes.length === 1) {
    const n = nodes[0];
    const leftPct = (x / canvasWidth) * 100;
    const topPct = (y / canvasHeight) * 100;
    const widthPct = (w / canvasWidth) * 100;
    const heightPct = (h / canvasHeight) * 100;
    out.push({
      id: n.id,
      name: n.name,
      value: n.value,
      percent: n.percent,
      percentLabel: n.percentLabel,
      leftPct,
      topPct,
      widthPct,
      heightPct,
      bg: n.bg,
      fg: n.fg,
      displayMode: classifyDisplayMode(widthPct, heightPct),
    });
    return;
  }

  const [groupA, groupB] = partitionBalanced(nodes);
  const sumA = groupA.reduce((s, n) => s + n.value, 0);
  const sumB = groupB.reduce((s, n) => s + n.value, 0);
  const total = sumA + sumB;
  const ratioA = total > 0 ? sumA / total : 0.5;

  if (w >= h) {
    const wA = w * ratioA;
    splitRect(groupA, x, y, wA, h, canvasWidth, canvasHeight, out);
    splitRect(groupB, x + wA, y, w - wA, h, canvasWidth, canvasHeight, out);
  } else {
    const hA = h * ratioA;
    splitRect(groupA, x, y, w, hA, canvasWidth, canvasHeight, out);
    splitRect(groupB, x, y + hA, w, h - hA, canvasWidth, canvasHeight, out);
  }
}

/**
 * Computes a balanced squarified treemap layout that splits both horizontally
 * and vertically so block areas match category values without skinny columns.
 */
export function computeSquarifiedTreemap(
  items: TreemapInput[],
  canvasWidth = 1000,
  canvasHeight = 340,
): TreemapRect[] {
  const positive = items
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

  if (positive.length === 0) {
    return [];
  }

  const totalValue = positive.reduce((s, i) => s + i.value, 0);

  const nodes: NormalizedNode[] = positive.map((item, idx) => {
    const shadeIdx =
      positive.length === 1
        ? 0
        : Math.min(
            ORANGE_SHADES.length - 1,
            Math.round(
              (idx / (positive.length - 1)) * (ORANGE_SHADES.length - 1),
            ),
          );
    const bg = ORANGE_SHADES[shadeIdx];
    const fg = shadeIdx <= 1 ? '#FFFFFF' : '#18181B';
    const percent = (item.value / totalValue) * 100;
    return {
      id: item.id,
      name: item.name,
      value: item.value,
      percent,
      percentLabel: `${percent.toFixed(1)}%`,
      bg,
      fg,
    };
  });

  const results: TreemapRect[] = [];
  splitRect(
    nodes,
    0,
    0,
    canvasWidth,
    canvasHeight,
    canvasWidth,
    canvasHeight,
    results,
  );
  return results;
}
