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
var lm = P.lineMask(new Uint8Array([0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255, 255, 30, 30, 30, 255]), 4, 1);
assert.deepStrictEqual(Array.from(lm), [0, 1, 0, 1]);

// 펜 규칙
var s = {};
assert.strictEqual(P.allowPaint(s, 'touch'), true, '펜 보기 전 touch 는 칠해짐');
assert.strictEqual(P.allowPaint(s, 'mouse'), true);
assert.strictEqual(P.allowPaint(s, 'pen'), true);
assert.strictEqual(P.allowPaint(s, 'touch'), false, '펜 본 뒤 touch 는 안 칠해짐');
assert.strictEqual(P.allowPaint(s, 'mouse'), true, 'mouse 는 항상 칠해짐');

console.log('통과: 다른 칸 바뀐 점 ' + otherChanged + '개, 펜 규칙 3가지, 선 판정, 선 위 칸 찾기');
