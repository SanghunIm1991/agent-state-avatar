'use strict';
// 画面側: 状態を受けて顔の絵を替える。クリックの通過・ドラッグ・右クリックのメニューを扱う。

const FACES = {
  idle: '待機', thinking: '考え中', tool: 'ツール実行中', waiting: '判断待ち', done: '完了', failed: '失敗',
};

const face = document.getElementById('face');

window.avatar.onState((snap) => {
  const state = snap && Object.prototype.hasOwnProperty.call(FACES, snap.state) ? snap.state : 'idle';
  face.src = `faces/${state}.svg`;
  face.alt = FACES[state];
});

// 既定はクリックを通す。顔の上にいる間だけ受け取る
window.avatar.setIgnoreMouse(true);
face.addEventListener('mouseenter', () => window.avatar.setIgnoreMouse(false));
face.addEventListener('mouseleave', () => window.avatar.setIgnoreMouse(true));

let dragging = false;
face.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  face.setPointerCapture(e.pointerId);
  window.avatar.dragStart(e.screenX, e.screenY);
});
face.addEventListener('pointermove', (e) => {
  if (dragging) window.avatar.dragMove(e.screenX, e.screenY);
});
function endDrag(e) {
  if (!dragging) return;
  dragging = false;
  if (face.hasPointerCapture(e.pointerId)) face.releasePointerCapture(e.pointerId);
  window.avatar.dragEnd();
}
face.addEventListener('pointerup', endDrag);
face.addEventListener('pointercancel', endDrag);

face.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.avatar.showMenu();
});
