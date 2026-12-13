'use strict';
// 画面側: 状態を受けて顔の絵を替える。クリックの通過・ドラッグ・右クリックのメニューを扱う。

const FACES = {
  idle: '待機', thinking: '考え中', tool: 'ツール実行中', waiting: '判断待ち', done: '完了', failed: '失敗',
};

const face = document.getElementById('face');
// 当たり判定は、顔の円に絞った透明な要素（#hit）が受け持つ。絵（#face）はイベントを受けない
const hit = document.getElementById('hit');

window.avatar.onState((snap) => {
  const state = snap && Object.prototype.hasOwnProperty.call(FACES, snap.state) ? snap.state : 'idle';
  face.src = `faces/${state}.svg`;
  face.alt = FACES[state];
});

// 既定はクリックを通す。顔の上にいる間だけ受け取る
window.avatar.setIgnoreMouse(true);
hit.addEventListener('mouseenter', () => window.avatar.setIgnoreMouse(false));
hit.addEventListener('mouseleave', () => window.avatar.setIgnoreMouse(true));

let dragging = false;
hit.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  hit.setPointerCapture(e.pointerId);
  window.avatar.dragStart(e.screenX, e.screenY);
});
hit.addEventListener('pointermove', (e) => {
  if (dragging) window.avatar.dragMove(e.screenX, e.screenY);
});
function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  if (hit.hasPointerCapture(e.pointerId)) hit.releasePointerCapture(e.pointerId);
  window.avatar.dragEnd();
}
hit.addEventListener('pointerup', endDrag);
hit.addEventListener('pointercancel', endDrag);

hit.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.avatar.showMenu();
});
