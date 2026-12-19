import * as THREE from 'three';

// One shadow-free player light, kept separate from gameplay daylight and power.
export function mountFlashlight(engine, scene, camera, isPlaying) {
  const light = new THREE.SpotLight(0xffeacd, 63, 23, 0.46, 0.67, 1.72);
  light.name = 'SuitFlashlight';
  light.castShadow = false;
  light.visible = false;
  const button = document.getElementById('flashlight-toggle');
  const forward = new THREE.Vector3();
  scene.add(light, light.target);
  function syncPose() {
    forward.set(0, -0.19, -1).normalize().applyQuaternion(camera.quaternion);
    light.position.copy(camera.position);
    light.position.y -= 0.14;
    light.target.position.copy(light.position).addScaledVector(forward, 9);
  }
  function toggle() {
    if (!isPlaying()) return;
    light.visible = !light.visible;
    if (light.visible) syncPose();
    button.setAttribute('aria-pressed', String(light.visible));
  }
  button.addEventListener('click', toggle);
  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyL' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || !isPlaying()) return;
    event.preventDefault();
    toggle();
  });
  engine.addSystem({ priority: 19, update() { if (light.visible) syncPose(); } });
}
