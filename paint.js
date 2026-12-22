// 색칠 계산 — DOM 을 모른다. 브라우저에선 window.Paint, node 에선 require('./paint.js').
(function () {
  // 흰 바탕 위에 얹었을 때의 잉크 양으로 선을 고른다: 투명 SVG(알파)와 흰 바탕 사진(어두움) 둘 다 된다.
  // shortcut: 고정 문턱 0.4, 사진 도안을 넣을 때 밝기 보정이 필요하면 그때 바꾼다.
  function lineMask(rgba, w, h) {
    var m = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) {
      var p = i * 4, lum = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
      m[i] = (rgba[p + 3] / 255) * (1 - lum / 255) > 0.4 ? 1 : 0;
    }
    return m;
  }

  // 4방향 연결 영역에 칸 번호(1..)를 매긴다. 선=0. 재귀 대신 스택 배열.
  function labelRegions(mask, w, h) {
    var lab = new Int32Array(w * h), stack = new Int32Array(w * h), n = 0, last = w * h - w;
    for (var s = 0; s < w * h; s++) {
      if (mask[s] || lab[s]) continue;
      lab[s] = ++n;
      var sp = 0;
      stack[sp++] = s;
      while (sp) {
        var i = stack[--sp], x = i % w;
        if (x > 0 && !mask[i - 1] && !lab[i - 1]) { lab[i - 1] = n; stack[sp++] = i - 1; }
        if (x < w - 1 && !mask[i + 1] && !lab[i + 1]) { lab[i + 1] = n; stack[sp++] = i + 1; }
        if (i >= w && !mask[i - w] && !lab[i - w]) { lab[i - w] = n; stack[sp++] = i - w; }
        if (i < last && !mask[i + w] && !lab[i + w]) { lab[i + w] = n; stack[sp++] = i + w; }
      }
    }
    return lab;
  }

  // 칸 번호 + 칸에서 2px 이내 선 점을 가장 먼저 닿은 칸 소유로(선 가장자리 흰 테 방지). 로드 때 한 번.
  function ownerMap(lab, w, h) {
    var own = Int32Array.from(lab), d = new Uint8Array(w * h), q = new Int32Array(w * h), head = 0, tail = 0;
    for (var i = 0; i < w * h; i++) if (lab[i]) q[tail++] = i;
    while (head < tail) {
      var j = q[head++];
      if (d[j] === 2) continue;
      var x = j % w, nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w];
      for (var k = 0; k < 4; k++) {
        var n = nb[k];
        if (n < 0 || n >= w * h || own[n]) continue;
        own[n] = own[j]; d[n] = d[j] + 1; q[tail++] = n;
      }
    }
    return own;
  }

  // 펜을 댄 곳의 칸. 선 위면 가까운 칸(반경 maxR 안)을, 없으면 0(그 획은 무시).
  function regionAt(own, w, h, x, y, maxR) {
    x = Math.round(x); y = Math.round(y);
    for (var r = 0; r <= maxR; r++) {
      for (var dy = -r; dy <= r; dy++) {
        for (var dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          var px = x + dx, py = y + dy;
          if (px >= 0 && py >= 0 && px < w && py < h && own[py * w + px]) return own[py * w + px];
        }
      }
    }
    return 0;
  }

  // a→b 를 따라 반지름 r 원 도장을 r/3 간격으로 찍는다. 소유 칸이 region 인 점만 rgba 에 쓴다.
  // 바뀐 사각형 {x,y,w,h} 를 돌려준다(putImageData 용).
  function stroke(rgba, own, w, h, ax, ay, bx, by, r, region, color) {
    var steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r / 3)));
    var x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
    var x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + r));
    for (var s = 1; s <= steps; s++) {
      var cx = ax + (bx - ax) * s / steps, cy = ay + (by - ay) * s / steps;
      var sx0 = Math.max(0, Math.floor(cx - r)), sx1 = Math.min(w - 1, Math.ceil(cx + r));
      var sy0 = Math.max(0, Math.floor(cy - r)), sy1 = Math.min(h - 1, Math.ceil(cy + r));
      for (var y = sy0; y <= sy1; y++) {
        for (var x = sx0; x <= sx1; x++) {
          var i = y * w + x;
          if (own[i] !== region || (x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
          rgba[i * 4] = color[0]; rgba[i * 4 + 1] = color[1]; rgba[i * 4 + 2] = color[2]; rgba[i * 4 + 3] = 255;
        }
      }
    }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  // 펜을 한 번이라도 보면 그 뒤 touch(손가락·손바닥)는 칠하지 않는다. mouse 는 항상.
  function allowPaint(state, pointerType) {
    if (pointerType === 'pen') state.penSeen = true;
    return !(pointerType === 'touch' && state.penSeen);
  }

  var Paint = { lineMask: lineMask, labelRegions: labelRegions, ownerMap: ownerMap, regionAt: regionAt, stroke: stroke, allowPaint: allowPaint };
  if (typeof module !== 'undefined') module.exports = Paint; else window.Paint = Paint;
})();
