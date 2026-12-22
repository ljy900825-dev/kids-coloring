// node test.js — 의존성 없는 자체 검사
var assert = require('assert');
var P = require('./paint.js');

// 60×40 합성 선 마스크: x=29..30 세로선, 왼쪽 절반 y=19..20 가로선 → 칸 3개(A 왼위, C 왼아래, B 오른쪽)
var W = 60, H = 40, mask = new Uint8Array(W * H);
for (var y = 0; y < H; y++) for (var x = 0; x < W; x++)
  if (x === 29 || x === 30 || (x < 29 && (y === 19 || y === 20))) mask[y * W + x] = 1;

var lab = P.labelRegions(mask, W, H), own = P.ownerMap(lab, W, H);
var A = lab[10 * W + 10], B = lab[10 * W + 55], C = lab[30 * W + 10];
assert.strictEqual(new Set(lab.filter(function (v) { return v; })).size, 3, '칸 3개');
assert.ok(A && B && C && A !== B && B !== C && A !== C, 'A·B·C 는 서로 다른 칸');

// 칸 A 에서 시작해 선을 넘어 B 깊숙이(x=55) 지나가는 획, 반지름 6
var px = new Uint8ClampedArray(W * H * 4).fill(255), before = px.slice();
var region = P.regionAt(own, W, H, 10, 10, 3);
assert.strictEqual(region, A);
var rect = P.stroke(px, own, W, H, 10, 10, 55, 10, 6, region, [255, 0, 0]);
// 아래로 내려가 C 를 건드리는 획도 한 번
P.stroke(px, own, W, H, 10, 10, 10, 35, 6, region, [255, 0, 0]);

function changed(i) { return px[i * 4] !== before[i * 4] || px[i * 4 + 1] !== before[i * 4 + 1] || px[i * 4 + 2] !== before[i * 4 + 2]; }
var otherChanged = 0, farLineChanged = 0;
for (var i = 0; i < W * H; i++) {
  if (lab[i] !== 0 && lab[i] !== A && changed(i)) otherChanged++;
  if (lab[i] === 0 && own[i] !== A && changed(i)) farLineChanged++;
}
assert.strictEqual(otherChanged, 0, '다른 칸의 바뀐 점 0개');
assert.strictEqual(farLineChanged, 0, 'A 소유가 아닌 선 점은 그대로');
[[10, 10], [20, 10], [27, 12], [10, 17]].forEach(function (p) {
  assert.ok(changed(p[1] * W + p[0]), 'A 안 붓 자리 칠해짐 ' + p);
});
assert.ok(changed(10 * W + 29), '칸에 붙은 선 가장자리(2px 이내)도 칠해짐');
assert.ok(rect.x === 4 && rect.w === 56 && rect.y === 4 && rect.h === 13, '바뀐 사각형');
assert.strictEqual(P.regionAt(own, W, H, 29.6, 30, 3) > 0, true, '선 위에 대도 가까운 칸을 찾음');

// 선 판정: 투명=칸, 불투명 검정=선, 흰색=칸
var lm = P.lineMask(P.inkMap(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255, 255, 30, 30, 30, 255]), 4, 1));
assert.deepStrictEqual(Array.from(lm), [0, 1, 0, 1]);

// 사진 도안: 210×150 회색 종이, 왼쪽 밝음(220) → 오른쪽 그늘(90). 선은 그 자리 종이의 0.3배 밝기, 잡음 ±8.
var PW = 210, PH = 150, photo = new Uint8Array(PW * PH * 4), isLine = new Uint8Array(PW * PH), seed = 7;
function noise() { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed / 2147483648) * 16 - 8; }
for (y = 0; y < PH; y++) for (x = 0; x < PW; x++) {
  var paper = 220 - 130 * x / (PW - 1), i = y * PW + x;
  isLine[i] = (x >= 20 && x < 24) || (x >= 186 && x < 190) || (y >= 70 && y < 73) ? 1 : 0;
  var v = Math.max(0, Math.min(255, (isLine[i] ? paper * 0.3 : paper) + noise()));
  photo[i * 4] = photo[i * 4 + 1] = photo[i * 4 + 2] = v; photo[i * 4 + 3] = 255;
}
var pm = P.lineMask(P.inkMap(photo, PW, PH)), missedL = 0, missedR = 0, falsePaper = 0, oldFalse = 0;
for (i = 0; i < PW * PH; i++) {
  x = i % PW;
  if (isLine[i] && !pm[i]) { if (x < 105) missedL++; else missedR++; }
  if (!isLine[i] && pm[i]) falsePaper++;
  if (!isLine[i] && 1 - photo[i * 4] / 255 > 0.4) oldFalse++; // 예전 고정 문턱이면 그늘 종이가 선이 됨
}
assert.ok(oldFalse > 1000, '검사가 의미 있음: 예전 방식은 그늘 종이 ' + oldFalse + '점을 선으로 잡음');
assert.strictEqual(missedL, 0, '밝은 쪽 선 놓친 점 0개');
assert.strictEqual(missedR, 0, '그늘 쪽 선 놓친 점 0개');
assert.strictEqual(falsePaper, 0, '종이 바탕이 선으로 잡힌 점 0개');

// SVG 꼴: 투명 배경 + 검은 선 + 블록(32px)보다 큰 검은 덩어리. 잉크 양이 예전 식(알파×어두움)과 같아야 함.
var SW = 100, SH = 90, svg = new Uint8Array(SW * SH * 4), sLine = new Uint8Array(SW * SH);
for (y = 0; y < SH; y++) for (x = 0; x < SW; x++) {
  i = y * SW + x;
  sLine[i] = x === 10 || x === 11 || (x >= 30 && x < 95 && y >= 20 && y < 75) ? 1 : 0;
  if (sLine[i]) svg[i * 4 + 3] = 255;
}
svg[5 * 4 + 3] = 128; // 반투명 가장자리 한 점
var sInk = P.inkMap(svg, SW, SH), sm = P.lineMask(sInk), sBad = 0;
for (i = 0; i < SW * SH; i++) if (sm[i] !== sLine[i] && i !== 5) sBad++;
assert.strictEqual(sBad, 0, 'SVG 선·덩어리 모두 선, 투명은 칸');
assert.strictEqual(sInk[5], 128, '반투명 점 잉크 = 알파(예전 식과 같음)');

// 자르기: 400×300 그림을 화면 1000×600 에 contain → 800×600, x 100 부터. 화면 사각형 → 원본 좌표.
var box = P.containBox(400, 300, 1000, 600);
assert.deepStrictEqual(box, { x: 100, y: 0, w: 800, h: 600 });
assert.deepStrictEqual(P.cropRect([300, 100, 500, 300], box, 400, 300), { x: 100, y: 50, w: 100, h: 100 });
assert.deepStrictEqual(P.cropRect([500, 300, 300, 100], box, 400, 300), { x: 100, y: 50, w: 100, h: 100 }, '거꾸로 끌어도 같음');
assert.deepStrictEqual(P.cropRect([0, -50, 300, 200], box, 400, 300), { x: 0, y: 0, w: 100, h: 100 }, '그림 밖은 경계로 잘림');
assert.deepStrictEqual(P.cropRect([300, 100, 330, 400], box, 400, 300), { x: 0, y: 0, w: 400, h: 300 }, '한 변 40px 미만은 전체');
assert.deepStrictEqual(P.cropRect(null, box, 400, 300), { x: 0, y: 0, w: 400, h: 300 }, '안 잡으면 전체');
assert.deepStrictEqual(P.cropRect([0, 0, 50, 600], box, 400, 300), { x: 0, y: 0, w: 400, h: 300 }, '그림 밖 여백만 끌면 전체');

// 펜 규칙
var s = {};
assert.strictEqual(P.allowPaint(s, 'touch'), true, '펜 보기 전 touch 는 칠해짐');
assert.strictEqual(P.allowPaint(s, 'mouse'), true);
assert.strictEqual(P.allowPaint(s, 'pen'), true);
assert.strictEqual(P.allowPaint(s, 'touch'), false, '펜 본 뒤 touch 는 안 칠해짐');
assert.strictEqual(P.allowPaint(s, 'mouse'), true, 'mouse 는 항상 칠해짐');

console.log('통과: 다른 칸 바뀐 점 ' + otherChanged + '개, 펜 규칙 3가지, 선 판정, 선 위 칸 찾기');
console.log('통과: 그늘 사진 — 밝은 쪽 선 놓침 ' + missedL + ', 그늘 쪽 선 놓침 ' + missedR + ', 종이가 선 ' + falsePaper +
  '점 (예전 고정 문턱이면 ' + oldFalse + '점), SVG 어긋난 점 ' + sBad + ', 자르기 좌표 6가지');
