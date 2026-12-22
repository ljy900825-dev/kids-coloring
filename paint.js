// 색칠 계산 — DOM 을 모른다. 브라우저에선 window.Paint, node 에선 require('./paint.js').
(function () {
  // 점마다 잉크 양(0..255): 흰 바탕에 얹은 밝기 L 을 그 점이 든 32px 블록의 가장 밝은 값(=종이)으로 나눈다.
  // 그늘진 회색 종이 사진도, 투명 배경 SVG(블록 최댓값이 255 라 예전 식과 같다)도 이 한 길로 지나간다.
  // 바닥값 64: 블록 전체가 검게 칠해진 곳이 제 자신을 종이로 착각해 속이 비지 않게.
  function inkMap(rgba, w, h) {
    var B = 32, bw = Math.ceil(w / B), L = new Float32Array(w * h), bg = new Float32Array(bw * Math.ceil(h / B)).fill(64);
    var ink = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) {
      var p = i * 4, lum = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000;
      L[i] = 255 - (rgba[p + 3] / 255) * (255 - lum);
      var b = ((i / w | 0) / B | 0) * bw + ((i % w) / B | 0);
      if (L[i] > bg[b]) bg[b] = L[i];
    }
    for (i = 0; i < w * h; i++) {
      var g = bg[((i / w | 0) / B | 0) * bw + ((i % w) / B | 0)];
      ink[i] = L[i] < g ? Math.round(255 * (1 - L[i] / g)) : 0;
    }
    return ink;
  }

  // 잉크 양 문턱 0.4 넘는 점이 선.
  // shortcut: 선이 끊긴 도안은 색이 옆 칸으로 샌다(틈 메우기 없음), 사진 도안에서 자주 보이면 선 굵히기(팽창)를 넣는다.
  function lineMask(ink) {
    var m = new Uint8Array(ink.length);
    for (var i = 0; i < ink.length; i++) m[i] = ink[i] > 102 ? 1 : 0;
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
    // 30점 미만 티끌 칸은 선으로 돌린다(렌더·사진 잡음으로 생긴 못 칠하는 흰 점 방지). ownerMap(mask 와 함께)이 가장 가까운 칸에 붙인다.
    var size = new Int32Array(n + 1);
    for (s = 0; s < w * h; s++) size[lab[s]]++;
    for (s = 0; s < w * h; s++) if (size[lab[s]] < 30) lab[s] = 0;
    return lab;
  }

  // 칸 번호 + 칸에서 2px 이내 선 점을 가장 먼저 닿은 칸 소유로(선 가장자리 흰 테 방지). 로드 때 한 번.
  // mask(선 마스크)를 주면 티끌 점(선이 아닌데 칸 번호 0)은 거리 제한 없이 가장 가까운 칸 소유로(두꺼운 선 속 구멍도 칠해지게).
  function ownerMap(lab, w, h, mask) {
    function grow(limit) {
      var own = Int32Array.from(lab), d = new Uint8Array(w * h), q = new Int32Array(w * h), head = 0, tail = 0;
      for (var i = 0; i < w * h; i++) if (lab[i]) q[tail++] = i;
      while (head < tail) {
        var j = q[head++];
        if (d[j] === limit) continue;
        var x = j % w, nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w];
        for (var k = 0; k < 4; k++) {
          var n = nb[k];
          if (n < 0 || n >= w * h || own[n]) continue;
          own[n] = own[j]; d[n] = d[j] + 1; q[tail++] = n;
        }
      }
      return own;
    }
    var own = grow(2), far = null;
    if (mask) for (var i = 0; i < w * h; i++) if (!mask[i] && !lab[i]) { far = far || grow(-1); own[i] = far[i]; }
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

  // 되돌리기용: 사각형 r 안 점만 떠 두고(cut), 그대로 다시 붙인다(paste). union 은 획 동안 바뀐 사각형 합치기.
  function cut(rgba, w, r) {
    var d = new Uint8ClampedArray(r.w * r.h * 4);
    for (var y = 0; y < r.h; y++) d.set(rgba.subarray(((r.y + y) * w + r.x) * 4, ((r.y + y) * w + r.x + r.w) * 4), y * r.w * 4);
    return { x: r.x, y: r.y, w: r.w, h: r.h, data: d };
  }
  function paste(rgba, w, s) {
    for (var y = 0; y < s.h; y++) rgba.set(s.data.subarray(y * s.w * 4, (y + 1) * s.w * 4), ((s.y + y) * w + s.x) * 4);
  }
  function union(a, b) {
    if (!a) return b;
    var x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x: x, y: y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
  }

  // iw×ih 그림을 W×H 상자에 비율 유지(contain)·가운데로 놓을 자리.
  function containBox(iw, ih, W, H) {
    var s = Math.min(W / iw, H / ih), w = iw * s, h = ih * s;
    return { x: (W - w) / 2, y: (H - h) / 2, w: w, h: h };
  }

  // 화면에서 끈 사각형 sel=[x0,y0,x1,y1] → 원본 그림 좌표 사각형. box 는 화면에 보인 그림 자리(containBox).
  // 그림 밖은 그림 경계로 자르고, 잘린 뒤 한 변이 화면 40px 미만이거나 sel 이 없으면 그림 전체.
  function cropRect(sel, box, iw, ih) {
    if (!sel) return { x: 0, y: 0, w: iw, h: ih };
    function cx(v) { return Math.min(box.x + box.w, Math.max(box.x, v)); }
    function cy(v) { return Math.min(box.y + box.h, Math.max(box.y, v)); }
    var x0 = cx(Math.min(sel[0], sel[2])), x1 = cx(Math.max(sel[0], sel[2]));
    var y0 = cy(Math.min(sel[1], sel[3])), y1 = cy(Math.max(sel[1], sel[3]));
    if (x1 - x0 < 40 || y1 - y0 < 40) return { x: 0, y: 0, w: iw, h: ih };
    var s = iw / box.w, x = Math.round((x0 - box.x) * s), y = Math.round((y0 - box.y) * s);
    return { x: x, y: y, w: Math.min(iw - x, Math.round((x1 - x0) * s)), h: Math.min(ih - y, Math.round((y1 - y0) * s)) };
  }

  // 펜을 한 번이라도 보면 그 뒤 touch(손가락·손바닥)는 칠하지 않는다. mouse 는 항상.
  // finger(부모 설정 「손가락도 칠하기」)가 켜져 있으면 펜을 본 뒤에도 touch 로 칠한다.
  function allowPaint(state, pointerType, finger) {
    if (pointerType === 'pen') state.penSeen = true;
    return !!finger || !(pointerType === 'touch' && state.penSeen);
  }

  var Paint = { inkMap: inkMap, lineMask: lineMask, labelRegions: labelRegions, ownerMap: ownerMap, regionAt: regionAt, stroke: stroke, allowPaint: allowPaint,
    containBox: containBox, cropRect: cropRect, cut: cut, paste: paste, union: union };
  if (typeof module !== 'undefined') module.exports = Paint; else window.Paint = Paint;
})();
