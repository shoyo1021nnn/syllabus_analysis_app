/**
 * 画面に表示するレーダーチャートの、軸名の折り返しと半径。
 * ECharts は軸名を折り返さずに描くため、枠が狭いと左右で切れる。軸の向きごとに使える幅を求め、
 * 「・」や空白などの区切りで折り返す。それでも隣の軸名に重なる狭い枠では、行数を減らして「…」で省く
 * （全文はツールチップと全画面表示で読める）。値と max（スケール）には触れない。
 * PNG の保存は独自の余白とレイアウトを持つ（chartExportUtils.ts）ため、ここは使わない。
 */

/** 多角形の頂点と軸名の間隔（px） */
export const RADAR_NAME_GAP = 8;

/** 枠の端に残す余白（px） */
const EDGE_MARGIN = 4;

/** 軸名を折り返さずに収めるために、半径を縮めてよい下限（元の半径に対する比） */
const MIN_RADIUS_RATIO = 0.85;

/** 軸がこの数より多いときは、上下の間隔が狭いのでコードと名称を同じ行に置く */
const MAX_AXES_WITH_CODE_LINE = 12;

/** 区切りの記号がない長い複合語の、折り返してよい位置 */
const COMPOUND_BREAKS: [string, string][] = [
  ['マテリアル', 'ハンドリング'],
  ['デジタル', 'リテラシー'],
  ['マネジメント', 'スキル'],
  ['リーダー', 'シップ'],
  ['ジャーナ', 'リズム'],
  ['コミュニ', 'ケーション'],
  ['情報処理', '能力'],
  ['自己管理', '能力'],
];

/** 文字の幅の見積もり（em）。書体の違いで足りなくならないよう、少し広めに取る */
function textEm(text: string): number {
  let em = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) >= 0x100) em += 1;
    else if (/[MWmw&]/.test(ch)) em += 0.88;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (/[fijlrt\s,.\-()]/.test(ch)) em += 0.36;
    else em += 0.58;
  }
  return em;
}

/** 「・」の後、空白の後、開き括弧の前で区切る */
function splitWords(text: string): string[] {
  return text.match(/[^・\s(]+[・\s]?|\([^)]*\)?|[・\s]/g) ?? [text];
}

/** 1 行に収まらない語を、複合語の切れ目・ハイフン・カタカナの終わりで細かく区切る */
function splitCompound(word: string): string[] {
  let marked = word;
  for (const [head, tail] of COMPOUND_BREAKS) marked = marked.replace(head + tail, `${head}\n${tail}`);
  return marked
    .replace(/-(?=[A-Za-z])/g, '-\n')
    .replace(/([ァ-ヶー])(?=[一-龠])/g, '$1\n')
    .split('\n');
}

/** 幅ごとに文字の途中で区切る */
function chunkText(text: string, maxEm: number): string[] {
  const chunks: string[] = [];
  let chunk = '';
  for (const ch of text) {
    if (chunk && textEm(chunk + ch) > maxEm) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk += ch;
  }
  return chunk ? [...chunks, chunk] : chunks;
}

/** 一番長い語の幅（em） */
function longestWordEm(text: string): number {
  return Math.max(...splitWords(text).map((word) => textEm(word.trimEnd())));
}

/** 区切りの位置で折り返す。区切っても収まらない語だけは文字の途中で折り返す */
export function wrapLabel(text: string, maxEm: number): string[] {
  const pieces = splitWords(text).flatMap((word) => {
    if (textEm(word.trimEnd()) <= maxEm) return [word];
    return splitCompound(word).flatMap((part) => (textEm(part.trimEnd()) <= maxEm ? [part] : chunkText(part, maxEm)));
  });

  const lines: string[] = [];
  let line = '';
  for (const piece of pieces) {
    if (line && textEm((line + piece).trimEnd()) > maxEm) {
      lines.push(line.trimEnd());
      line = '';
    }
    line += piece;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

/** 行数を減らし、最後の行の終わりを「…」にする */
function limitLines(lines: string[], maxLines: number, maxEm: number): string[] {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  // 1 文字だけの行に「…」を付けても読めないので、前の行で省く
  if (maxLines > 1 && last.length < 2) return limitLines(lines, maxLines - 1, maxEm);
  while (last.length > 1 && textEm(last) + 1 > maxEm) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.replace(/[・,&\s]+$/, '')}…`;
  return kept;
}

interface RadarLayoutInput {
  /** 「コード\n名称」の形の軸名（getRadarIndicators が作る） */
  names: string[];
  width: number;
  height: number;
  /** 枠の短い辺の半分に対する半径の比（ECharts の radius の % と同じ意味） */
  radiusRatio: number;
  fontSize: number;
  lineHeight: number;
}

interface LabelBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 重なっている最初の 2 つの番号。なければ null */
function findOverlap(boxes: LabelBox[]): [number, number] | null {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) return [i, j];
    }
  }
  return null;
}

/** 枠の大きさに合わせて折り返した軸名と、半径（px）を返す */
export function layoutRadarLabels(input: RadarLayoutInput): { names: string[]; radius: number } {
  const { names, width, height, radiusRatio, fontSize, lineHeight } = input;
  const baseRadius = (Math.min(width, height) / 2) * radiusRatio;
  const step = (2 * Math.PI) / names.length;
  const sideSpace = width / 2 - EDGE_MARGIN;

  // 1 本目の軸は真上で、反時計回りに並ぶ。真上と真下の軸名だけは中央揃えになる
  const axes = names.map((name, idx) => {
    const [code, ...rest] = name.split('\n');
    const x = -Math.sin(step * idx);
    return { code, label: rest.join(' '), x, y: -Math.cos(step * idx), isCentered: Math.abs(x) < 1e-6 };
  });

  // 左右の軸名の一番長い語が収まるように、下限までの範囲で半径を縮める
  let radius = baseRadius;
  for (const axis of axes) {
    if (axis.isCentered) continue;
    radius = Math.min(radius, (sideSpace - longestWordEm(axis.label) * fontSize) / Math.abs(axis.x) - RADAR_NAME_GAP);
  }
  radius = Math.max(radius, baseRadius * MIN_RADIUS_RATIO);
  const reach = radius + RADAR_NAME_GAP;

  /** 軸名の行。code が inline のときは、コードを名称と同じ行に置いて 1 行減らす */
  const wrapAxis = (axis: (typeof axes)[number], inlineCode: boolean): { lines: string[]; maxEm: number } => {
    if (axis.isCentered) {
      // 両隣の軸名にかからない幅を目安にする。外側（上下）に伸びるので、コードの行は減らさなくてよい
      const maxEm = Math.max((2 * reach * Math.sin(step) - EDGE_MARGIN) / fontSize, longestWordEm(axis.label));
      return { lines: [axis.code, ...wrapLabel(axis.label, maxEm)], maxEm };
    }
    const maxEm = Math.max((sideSpace - reach * Math.abs(axis.x)) / fontSize, 3);
    if (!inlineCode) return { lines: [axis.code, ...wrapLabel(axis.label, maxEm)], maxEm };
    return { lines: wrapLabel(`${axis.code} ${axis.label}`, maxEm), maxEm };
  };

  const boxOf = (axis: (typeof axes)[number], lines: string[]): LabelBox => {
    const w = Math.max(...lines.map(textEm)) * fontSize;
    const h = lines.length * lineHeight;
    const px = axis.x * reach;
    const py = axis.y * reach;
    const left = axis.isCentered ? px - w / 2 : axis.x < 0 ? px - w : px;
    const top = axis.isCentered ? (axis.y < 0 ? py - h : py) : py - h / 2;
    const leading = (lineHeight - fontSize) / 2;
    return { left, right: left + w, top: top + leading, bottom: top + h - leading };
  };
  const overlapOf = (labels: { lines: string[] }[]) => findOverlap(axes.map((axis, idx) => boxOf(axis, labels[idx].lines)));

  let labels = axes.map((axis) => wrapAxis(axis, names.length > MAX_AXES_WITH_CODE_LINE));
  if (overlapOf(labels)) labels = axes.map((axis) => wrapAxis(axis, true));

  // それでも重なる組は、行数の多い方を 1 行ずつ短くする
  for (let pair = overlapOf(labels); pair; pair = overlapOf(labels)) {
    const [i, j] = pair;
    const target = labels[i].lines.length > labels[j].lines.length ? i : j;
    const { lines, maxEm } = labels[target];
    if (lines.length <= 1) break;
    labels[target] = { lines: limitLines(lines, lines.length - 1, maxEm), maxEm };
  }

  return { names: labels.map(({ lines }) => lines.join('\n')), radius };
}
